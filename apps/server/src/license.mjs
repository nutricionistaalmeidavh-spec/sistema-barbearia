/**
 * Edição e licença. A edição livre não tem trava. A comercial (ArtiSys) verifica offline uma chave
 * assinada com Ed25519: o instalador leva só a chave pública, a privada fica com a ArtiSys.
 * Sem licença válida e depois do período de teste, o sistema fica só para consulta: dá para ver,
 * entrar, fazer backup e ativar, mas não lançar nada novo. Os dados nunca ficam presos.
 *
 * O instalador vendido usa `licensing: 'central'`: e-mail da compra e código de 6 dígitos na Central de
 * Licenças ArtiSys, sem período de teste. Só a ativação precisa de internet.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash, createPublicKey } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { verifyLicense } from './vendor/artisys-licensing.mjs';

export const PRODUCT = 'nexus-barber';
export const TRIAL_DAYS = 14;
export const CENTRAL = 'https://pdv-artisys.sistema-artisys.workers.dev';
export const CENTRAL_PRODUCT = 'BARBEARIA';
const CHECK_EVERY = 6 * 3600_000;
const DEFAULT_MANIFEST = fileURLToPath(new URL('../../desktop/edition-manifest.json', import.meta.url));
const REASON = {
  malformed: 'Chave de licença inválida. Confira se copiou inteira.',
  signature: 'Esta chave não foi emitida pela ArtiSys.',
  expired: 'Esta licença venceu. Fale com a ArtiSys para renovar.',
  'product-mismatch': 'Esta chave é de outro produto.',
  'device-mismatch': 'Esta chave é de outra instalação. Envie o código desta tela para a ArtiSys.',
};

/** Manifesto gravado pelo empacotador (scripts/package-edition.mjs). Sem ele, edição livre. */
export function readEdition(manifestPath = DEFAULT_MANIFEST) {
  if (!manifestPath || !fs.existsSync(manifestPath)) return { edition: 'free' };
  const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (m.edition !== 'commercial') return { edition: 'free', updates: m.updates };
  if (m.licensing === 'central') return { edition: 'commercial', licensing: 'central', vendor: m.vendor ?? 'ArtiSys', support: m.support ?? null, updates: m.updates, updateUrl: m.updateUrl ?? null };
  createPublicKey(m.publicKey); // falha cedo se o manifesto vier quebrado
  return { edition: 'commercial', publicKey: m.publicKey, vendor: m.vendor ?? 'ArtiSys', support: m.support ?? null, updates: m.updates, updateUrl: m.updateUrl ?? null };
}

/** Código curto da instalação, para o cliente ditar ao suporte: XXXX-XXXX-XXXX. */
export const installationCode = id => createHash('sha256').update(id).digest('hex').slice(0, 12).toUpperCase().match(/.{4}/g).join('-');

/**
 * O estado fica num arquivo ao lado do banco (e não dentro dele) para sobreviver a uma
 * restauração de backup antigo.
 */
export function createLicensing({ dataPath, now = () => new Date(), edition = readEdition(), vault, fetchImpl = fetch }) {
  if (edition.licensing === 'central') return createCentralLicensing({ dataPath, now, edition, vault, fetchImpl });
  const file = path.join(path.dirname(dataPath), 'instalacao.json');
  let state;
  try { state = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { state = null; }
  if (!state?.installationId) {
    state = { installationId: randomUUID(), trialStartedAt: now().toISOString(), licenseToken: null };
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, JSON.stringify(state, null, 2), { mode: 0o600 });
  }
  const save = () => fs.writeFileSync(file, JSON.stringify(state, null, 2), { mode: 0o600 });
  const code = installationCode(state.installationId);
  const check = token => verifyLicense(token, edition.publicKey, { product: PRODUCT, deviceId: code, now: now() });

  function status() {
    const base = { edition: edition.edition, installationCode: code, vendor: edition.vendor ?? null, support: edition.support ?? null };
    if (edition.edition !== 'commercial') return { ...base, licensed: true, mode: 'free' };
    if (state.licenseToken) {
      const r = check(state.licenseToken);
      if (r.valid) return { ...base, licensed: true, mode: 'licensed', customer: r.payload.customerId, licenseId: r.payload.licenseId, expiresAt: r.payload.expiresAt, features: r.payload.features };
      if (r.reason === 'expired') return { ...base, licensed: false, mode: 'expired', customer: r.payload.customerId, expiresAt: r.payload.expiresAt, message: REASON.expired };
    }
    const trialEnds = new Date(new Date(state.trialStartedAt).getTime() + TRIAL_DAYS * 864e5);
    const daysLeft = Math.ceil((trialEnds - now()) / 864e5);
    return daysLeft > 0 ? { ...base, licensed: true, mode: 'trial', trialEndsAt: trialEnds.toISOString(), daysLeft }
      : { ...base, licensed: false, mode: 'trial-over', trialEndsAt: trialEnds.toISOString(), message: 'O período de teste acabou. Ative a licença para continuar lançando.' };
  }

  function activate(token) {
    if (edition.edition !== 'commercial') throw Object.assign(new Error('A edição livre não precisa de licença'), { status: 409, code: 'FREE_EDITION' });
    const clean = String(token ?? '').replace(/\s+/g, '');
    if (!clean || clean.length > 4000) throw Object.assign(new Error(REASON.malformed), { status: 400, code: 'LICENSE_INVALID' });
    const r = check(clean);
    if (!r.valid) throw Object.assign(new Error(REASON[r.reason] ?? REASON.malformed), { status: 400, code: 'LICENSE_INVALID', details: { reason: r.reason } });
    state.licenseToken = clean; state.activatedAt = now().toISOString(); save();
    return status();
  }

  return { status, activate, installationCode: code };
}

const licenseError = (message, status = 400) => Object.assign(new Error(message), { status, code: 'LICENSE_INVALID' });

/**
 * Licença pela Central ArtiSys. O recibo fica cifrado (vault do Windows) ao lado do banco.
 * Sem internet, uma licença já confirmada continua valendo; falta de rede nunca libera quem não ativou.
 */
function createCentralLicensing({ dataPath, now, edition, vault, fetchImpl }) {
  const dir = path.dirname(dataPath), idFile = path.join(dir, 'instalacao.json'), receiptFile = path.join(dir, 'licenca.bin');
  let id;
  try { id = JSON.parse(fs.readFileSync(idFile, 'utf8')).installationId; } catch { /* primeira abertura */ }
  if (!/^barbearia-[a-f0-9-]{36}$/.test(id ?? '')) {
    id = 'barbearia-' + randomUUID();
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(idFile, JSON.stringify({ installationId: id }), { mode: 0o600 });
  }
  let receipt = null, message = 'Ative a licença com o e-mail da compra e o código que a ArtiSys enviou.';
  try {
    if (vault?.available()) {
      const saved = JSON.parse(vault.decrypt(fs.readFileSync(receiptFile)));
      if (saved.product === CENTRAL_PRODUCT && saved.installationId === id && saved.licenseId) receipt = saved;
    }
  } catch { /* sem recibo ou recibo de outro computador: pede ativação */ }
  const save = next => { fs.writeFileSync(receiptFile, vault.encrypt(JSON.stringify(next)), { mode: 0o600 }); receipt = next; };
  const expired = () => !!receipt?.expiresAt && Date.parse(receipt.expiresAt) <= now().getTime();
  const request = async (route, init) => {
    const r = await fetchImpl(CENTRAL + route, { ...init, signal: AbortSignal.timeout(10_000) });
    return { ok: r.ok, status: r.status, body: await r.json().catch(() => ({})) };
  };

  function status() {
    const base = { edition: 'commercial', activation: 'central', installationCode: installationCode(id), vendor: edition.vendor, support: edition.support };
    if (receipt && !expired()) return { ...base, licensed: true, mode: 'licensed', customer: receipt.accountEmail, licenseId: receipt.licenseId, expiresAt: receipt.expiresAt };
    if (receipt) return { ...base, licensed: false, mode: 'expired', customer: receipt.accountEmail, expiresAt: receipt.expiresAt, message: REASON.expired };
    return { ...base, licensed: false, mode: 'inactive', message };
  }

  async function activate({ email, code } = {}) {
    const mail = String(email ?? '').trim().toLowerCase(), digits = String(code ?? '').replace(/\D/g, '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail) || mail.length > 254) throw licenseError('Confira o e-mail.');
    if (digits.length !== 6) throw licenseError('O código tem 6 números.');
    // Antes de gastar o código, que é de uso único.
    if (!vault?.available()) throw licenseError('O Windows não liberou o armazenamento seguro. Reinicie o computador e tente de novo.', 503);
    let r;
    try { r = await request('/v1/activation/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: mail, code: digits, product: CENTRAL_PRODUCT, installationId: id }) }); }
    catch { throw licenseError('Não consegui falar com a ArtiSys. Confira a internet e tente de novo.', 503); }
    if (!r.ok) throw licenseError(r.status === 400 ? 'Código inválido ou vencido. Confira o e-mail da compra ou peça outro código.' : String(r.body.error || 'Não foi possível ativar agora. Tente de novo em instantes.'), r.status === 400 ? 400 : 503);
    if (r.body.product !== CENTRAL_PRODUCT || r.body.accountEmail !== mail || !r.body.licenseId) throw licenseError('A resposta da ArtiSys não confere com este sistema.', 503);
    save({ licenseId: r.body.licenseId, accountEmail: mail, product: CENTRAL_PRODUCT, installationId: id, expiresAt: r.body.expiresAt || null, activatedAt: r.body.activatedAt || now().toISOString() });
    return status();
  }

  /** Confere na Central se a licença segue ativa. Qualquer falha de rede ou do servidor mantém o que já valia. */
  async function refresh() {
    if (!receipt) return;
    let r;
    try { r = await request(`/v1/license/status?installationId=${encodeURIComponent(id)}&product=${CENTRAL_PRODUCT}`); } catch { return; }
    if (!r.ok || r.body.product !== CENTRAL_PRODUCT || typeof r.body.active !== 'boolean') return;
    if (r.body.active) { const expiresAt = r.body.expiresAt || null; if (expiresAt !== receipt.expiresAt) save({ ...receipt, expiresAt }); return; }
    if (expired()) return;
    fs.rmSync(receiptFile, { force: true });
    receipt = null; message = 'Esta licença não está mais ativa. Fale com a ArtiSys.';
  }

  /** Só no aplicativo aberto: confere agora e a cada 6 horas. */
  function watch() { void refresh(); const timer = setInterval(refresh, CHECK_EVERY); timer.unref?.(); return () => clearInterval(timer); }

  return { status, activate, refresh, watch, installationCode: installationCode(id) };
}

/** Sem licença, só passa o que lê, entra, ativa ou guarda os dados. */
export const allowedWithoutLicense = (method, route) =>
  method === 'GET' || route.startsWith('/api/auth/') || route.startsWith('/api/license') || route.startsWith('/api/backups');
