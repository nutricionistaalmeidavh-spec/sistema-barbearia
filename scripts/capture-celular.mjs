/**
 * Prints e vídeo curto do celular do barbeiro (Wi-Fi da barbearia). Dados e senhas fictícios.
 * Uso: node scripts/capture-celular.mjs <pasta-de-saida>   (requer Playwright e npm run ui:build)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { createApp } from '../apps/server/src/server.mjs';

const out = path.resolve(process.argv[2] ?? 'midia/celular');
fs.mkdirSync(out, { recursive: true });
const PASS = { dono: randomBytes(12).toString('base64url'), bruno: randomBytes(12).toString('base64url') };
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-cel-'));
const NOW = new Date(2026, 11, 4, 10, 40), DAY = '2026-12-04';
let clock = new Date(2026, 11, 2, 15, 0);
const app = createApp({ dataPath: path.join(dir, 'barbearia.db'), autoBackup: false, now: () => clock });
const origin = await app.listen({ port: 0 });
// Endereço de exemplo na tela (o real depende da rede de cada barbearia).
await app.configureLan({ port: 0, host: '127.0.0.1', urls: ['http://192.168.0.10:3535/'] });

let jar = '';
const call = async (route, method = 'GET', body) => {
  const res = await fetch(origin + route, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(jar ? { cookie: jar } : {}) }, body: body ? JSON.stringify({ commandId: randomBytes(8).toString('hex'), ...body }) : undefined });
  const set = res.headers.get('set-cookie'); if (set) jar = set.split(';')[0];
  const data = await res.json(); if (res.status >= 400) throw new Error(`${method} ${route}: ${data.message}`); return data;
};
await call('/api/auth/setup', 'POST', { username: 'carlos', password: PASS.dono, displayName: 'Carlos Mendes' });
let st = await call('/api/settings');
st = await call('/api/settings', 'PUT', { revision: st.revision, displayName: 'Barbearia Navalha de Ouro' });
const week = [2, 3, 4, 5, 6].map(weekday => [{ weekday, start: 540, end: 720 }, { weekday, start: 780, end: 1140 }]).flat();
const svc = {};
svc.corte = (await call('/api/services', 'POST', { name: 'Corte degradê', priceCents: 4500, durationMin: 40, commissionBp: 4000 })).id;
svc.barba = (await call('/api/services', 'POST', { name: 'Barba completa', priceCents: 3500, durationMin: 25 })).id;
svc.combo = (await call('/api/services', 'POST', { name: 'Corte + Barba', isCombo: true, priceCents: 7000, durationMin: 60, comboItems: [svc.corte, svc.barba] })).id;
const op = await call('/api/operators', 'POST', { username: 'bruno', password: PASS.bruno, displayName: 'Bruno Costa', role: 'barber' });
const bruno = (await call('/api/barbers', 'POST', { name: 'Bruno Costa', color: '#7048e8', schedule: week, operatorId: op.id })).id;
const rafa = (await call('/api/barbers', 'POST', { name: 'Rafael Lima', color: '#e8590c', schedule: week })).id;
// Dias anteriores: comandas fechadas que viram comissão do Bruno.
await call('/api/cash/open', 'POST', { openingCents: 10000 });
for (const [name, items, tip] of [['João da Silva', [svc.corte], 1000], ['Lucas Andrade', [svc.combo], 0], ['Felipe Nogueira', [svc.barba], 500]]) {
  const k = await call('/api/comandas', 'POST', { clientName: name });
  const f = await call(`/api/comandas/${k.id}`, 'PUT', { revision: k.revision, items: items.map(refId => ({ kind: 'service', refId, barberId: bruno, qty: 1 })), tipCents: tip, tipBarberId: bruno });
  await call(`/api/comandas/${k.id}/close`, 'POST', { revision: f.revision, payments: [{ method: 'pix', amountCents: f.totalCents + tip }] });
}
clock = NOW;
for (const [client, b, start, ids] of [['Gabriel Martins', bruno, '09:30', [svc.barba]], ['Eduardo Pires', bruno, '10:30', [svc.corte]], ['André Luiz Campos', bruno, '14:00', [svc.combo]],
  ['Thiago Rocha', bruno, '16:00', [svc.corte]], ['Cliente do Rafael', rafa, '10:00', [svc.corte]]])
  await call('/api/appointments', 'POST', { barberId: b, clientName: client, date: DAY, start, serviceIds: ids });
const ag = await call(`/api/agenda?date=${DAY}`);
const gab = ag.appointments.find(a => a.clientName === 'Gabriel Martins');
await call(`/api/appointments/${gab.id}/status`, 'POST', { revision: gab.revision, status: 'arrived' }).catch(() => {});

const browser = await chromium.launch();
const captions = []; let n = 0;
const clockScript = `{ const T = ${NOW.getTime()}; const D = Date; class F extends D { constructor(...a) { super(...(a.length ? a : [T])); } static now() { return T; } } globalThis.Date = F; }`;

// 1) O dono liga no computador.
const pc = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'pt-BR' });
await pc.addInitScript(clockScript);
const p1 = await pc.newPage();
await p1.goto(origin + '/ui/');
await p1.locator('#login-user').fill('carlos'); await p1.locator('#login-pass').fill(PASS.dono); await p1.getByRole('button', { name: 'Entrar' }).click();
await p1.getByText(/^Olá,/).waitFor();
await p1.goto(origin + '/ui/#settings');
await p1.locator('#cfg-lan').scrollIntoViewIfNeeded();
await p1.locator('#cfg-lan-on').click({ force: true });
await p1.locator('#cfg-lan-url').waitFor();
await p1.waitForTimeout(600);
const file1 = `${String(++n).padStart(2, '0')}-dono-liga-o-celular.png`;
await p1.locator('#cfg-lan').screenshot({ path: path.join(out, file1) });
captions.push(`| ${file1} | Configurações: o dono liga "Celular dos barbeiros" e aparece o endereço com QR code para o barbeiro abrir. |`);
await pc.close();

// 2) O barbeiro no celular (vídeo curto).
const lanOrigin = `http://127.0.0.1:${(await call('/api/lan')).port}`;
const phone = await browser.newContext({ ...devices['iPhone 13'], locale: 'pt-BR', recordVideo: { dir: out, size: { width: 390, height: 844 } } });
await phone.addInitScript(clockScript);
const p2 = await phone.newPage();
const shot = async (name, caption) => { await p2.waitForTimeout(500); const file = `${String(++n).padStart(2, '0')}-${name}.png`; await p2.screenshot({ path: path.join(out, file) }); captions.push(`| ${file} | ${caption} |`); };
await p2.goto(lanOrigin + '/');
await p2.locator('#login-user').waitFor();
await shot('celular-entrar', 'No celular, o barbeiro abre o endereço e entra com o usuário dele.');
await p2.locator('#login-user').pressSequentially('bruno', { delay: 60 }); await p2.locator('#login-pass').fill(PASS.bruno);
await p2.getByRole('button', { name: 'Entrar' }).click();
await p2.getByText('Gabriel Martins').waitFor();
await shot('celular-agenda-hoje', 'Agenda de hoje: só os clientes dele, com horário, serviço e situação.');
await p2.locator('#m-next').click(); await p2.waitForTimeout(700);
await shot('celular-agenda-amanha', 'Dá para olhar os próximos dias.');
await p2.locator('#m-prev').click(); await p2.waitForTimeout(400);
await p2.locator('label', { hasText: 'Comissões' }).click();
await p2.locator('#m-net').waitFor();
await shot('celular-comissoes', 'Comissões: quanto tem a receber no próximo acerto, com comissões, gorjetas e o detalhe de cada serviço.');
await p2.locator('label', { hasText: 'Agenda' }).click(); await p2.waitForTimeout(800);
await phone.close();
const vids = fs.readdirSync(out).filter(f => f.endsWith('.webm'));
for (const v of vids) fs.renameSync(path.join(out, v), path.join(out, 'video-celular-barbeiro.webm'));

fs.writeFileSync(path.join(out, 'capturas.md'), `| Arquivo | O que mostra |\n|---|---|\n${captions.join('\n')}\n| video-celular-barbeiro.webm | Barbeiro entra pelo celular, vê a agenda de hoje e de amanhã e as comissões. |\n`);
await browser.close(); await app.close();
console.log('ok', out);
