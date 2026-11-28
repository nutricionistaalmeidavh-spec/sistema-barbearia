/**
 * Material da etapa P5 (fechamento): licença comercial, restauração de backup pela tela e atualização.
 * Dados e chaves fictícios, gerados a cada execução (nada disso vale fora deste script).
 * Uso: node scripts/capture-p5.mjs <pasta-de-saida>   (requer Playwright e npm run ui:build)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes, generateKeyPairSync, randomUUID } from 'node:crypto';
import { createApp } from '../apps/server/src/server.mjs';
import { signLicense } from '../apps/server/src/vendor/artisys-licensing.mjs';

const ADMIN_PASS = randomBytes(12).toString('base64url');
const out = path.resolve(process.argv[2] ?? 'midia/p5');
fs.mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-media-'));
const dataPath = path.join(dir, 'barbearia.db');
// Par de chaves descartável: só para o vídeo mostrar a ativação.
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const edition = { edition: 'commercial', vendor: 'ArtiSys', support: 'WhatsApp (31) 90000-0000', publicKey: publicKey.export({ type: 'spki', format: 'pem' }) };
const NOW = new Date(2026, 11, 4, 10, 40);
let clock = new Date(2026, 10, 10, 9, 0);
let app = createApp({ dataPath, autoBackup: false, now: () => clock, edition });
const origin = await app.listen({ port: 0 });
const port = Number(new URL(origin).port);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 2, locale: 'pt-BR', timezoneId: Intl.DateTimeFormat().resolvedOptions().timeZone,
  recordVideo: { dir: out, size: { width: 1440, height: 860 } } });
await ctx.addInitScript(`{ const T = ${NOW.getTime()}; const D = Date; class F extends D { constructor(...a) { super(...(a.length ? a : [T])); } static now() { return T; } } globalThis.Date = F; }`);
const page = await ctx.newPage();
const captions = []; let n = 0;
const shot = async (name, caption, p = page) => {
  await p.waitForTimeout(500);
  const file = `${String(++n).padStart(2, '0')}-${name}.png`;
  await p.screenshot({ path: path.join(out, file) });
  captions.push(`| ${file} | ${caption} |`);
};
const type = async (sel, text) => { const l = page.locator(sel); await l.click(); await l.pressSequentially(String(text), { delay: 25 }); };
const call = async (route, method, body) => {
  const r = await page.evaluate(async ([route, method, body]) => (await fetch(route, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ commandId: crypto.randomUUID(), ...body }) })).json(), [route, method, body]);
  if (r?.code) throw new Error(`${method} ${route}: ${r.code} ${r.message}`);
  return r;
};
const login = () => page.evaluate(p => fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'carlos', password: p }) }), ADMIN_PASS);
const nav = async label => { await page.getByRole('navigation').getByText(label, { exact: true }).click(); await page.waitForTimeout(400); };

await page.goto(origin + '/ui/');
await page.getByText('Primeiro acesso').waitFor();
await page.evaluate(pass => fetch('/api/auth/setup', { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'carlos', password: pass, displayName: 'Carlos Mendes', shopName: 'Barbearia Navalha de Ouro' }) }), ADMIN_PASS);
for (const [name, price, dur] of [['Corte degradê', 4500, 30], ['Barba completa', 3500, 25], ['Sobrancelha', 1500, 10]])
  await call('/api/services', 'POST', { name, category: 'Cabelo', priceCents: price, durationMin: dur });
// Backups de dias diferentes (o servidor anda no tempo).
for (const d of [17, 18, 19]) { clock = new Date(2026, 10, d, 20, 5); await page.evaluate(() => fetch('/api/backups', { method: 'POST' })); }
await call('/api/services', 'POST', { name: 'Hidratação (lançado por engano)', category: 'Cabelo', priceCents: 9900, durationMin: 40 });

/* 1. Licença: o teste acabou, o sistema fica só para consulta */
clock = NOW;
await page.goto(origin + '/ui/#home'); await page.reload();
await page.locator('#lic-banner').waitFor();
await shot('teste-encerrado-so-consulta', 'Edição comercial depois dos 14 dias de teste sem licença: o sistema avisa e fica só para consulta. Dá para ver tudo e fazer backup; os dados nunca ficam presos.');
await page.locator('#lic-banner').getByText('Ativar a licença').click();
await page.locator('#lic-code').waitFor();
await shot('codigo-da-instalacao', 'Sobre e licença: o código desta instalação vai para a ArtiSys, que devolve a chave assinada (npm run license -- issue).');
const code = await page.locator('#lic-code').innerText();
const token = signLicense({ licenseId: 'LIC-0001', product: 'nexus-barber', customerId: 'Barbearia Navalha de Ouro', issuedAt: NOW.toISOString(), expiresAt: new Date(2027, 11, 31, 23, 59).toISOString(), deviceIds: [code] }, privateKey);
await page.locator('#lic-token').fill(token);
await shot('colar-a-chave', 'A chave é colada aqui. A conferência é offline: o instalador só tem a chave pública, então não precisa de internet nem de servidor.');
await page.locator('#lic-activate').click();
await page.getByText('Licenciado para').waitFor();
await shot('licenciado', 'Licença ativada para a barbearia, com validade. A chave só vale para esta instalação.');

/* 2. Restaurar um backup pela tela */
await nav('Backup');
await page.locator('.bk-restore').first().waitFor();
await shot('lista-de-backups', 'Backup: cada cópia agora tem o botão Restaurar.');
await page.locator('.bk-restore').nth(0).click();
await type('#bk-pass', ADMIN_PASS);
await shot('confirmar-restauracao', 'Restaurar pede a senha do administrador de novo, explica o que acontece e confere o backup antes de marcar a troca.');
await page.locator('#bk-confirm').click();
await page.locator('#bk-pending').waitFor();
await shot('restauracao-marcada', 'A troca acontece ao reabrir, com o banco fechado (nada fica pela metade). No app instalado ele reinicia sozinho; dá para cancelar até lá.');

// "Reabrir o sistema": fecha o host e abre de novo no mesmo endereço.
await app.close();
app = createApp({ dataPath, autoBackup: false, now: () => clock, edition });
await app.listen({ port });
await page.goto(origin + '/ui/');
await page.getByText('Entrar').first().waitFor();
await login();
await page.goto(origin + '/ui/#backup'); await page.reload();
await page.locator('#bk-last').waitFor();
await shot('backup-restaurado', 'Depois de reabrir: dados do backup de volta e os dados de antes guardados como "Antes de restaurar" (dá para desfazer).');
await nav('Serviços');
await page.waitForTimeout(600);
await shot('servico-lancado-por-engano-sumiu', 'O serviço lançado depois do backup sumiu: os dados são os da cópia escolhida. A restauração fica na auditoria.');
await nav('Auditoria');
await shot('auditoria-restauracao', 'Auditoria: pedido de restauração, restauração feita e ativação da licença, com quem fez.');

/* 3. Atualização automática (o estado vem do Electron; aqui ele é simulado no navegador) */
const sim = await ctx.newPage();
await sim.addInitScript(`window.nexusDesktop = { savePdf: async () => null, relaunch: async () => true, checkUpdate: async () => true, installUpdate: async () => true,
  updateState: async () => ({ status: 'ready', version: '0.9.1', notes: null }), onUpdate: () => () => {} };`);
await sim.goto(origin + '/ui/#sobre');
await sim.locator('#up-install').waitFor();
await sim.waitForTimeout(600);
await shot('atualizacao-pronta', 'Versão nova baixada em segundo plano: instala sozinha ao fechar o sistema ou na hora, em "Reiniciar e atualizar agora". Estado simulado no navegador para o print.', sim);
await sim.close();

await ctx.close(); await browser.close(); await app.close();
const video = fs.readdirSync(out).filter(f => f.endsWith('.webm') && f.startsWith('page@')).map(f => [f, fs.statSync(path.join(out, f)).size]).sort((a, b) => b[1] - a[1]);
if (video[0]) fs.renameSync(path.join(out, video[0][0]), path.join(out, 'fluxo-licenca-e-restauracao.webm'));
for (const [f] of video.slice(1)) fs.rmSync(path.join(out, f), { force: true });
captions.push('| fluxo-licenca-e-restauracao.webm | Vídeo do fluxo de licença e restauração, em tempo real. |');
fs.writeFileSync(path.join(out, 'capturas.md'), ['| Arquivo | O que mostra |', '|---|---|', ...captions].join('\n') + '\n');
fs.rmSync(dir, { recursive: true, force: true });
console.log('Material salvo em ' + out);
