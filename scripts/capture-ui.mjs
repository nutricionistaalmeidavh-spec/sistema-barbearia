/**
 * Tour visual das telas principais, para comparar antes/depois do refinamento de UI. Dados fictícios.
 * Uso: node scripts/capture-ui.mjs <pasta-de-saida> [--css arquivo.css] [--no-video]
 *   --css injeta uma folha de estilo extra (usado para comparar direções visuais).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { createApp } from '../apps/server/src/server.mjs';

// Senhas descartáveis geradas a cada execução: não aparecem nas telas nem ficam no repositório.
const ADMIN_PASS = randomBytes(12).toString('base64url'), RECEPTION_PASS = randomBytes(12).toString('base64url');
const args = process.argv.slice(2);
const out = path.resolve(args.find(a => !a.startsWith('--') && !['--css', '--look'].includes(args[args.indexOf(a) - 1])) ?? 'midia/ui');
const extraCss = args.includes('--css') ? fs.readFileSync(args[args.indexOf('--css') + 1], 'utf8') : null;
const withVideo = !args.includes('--no-video');
const look = args.includes('--look') ? args[args.indexOf('--look') + 1] : null;
fs.mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-media-'));
// O navegador fica sempre em sexta, 04/12/2026, 10h40. O servidor anda no tempo para criar o histórico das últimas semanas.
const NOW = new Date(2026, 11, 4, 10, 40);
const DAY = '2026-12-04';
let clock = NOW;
const app = createApp({ dataPath: path.join(dir, 'barbearia.db'), autoBackup: false, now: () => clock });
const origin = await app.listen({ port: 0 });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 2, locale: 'pt-BR', timezoneId: Intl.DateTimeFormat().resolvedOptions().timeZone,
  ...(withVideo ? { recordVideo: { dir: out, size: { width: 1440, height: 860 } } } : {}) });
await ctx.addInitScript(`{ const T = ${NOW.getTime()}; const D = Date; class F extends D { constructor(...a) { super(...(a.length ? a : [T])); } static now() { return T; } } globalThis.Date = F; }`);
if (look) await ctx.addInitScript(l => localStorage.setItem('nb-look', l), look);
const page = await ctx.newPage();
if (extraCss) await ctx.addInitScript(css => addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.append(s); }), extraCss);
const captions = []; let n = 0;
const shot = async (name, caption) => {
  await page.waitForTimeout(500);
  const file = `${String(++n).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: path.join(out, file) });
  captions.push(`| ${file} | ${caption} |`);
};
const type = async (sel, text) => { const l = page.locator(sel); await l.click(); await l.pressSequentially(String(text), { delay: 30 }); };
const call = async (route, method, body) => {
  const r = await page.evaluate(async ([route, method, body]) => {
    const r = await fetch(route, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ commandId: crypto.randomUUID(), ...body }) });
    return r.json();
  }, [route, method, body]);
  if (r?.code && !['OUT_OF_STOCK'].includes(r.code)) throw new Error(`${method} ${route}: ${r.code} ${r.message}`);
  return r;
};
const get = route => page.evaluate(r => fetch(r).then(x => x.json()), route);
const login = async (username, password) => {
  await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));
  await page.evaluate(([u, p]) => fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) }), [username, password]);
};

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


const nav = async label => { await page.locator('.mantine-AppShell-navbar').getByText(label, { exact: true }).click(); await page.waitForTimeout(700); };

/* Entrada */
await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));
await page.goto(origin + '/ui/#home'); await page.reload();
await page.locator('input').first().waitFor();
await shot('entrar', 'Tela de entrada.');
await login('carlos', ADMIN_PASS);
await page.goto(origin + '/ui/#home'); await page.reload();
await page.getByText(/Faturamento (de )?hoje/).waitFor();
await page.waitForTimeout(900);
await shot('inicio', 'Início: o painel do dia.');
await nav('Agenda');
await page.waitForTimeout(600);
await shot('agenda', 'Agenda do dia por barbeiro.');
/* Comanda aberta a partir do atendimento do Lucas */
let k = await call('/api/comandas', 'POST', { appointmentId: ap[1].id });
k = await call(`/api/comandas/${k.id}`, 'PUT', { revision: k.revision, items: [...k.items.map(i => ({ kind: i.kind, refId: i.refId, barberId: i.barberId, qty: i.qty })), { kind: 'product', refId: prd.pomada, barberId: rafa.id, qty: 1 }], tipCents: 1000, tipBarberId: rafa.id });
await page.goto(origin + '/ui/#comandas/' + k.id); await page.waitForTimeout(1200);
await shot('comanda', 'Comanda aberta com serviço, produto e gorjeta.');
await nav('Caixa'); await shot('caixa', 'Caixa do dia.');
await nav('Estoque'); await shot('estoque', 'Estoque.');
await nav('Comissões'); await shot('comissoes', 'Comissões.');
await nav('Relatórios'); await page.waitForTimeout(500); await shot('relatorios', 'Relatórios.');
await nav('Clientes'); await shot('clientes', 'Clientes.');
await nav('Serviços'); await shot('servicos', 'Serviços.');

await ctx.close(); await browser.close(); await app.close();
const video = fs.readdirSync(out).find(f => f.endsWith('.webm') && f.startsWith('page@'));
if (video) fs.renameSync(path.join(out, video), path.join(out, 'tour.webm'));
fs.writeFileSync(path.join(out, 'capturas.md'), ['| Arquivo | O que mostra |', '|---|---|', ...captions].join('\n') + '\n');
fs.rmSync(dir, { recursive: true, force: true });
console.log('Material salvo em ' + out);
