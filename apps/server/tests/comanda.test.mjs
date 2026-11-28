import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server.mjs';

const PASS = 'senha-forte-123';
let seq = 0;
const cid = () => `cx-${++seq}`;
const NOW = new Date(2026, 11, 1, 15, 0);
const DAY = '2026-12-01';

async function boot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-cx-'));
  const app = createApp({ dataPath: path.join(dir, 'barbearia.db'), autoBackup: false, now: () => NOW });
  const origin = await app.listen({ port: 0 });
  const jar = {};
  const call = async (route, { method = 'GET', body, as = 'main' } = {}) => {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (jar[as]) headers.cookie = jar[as];
    const res = await fetch(origin + route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) jar[as] = set.split(';')[0];
    return { status: res.status, body: await res.json() };
  };
  const post = (route, body, as = 'ana') => call(route, { method: 'POST', body: { commandId: cid(), ...body }, as });
  const put = (route, body, as = 'ana') => call(route, { method: 'PUT', body: { commandId: cid(), ...body }, as });
  await call('/api/auth/setup', { method: 'POST', body: { username: 'dono', password: PASS, displayName: 'Dono' } });
  const corte = (await post('/api/services', { name: 'Corte', priceCents: 4500, durationMin: 30, commissionBp: 5000 }, 'main')).body;
  const barba = (await post('/api/services', { name: 'Barba', priceCents: 3500, durationMin: 25 }, 'main')).body;
  const pomada = (await post('/api/products', { name: 'Pomada', priceCents: 3990, costCents: 1800, commissionBp: 1000 }, 'main')).body;
  const week = [2, 3, 4, 5, 6].map(weekday => ({ weekday, start: 540, end: 1140 }));
  const rafa = (await post('/api/barbers', { name: 'Rafael', color: '#e8590c', schedule: week, commissionBp: 4000 }, 'main')).body;
  await call(`/api/barbers/${rafa.id}`, { method: 'PATCH', body: { commandId: cid(), revision: 0, services: [{ serviceId: barba.id, priceCents: 4000, commissionFixedCents: 1500 }] }, as: 'main' });
  await post('/api/operators', { username: 'recepcao', password: PASS, displayName: 'Ana', role: 'reception' }, 'main');
  await call('/api/auth/login', { method: 'POST', body: { username: 'recepcao', password: PASS }, as: 'ana' });
  return { app, call, post, put, corte, barba, pomada, rafa };
}

test('do agendamento à comanda fechada: preço do barbeiro, desconto rateado, gorjeta, troco e comissão', async t => {
  const c = await boot(); t.after(() => c.app.close());
  const ap = (await c.post('/api/appointments', { barberId: c.rafa.id, clientName: 'João', date: DAY, start: '10:00', serviceIds: [c.corte.id, c.barba.id] })).body;
  let k = (await c.post('/api/comandas', { appointmentId: ap.id })).body;
  assert.equal(k.number, 1);
  assert.equal(k.totalCents, 8500, 'corte 45 + barba 40 (preço do Rafael)');
  assert.equal((await c.call(`/api/appointments/${ap.id}`, { as: 'ana' })).body.status, 'in_service');
  assert.equal((await c.post('/api/comandas', { appointmentId: ap.id })).body.code, 'COMANDA_EXISTS');
  k = (await c.put(`/api/comandas/${k.id}`, { revision: k.revision, items: [...k.items.map(i => ({ kind: i.kind, refId: i.refId, barberId: i.barberId, qty: 1 })), { kind: 'product', refId: c.pomada.id, barberId: c.rafa.id, qty: 1 }],
    discount: { kind: 'pct', value: 1000 }, tipCents: 1000, tipBarberId: c.rafa.id })).body;
  assert.equal(k.subtotalCents, 12490);
  assert.equal(k.discountCents, 1249);
  assert.equal(k.dueCents, 11241 + 1000);
  const closedCash = await c.post(`/api/comandas/${k.id}/close`, { revision: k.revision, payments: [{ method: 'pix', amountCents: 12241 }] });
  assert.equal(closedCash.body.code, 'CASH_CLOSED', 'RN-12: precisa de caixa aberto');
  await c.post('/api/cash/open', { openingCents: 10000 });
  const short = await c.post(`/api/comandas/${k.id}/close`, { revision: k.revision, payments: [{ method: 'pix', amountCents: 5000 }] });
  assert.match(short.body.message, /Faltam/);
  const done = await c.post(`/api/comandas/${k.id}/close`, { revision: k.revision, payments: [{ method: 'pix', amountCents: 7241 }, { method: 'cash', amountCents: 5000, receivedCents: 10000 }] });
  assert.equal(done.status, 200);
  assert.equal(done.body.payments[1].changeCents, 5000);
  const [corte, barba, pomada] = done.body.items;
  assert.equal(corte.netCents, 4050); assert.equal(corte.commissionCents, 2025, '50% do serviço sobre o líquido');
  assert.equal(barba.commissionCents, 1500, 'valor fixo do Rafael na barba');
  assert.equal(pomada.commissionCents, 359, '10% da pomada sobre 35,91');
  assert.equal((await c.call(`/api/appointments/${ap.id}`, { as: 'ana' })).body.status, 'done');
  const cash = (await c.call('/api/cash', { as: 'ana' })).body.current;
  assert.equal(cash.expected.cash, 15000, 'troco inicial 100 + 50 em dinheiro');
  assert.equal(cash.expected.pix, 7241);
  assert.equal(cash.sales.tipsCents, 1000);
  assert.equal((await c.put(`/api/comandas/${k.id}`, { revision: done.body.revision, items: [] })).body.code, 'COMANDA_NOT_OPEN', 'RN-13');
});

test('desconto acima do limite e estorno pedem o administrador', async t => {
  const c = await boot(); t.after(() => c.app.close());
  await c.post('/api/cash/open', { openingCents: 0 });
  let k = (await c.post('/api/comandas', { clientName: 'Avulso' })).body;
  const items = [{ kind: 'service', refId: c.corte.id, barberId: c.rafa.id }];
  const over = await c.put(`/api/comandas/${k.id}`, { revision: k.revision, items, discount: { kind: 'pct', value: 2000 } });
  assert.equal(over.body.code, 'DISCOUNT_NEEDS_ADMIN');
  const ok = await c.put(`/api/comandas/${k.id}`, { revision: k.revision, items, discount: { kind: 'pct', value: 2000 }, adminAuth: { username: 'dono', password: PASS } });
  assert.equal(ok.body.totalCents, 3600);
  assert.equal(ok.body.discountAuthorizedBy, 'dono');
  k = (await c.post(`/api/comandas/${k.id}/close`, { revision: ok.body.revision, payments: [{ method: 'debit', amountCents: 3600 }] })).body;
  assert.equal((await c.post(`/api/comandas/${k.id}/refund`, { revision: k.revision, reason: 'Cobrado errado' })).body.code, 'REFUND_NEEDS_ADMIN');
  const ref = await c.post(`/api/comandas/${k.id}/refund`, { revision: k.revision, reason: 'Cobrado errado', adminAuth: { username: 'dono', password: PASS } });
  assert.equal(ref.body.status, 'refunded');
  assert.equal(ref.body.items[0].commissionCents, 0, 'estorno anula a comissão');
  assert.equal((await c.call('/api/cash', { as: 'ana' })).body.current.expected.debit, 0);
  const noItems = (await c.post('/api/comandas', { clientName: 'Vazio' })).body;
  assert.equal((await c.post(`/api/comandas/${noItems.id}/close`, { revision: 0, payments: [{ method: 'cash', amountCents: 0 }] })).body.code, 'EMPTY_COMANDA');
  assert.equal((await c.post(`/api/comandas/${noItems.id}/cancel`, { revision: 0, reason: 'Aberta por engano' })).body.status, 'cancelled');
});

test('caixa: um aberto, sangria, suprimento e fechamento com diferença justificada', async t => {
  const c = await boot(); t.after(() => c.app.close());
  assert.equal((await c.post('/api/cash/open', { openingCents: 20000 })).status, 201);
  assert.equal((await c.post('/api/cash/open', { openingCents: 0 })).body.code, 'CASH_ALREADY_OPEN');
  assert.equal((await c.post('/api/cash/movements', { kind: 'withdrawal', amountCents: 50000, reason: 'Depósito' })).body.code, 'NOT_ENOUGH_CASH');
  await c.post('/api/cash/movements', { kind: 'withdrawal', amountCents: 5000, reason: 'Compra de café' });
  await c.post('/api/cash/movements', { kind: 'supply', amountCents: 2000, reason: 'Troco' });
  assert.equal((await c.post('/api/cash/movements', { kind: 'supply', amountCents: 2000 })).status, 400, 'motivo obrigatório');
  const k = (await c.post('/api/comandas', { clientName: 'Aberta' })).body;
  assert.equal((await c.post('/api/cash/close', { countedCashCents: 17000 })).body.code, 'OPEN_COMANDAS');
  await c.post(`/api/comandas/${k.id}/cancel`, { revision: 0, reason: 'Desistiu' });
  const diff = await c.post('/api/cash/close', { countedCashCents: 16900 });
  assert.equal(diff.body.code, 'NOTE_REQUIRED');
  const closed = await c.post('/api/cash/close', { countedCashCents: 16900, note: 'Faltou R$ 1 de troco' });
  assert.equal(closed.body.status, 'closed');
  assert.equal(closed.body.differenceCents, -100);
  assert.equal((await c.call('/api/cash', { as: 'ana' })).body.current, null);
  assert.equal((await c.call('/api/cash/sessions', { as: 'ana' })).status, 403, 'histórico é do administrador');
  assert.equal((await c.call('/api/cash/sessions')).body.length, 1);
});
