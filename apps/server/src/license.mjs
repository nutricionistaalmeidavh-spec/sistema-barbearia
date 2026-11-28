/**
 * Edição e licença. A edição livre não tem trava. A comercial (ArtiSys) verifica offline uma chave
 * assinada com Ed25519: o instalador leva só a chave pública, a privada fica com a ArtiSys.
 * Sem licença válida e depois do período de teste, o sistema fica só para consulta: dá para ver,
 * entrar, fazer backup e ativar, mas não lançar nada novo. Os dados nunca ficam presos.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash, createPublicKey } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { verifyLicense } from './vendor/artisys-licensing.mjs';

export const PRODUCT = 'nexus-barber';
export const TRIAL_DAYS = 14;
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
  createPublicKey(m.publicKey); // falha cedo se o manifesto vier quebrado
  return { edition: 'commercial', publicKey: m.publicKey, vendor: m.vendor ?? 'ArtiSys', support: m.support ?? null, updates: m.updates, updateUrl: m.updateUrl ?? null };
}

/** Código curto da instalação, para o cliente ditar ao suporte: XXXX-XXXX-XXXX. */
export const installationCode = id => createHash('sha256').update(id).digest('hex').slice(0, 12).toUpperCase().match(/.{4}/g).join('-');

/**
 * O estado fica num arquivo ao lado do banco (e não dentro dele) para sobreviver a uma
 * restauração de backup antigo.
 */
export function createLicensing({ dataPath, now = () => new Date(), edition = readEdition() }) {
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

/** Sem licença, só passa o que lê, entra, ativa ou guarda os dados. */
export const allowedWithoutLicense = (method, route) =>
  method === 'GET' || route.startsWith('/api/auth/') || route.startsWith('/api/license') || route.startsWith('/api/backups');
