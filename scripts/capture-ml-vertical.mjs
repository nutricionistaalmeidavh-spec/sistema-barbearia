/**
 * Vídeo vertical do anúncio no Mercado Livre: o sistema em uso numa tela em pé (9:16), gravado de verdade. Dados fictícios.
 * O Mercado Livre recusa vídeo com barras/moldura ou feito de imagens paradas e texto, então aqui a tela do sistema ocupa o quadro inteiro.
 * Uso: node scripts/capture-ml-vertical.mjs <pasta-de-saida>
 *   Grava os quadros (1080x1920) em <pasta>/quadros/ e o roteiro de tempos em <pasta>/quadros.txt; o vídeo sai com scripts/montar-ml-vertical.sh.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { createApp } from '../apps/server/src/server.mjs';

const ADMIN_PASS = randomBytes(12).toString('base64url'), RECEPTION_PASS = randomBytes(12).toString('base64url');
const out = path.resolve(process.argv[2] ?? 'midia/ml-vertical');
const framesDir = path.join(out, 'quadros');
fs.rmSync(framesDir, { recursive: true, force: true }); fs.mkdirSync(framesDir, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-media-'));
const NOW = new Date(2026, 11, 4, 10, 40);
const DAY = '2026-12-04';
let clock = NOW;
const app = createApp({ dataPath: path.join(dir, 'barbearia.db'), autoBackup: false, now: () => clock });
const origin = await app.listen({ port: 0 });
// O screencast do Chromium só entrega quadros em 1080x1920 se a escala vier também da linha de comando.
const browser = await chromium.launch({ args: ['--force-device-scale-factor=2'] });
// 540x960 com escala 2 = 1080x1920 de verdade, o layout de tela estreita do próprio sistema.
const ctx = await browser.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2, locale: 'pt-BR', timezoneId: Intl.DateTimeFormat().resolvedOptions().timeZone });
await ctx.addInitScript(`{ const T = ${NOW.getTime()}; const D = Date; class F extends D { constructor(...a) { super(...(a.length ? a : [T])); } static now() { return T; } } globalThis.Date = F; }`);
// Cursor visível (o navegador sem tela não desenha o mouse) e um círculo a cada clique.
await ctx.addInitScript(() => addEventListener('DOMContentLoaded', () => {
  const s = document.createElement('style');
  s.textContent = `#fx-cur{position:fixed;left:0;top:0;width:26px;height:26px;margin:-4px 0 0 -3px;z-index:2147483647;pointer-events:none;transition:transform .08s}
  #fx-cur.down{transform:scale(.85)} .fx-tap{position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(13,110,253,.35);z-index:2147483646;pointer-events:none;animation:fxt .45s ease-out forwards}
  @keyframes fxt{from{transform:scale(.3);opacity:1}to{transform:scale(1.4);opacity:0}}`;
  document.head.append(s);
  const c = document.createElement('div'); c.id = 'fx-cur';
  c.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2l16 10.5-7.2 1.3 4.1 7.6-3 1.6-4.1-7.7L4 20z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  document.body.append(c);
  const p = JSON.parse(sessionStorage.fxPos || '[270,700]'); c.style.translate = `${p[0]}px ${p[1]}px`;
  addEventListener('mousemove', e => { c.style.translate = `${e.clientX}px ${e.clientY}px`; sessionStorage.fxPos = JSON.stringify([e.clientX, e.clientY]); }, true);
  addEventListener('mousedown', e => { c.classList.add('down'); const t = document.createElement('div'); t.className = 'fx-tap'; t.style.left = e.clientX + 'px'; t.style.top = e.clientY + 'px'; document.body.append(t); setTimeout(() => t.remove(), 500); }, true);
  addEventListener('mouseup', () => c.classList.remove('down'), true);
}));
const page = await ctx.newPage();
const call = async (route, method, body) => {
  const r = await page.evaluate(async ([route, method, body]) => {
    const r = await fetch(route, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ commandId: crypto.randomUUID(), ...body }) });
    return r.json();
  }, [route, method, body]);
  if (r?.code && !['OUT_OF_STOCK'].includes(r.code)) throw new Error(`${method} ${route}: ${r.code} ${r.message}`);
  return r;
};
const get = route => page.evaluate(r => fetch(r).then(x => x.json()), route);

await page.goto(origin + '/ui/');
await page.getByText('Primeiro acesso').waitFor();
await page.evaluate(pass => fetch('/api/auth/setup', { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'carlos', password: pass, displayName: 'Carlos Mendes', shopName: 'Barbearia Navalha de Ouro' }) }), ADMIN_PASS);
await call('/api/operators', 'POST', { username: 'ana', password: RECEPTION_PASS, displayName: 'Ana Souza', role: 'reception' });

/* Cadastros base (os mesmos das etapas anteriores) */
const svc = {};
for (const [k, name, cat, price, dur, comm] of [['corte', 'Corte degradê', 'Cabelo', 4500, 30], ['barba', 'Barba completa', 'Barba', 3500, 25], ['sobr', 'Sobrancelha', 'Rosto', 1500, 10],
  ['pig', 'Pigmentação', 'Cabelo', 3000, 20, 5000], ['infantil', 'Corte infantil', 'Cabelo', 3500, 25]])
  svc[k] = (await call('/api/services', 'POST', { name, category: cat, priceCents: price, durationMin: dur, commissionBp: comm ?? null })).id;
svc.combo = (await call('/api/services', 'POST', { name: 'Corte + Barba', isCombo: true, priceCents: 7000, durationMin: 55, comboItems: [svc.corte, svc.barba] })).id;
const week = (days, a = [540, 720], b = [780, 1140]) => days.flatMap(weekday => [{ weekday, start: a[0], end: a[1] }, { weekday, start: b[0], end: b[1] }]);
const rafa = await call('/api/barbers', 'POST', { name: 'Rafael Lima', color: '#e8590c', commissionBp: 4500, schedule: week([2, 3, 4, 5, 6]) });
const diego = await call('/api/barbers', 'POST', { name: 'Diego Ramos', color: '#2f9e44', schedule: week([2, 3, 4, 5, 6], [600, 720], [780, 1200]) });
const bruno = await call('/api/barbers', 'POST', { name: 'Bruno Costa', color: '#7048e8', schedule: week([4, 5, 6]) });
const barbers = [rafa, diego, bruno];
const cli = [];
for (const [i, name] of ['João da Silva', 'Pedro Henrique Souza', 'Lucas Andrade', 'Gabriel Martins', 'Thiago Rocha', 'Felipe Nogueira', 'André Luiz Campos', 'Matheus Cardoso', 'Vinícius Barros', 'Eduardo Pires', 'Gustavo Moreira', 'Leonardo Dias', 'Rodrigo Teixeira', 'Caio Fernandes', 'Daniel Moura'].entries())
  cli.push(await call('/api/clients', 'POST', { name, phone: `(31) 97777-${String(1000 + i * 37).padStart(4, '0')}` }));
const prd = {};
for (const [k, name, cat, barcode, cost, price, comm, min] of [['pomada', 'Pomada modeladora 120 g', 'Finalizadores', '7890000000118', 1800, 3990, 1000, 5], ['oleo', 'Óleo para barba 30 ml', 'Barba', '7890000000101', 1900, 4500, 1000, 4],
  ['shampoo', 'Shampoo anticaspa 250 ml', 'Cabelo', '7890000000125', 1500, 3200, null, 3], ['cerveja', 'Cerveja long neck', 'Bebidas', null, 450, 1200, null, 12], ['refri', 'Refrigerante lata', 'Bebidas', null, 280, 700, null, 12]])
  prd[k] = (await call('/api/products', 'POST', { name, category: cat, barcode, costCents: cost, priceCents: price, commissionBp: comm, minStock: min })).id;

/* Histórico: 3 semanas de movimento, com o relógio do servidor andando dia a dia */
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = l => l[Math.floor(rnd() * l.length)];
clock = new Date(2026, 10, 12, 9, 0);
await call('/api/stock/movements', 'POST', { productId: prd.pomada, kind: 'entry', qty: 24, unitCostCents: 1800, reason: 'NF 1182 · Distribuidora Fio Dourado' });
await call('/api/stock/movements', 'POST', { productId: prd.oleo, kind: 'entry', qty: 10, unitCostCents: 1900, reason: 'NF 1182 · Distribuidora Fio Dourado' });
await call('/api/stock/movements', 'POST', { productId: prd.shampoo, kind: 'entry', qty: 8, unitCostCents: 1500, reason: 'NF 1182 · Distribuidora Fio Dourado' });
await call('/api/stock/movements', 'POST', { productId: prd.cerveja, kind: 'entry', qty: 48, unitCostCents: 450, reason: 'Atacadão' });
await call('/api/stock/movements', 'POST', { productId: prd.refri, kind: 'entry', qty: 24, unitCostCents: 280, reason: 'Atacadão' });
const sell = async (barber, client, services, products, tip = 0, pay = 'pix') => {
  let k = await call('/api/comandas', 'POST', { clientId: client.id });
  const items = [...services.map(s => ({ kind: 'service', refId: svc[s], barberId: barber.id })), ...products.map(p => ({ kind: 'product', refId: prd[p], barberId: barber.id, qty: 1 }))];
  k = await call(`/api/comandas/${k.id}`, 'PUT', { revision: k.revision, items, tipCents: tip, tipBarberId: tip ? barber.id : null });
  const payments = pay === 'split' ? [{ method: 'cash', amountCents: Math.min(5000, k.dueCents) }, ...(k.dueCents > 5000 ? [{ method: 'credit', amountCents: k.dueCents - 5000 }] : [])] : [{ method: pay, amountCents: k.dueCents }];
  return call(`/api/comandas/${k.id}/close`, 'POST', { revision: k.revision, payments });
};
for (let d = new Date(2026, 10, 12); d < new Date(2026, 11, 4); d.setDate(d.getDate() + 1)) {
  const wd = d.getDay(); if (wd === 0 || wd === 1) continue;
  clock = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 9, 0);
  await call('/api/cash/open', 'POST', { openingCents: 15000 });
  const count = 6 + Math.floor(rnd() * 7) + (wd >= 5 ? 4 : 0);
  for (let i = 0; i < count; i++) {
    clock = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 9 + Math.floor(i * 10 / count), Math.floor(rnd() * 59));
    const b = wd >= 4 ? pick(barbers) : pick([rafa, diego]);
    const services = [pick(['corte', 'corte', 'combo', 'barba', 'corte', 'infantil', 'pig'])]; if (rnd() < .2) services.push('sobr');
    const products = rnd() < .3 ? [pick(['pomada', 'pomada', 'oleo', 'shampoo', 'cerveja', 'refri'])] : [];
    await sell(b, pick(cli), services, products, rnd() < .25 ? pick([500, 1000, 1000, 2000]) : 0, pick(['pix', 'pix', 'cash', 'debit', 'credit', 'split']));
  }
  clock = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 19, 30);
  const cur = (await get('/api/cash')).current;
  await call('/api/cash/close', 'POST', { countedCashCents: cur.expected.cash });
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (day === '2026-11-20') await call('/api/stock/movements', 'POST', { productId: prd.cerveja, kind: 'loss', qty: 2, reason: 'Quebrou na geladeira' });
  if (day === '2026-11-28') { // sábado: o dono fecha a comissão de todos até hoje
    clock = new Date(2026, 10, 28, 19, 45);
    await call('/api/stock/movements', 'POST', { productId: prd.shampoo, kind: 'adjust', counted: 2, reason: 'Contagem de fim de mês' });
    for (const b of barbers) await call('/api/payouts', 'POST', { barberId: b.id, to: day, note: 'Pago no Pix' });
  }
  if (day === '2026-12-02') await call('/api/advances', 'POST', { barberId: bruno.id, amountCents: 8000, reason: 'Adiantamento' });
}

/* Hoje de manhã: agenda e algumas comandas */
clock = new Date(2026, 11, 4, 8, 55);
await call('/api/cash/open', 'POST', { openingCents: 15000 });
const book = (b, c, start, services) => call('/api/appointments', 'POST', { barberId: b.id, clientId: c.id, date: DAY, start, serviceIds: services.map(x => svc[x]) });
const ap = [await book(rafa, cli[1], '09:00', ['combo']), await book(rafa, cli[2], '10:00', ['corte']), await book(rafa, cli[3], '11:00', ['corte', 'sobr']), await book(rafa, cli[4], '14:00', ['barba']),
  await book(diego, cli[6], '10:00', ['corte']), await book(diego, cli[7], '11:00', ['pig']), await book(diego, cli[8], '13:30', ['combo']), await book(bruno, cli[10], '09:30', ['infantil']), await book(bruno, cli[11], '11:30', ['barba'])];
const fromAgenda = async (a, products, tip, pay) => {
  await call(`/api/appointments/${a.id}/status`, 'POST', { revision: a.revision, status: 'arrived' });
  let k = await call('/api/comandas', 'POST', { appointmentId: a.id });
  if (products.length || tip) k = await call(`/api/comandas/${k.id}`, 'PUT', { revision: k.revision, items: [...k.items.map(i => ({ kind: i.kind, refId: i.refId, barberId: i.barberId, qty: i.qty })), ...products.map(x => ({ kind: 'product', refId: prd[x], barberId: k.items[0].barberId, qty: 1 }))], tipCents: tip, tipBarberId: tip ? k.items[0].barberId : null });
  return call(`/api/comandas/${k.id}/close`, 'POST', { revision: k.revision, payments: [{ method: pay, amountCents: k.dueCents }] });
};
clock = new Date(2026, 11, 4, 9, 58); await fromAgenda(ap[0], ['pomada'], 1000, 'pix');
clock = new Date(2026, 11, 4, 10, 5); await fromAgenda(ap[7], [], 0, 'cash');
clock = new Date(2026, 11, 4, 10, 32); await fromAgenda(ap[4], ['cerveja'], 0, 'debit');
await call(`/api/appointments/${ap[1].id}/status`, 'POST', { revision: ap[1].revision, status: 'arrived' });
await call(`/api/appointments/${ap[3].id}/status`, 'POST', { revision: ap[3].revision, status: 'confirmed' });
clock = NOW;

/* ---------- Gravação ---------- */
let mouse = [270, 700];
const wait = ms => page.waitForTimeout(ms);
const moveTo = async (loc, { dx = 0.5, dy = 0.5 } = {}) => {
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  const x = b.x + b.width * dx, y = b.y + b.height * dy;
  const dist = Math.hypot(x - mouse[0], y - mouse[1]);
  await page.mouse.move(x, y, { steps: Math.max(8, Math.round(dist / 14)) });
  mouse = [x, y];
};
const tap = async (loc, opt) => { await moveTo(loc, opt); await wait(140); await page.mouse.down(); await wait(70); await page.mouse.up(); await wait(350); };
const typeIn = async (loc, text, delay = 85) => { await tap(loc); await loc.pressSequentially(String(text), { delay }); await wait(250); };
const scrollBy = async (dy, ms = 1200) => { const n = Math.round(ms / 40); for (let i = 0; i < n; i++) { await page.mouse.wheel(0, dy / n); await wait(40); } };
const menu = async label => {
  await tap(page.getByRole('button', { name: 'Abrir menu' }));
  await wait(450);
  await tap(page.locator('.mantine-AppShell-navbar').getByText(label, { exact: true }));
  await wait(500);
};

await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));
await page.goto(origin + '/ui/#home'); await page.reload();
await page.locator('input').first().waitFor();
await page.mouse.move(...mouse);
await wait(600);

const cdp = await ctx.newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', async f => {
  const file = `q${String(frames.length).padStart(5, '0')}.jpg`;
  frames.push({ file, t: f.metadata.timestamp });
  fs.writeFileSync(path.join(framesDir, file), Buffer.from(f.data, 'base64'));
  await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
});
const marks = [];
const mark = label => marks.push({ label, t: Date.now() / 1000 });
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1080, maxHeight: 1920, everyNthFrame: 1 });
// Mantém quadros chegando mesmo com a tela parada (o screencast só manda quando algo muda).
await page.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;opacity:.01;z-index:2147483647;pointer-events:none'; document.documentElement.append(d); let i = 0; setInterval(() => { d.style.background = (i++ % 2) ? '#fff' : '#fefefe'; }, 33); });
mark('inicio');
await wait(500);

/* 1. Entrar */
await typeIn(page.getByLabel('Usuário'), 'carlos');
await typeIn(page.getByLabel('Senha'), ADMIN_PASS.slice(0, 8), 60);
await page.getByLabel('Senha').fill(ADMIN_PASS);
await tap(page.getByRole('button', { name: 'Entrar' }));
await page.getByText(/Faturamento (de )?hoje/).waitFor();
mark('painel');
await wait(1100);
await scrollBy(600, 1100);
await wait(500);

/* 2. Agenda: novo agendamento clicando num horário livre */
await menu('Agenda');
mark('agenda');
await page.getByText('Pedro Henrique Souza').first().waitFor();
await wait(700);
const slot = (barber, hhmm) => page.locator(`[aria-label^="Horário livre ${barber} ${DAY} ${hhmm}:00"]`);
await tap(slot('Rafael Lima', '13:00'));
await page.locator('#ap-client').waitFor();
await wait(500);
await typeIn(page.locator('#ap-client'), 'joao', 120);
await tap(page.getByRole('option', { name: /João da Silva/ }));
await tap(page.locator('#ap-services'));
await tap(page.getByRole('option', { name: 'Corte degradê' }));
await tap(page.getByRole('option', { name: 'Sobrancelha' }));
await page.keyboard.press('Escape');
await wait(600);
await tap(page.locator('#ap-save'));
await page.getByText('João da Silva agendado às 13:00').waitFor();
await wait(1000);

/* 3. Cliente chegou: abre a comanda, produto pelo código de barras, gorjeta e Pix */
await tap(page.locator('[title="Lucas Andrade"]').first());
await page.locator('#ag-comanda').waitFor();
await wait(500);
mark('comanda');
await tap(page.locator('#ag-comanda'));
await page.locator('#cmd-prd').waitFor();
// Na tela estreita a lista de comandas espreme o editor; para o vídeo ela some (no computador da recepção fica ao lado).
await page.evaluate(() => { const t = [...document.querySelectorAll('p')].find(e => e.textContent.startsWith('ABERTAS (')); if (t) t.parentElement.style.display = 'none'; });
await wait(700);
await typeIn(page.locator('#cmd-prd'), '7890000000118', 45);
await tap(page.getByRole('option', { name: /Pomada/ }));
await wait(500);
await typeIn(page.locator('#cmd-tip'), '10', 120);
await tap(page.locator('#cmd-tip-ok'));
await wait(600);
await tap(page.locator('#cmd-pay'));
await page.locator('#pay-pix').waitFor();
await wait(600);
await tap(page.locator('#pay-pix'));
await wait(600);
await tap(page.locator('#pay-close'));
await page.getByText(/Comanda nº \d+ fechada/).waitFor();
await wait(1200);

/* 4. Caixa, comissões, estoque e relatórios */
await menu('Caixa'); mark('caixa');
await wait(1600);
await menu('Comissões'); mark('comissoes');
await wait(1600);
await menu('Estoque'); mark('estoque');
await wait(1500);
await menu('Relatórios'); mark('relatorios');
await wait(1000); await scrollBy(650, 1400); await wait(1300);
mark('fim');

await cdp.send('Page.stopScreencast');
await wait(300);
await browser.close(); await app.close();
fs.rmSync(dir, { recursive: true, force: true });
// Lista no formato do concat do ffmpeg: cada quadro fica na tela até o próximo chegar (tempo real).
const lines = ['ffconcat version 1.0'];
frames.forEach((f, i) => { lines.push(`file 'quadros/${f.file}'`); lines.push(`duration ${((frames[i + 1]?.t ?? f.t + 0.04) - f.t).toFixed(4)}`); });
lines.push(`file 'quadros/${frames.at(-1).file}'`);
fs.writeFileSync(path.join(out, 'quadros.txt'), lines.join('\n') + '\n');
const t0 = frames[0].t;
fs.writeFileSync(path.join(out, 'marcas.json'), JSON.stringify(marks.map(m => ({ ...m, t: +(m.t - t0).toFixed(2) })), null, 1));
console.log(`${frames.length} quadros, ${(frames.at(-1).t - t0).toFixed(1)} s. Saída em ${out}`);
