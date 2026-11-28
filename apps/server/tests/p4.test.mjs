import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server.mjs';

const PASS = 'senha-forte-123';
let seq = 0;
const cid = () => `p4-${++seq}`;
const NOW = new Date(2026, 11, 1, 15, 0);
const DAY = '2026-12-01';

async function boot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-p4-'));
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

const admin = { username: 'dono', password: PASS };
async function sell(c, { items, tipCents = 0, payments }) {
  let k = (await c.post('/api/comandas', { clientName: 'Cliente' })).body;
  k = (await c.put(`/api/comandas/${k.id}`, { revision: k.revision, items, tipCents, tipBarberId: tipCents ? c.rafa.id : null })).body;
  const r = await c.post(`/api/comandas/${k.id}/close`, { revision: k.revision, payments: payments ?? [{ method: 'pix', amountCents: k.dueCents }] });
  return r.body;
}
const stockOf = async (c, id) => (await c.call('/api/stock', { as: 'ana' })).body.find(p => p.id === id);

test('estoque: entrada com custo médio, baixa na venda, volta no estorno, ajuste e bloqueio opcional', async t => {
  const c = await boot(); t.after(() => c.app.close());
  assert.equal((await c.post('/api/stock/movements', { productId: c.pomada.id, kind: 'entry', qty: 10, unitCostCents: 1800 })).status, 403, 'recepção não lança estoque');
  await c.post('/api/stock/movements', { productId: c.pomada.id, kind: 'entry', qty: 10, unitCostCents: 1800 }, 'main');
  const after = (await c.post('/api/stock/movements', { productId: c.pomada.id, kind: 'entry', qty: 10, unitCostCents: 2000 }, 'main')).body;
  assert.equal(after.balance, 20);
  assert.equal(after.costCents, 1900, 'RN-26: custo médio ponderado');
  await c.post('/api/cash/open', { openingCents: 0 });
  const k = await sell(c, { items: [{ kind: 'product', refId: c.pomada.id, qty: 2 }] });
  assert.equal(k.status, 'closed');
  assert.equal((await stockOf(c, c.pomada.id)).balance, 18, 'venda baixa o estoque');
  await c.post(`/api/comandas/${k.id}/refund`, { revision: k.revision, reason: 'Devolveu', adminAuth: admin });
  assert.equal((await stockOf(c, c.pomada.id)).balance, 20, 'estorno devolve');
  assert.equal((await c.post('/api/stock/movements', { productId: c.pomada.id, kind: 'adjust', counted: 19 }, 'main')).status, 400, 'ajuste pede motivo');
  const adj = (await c.post('/api/stock/movements', { productId: c.pomada.id, kind: 'adjust', counted: 19, reason: 'Contagem de sexta' }, 'main')).body;
  assert.equal(adj.balance, 19);
  const hist = (await c.call(`/api/stock/${c.pomada.id}`, { as: 'ana' })).body;
  assert.deepEqual(hist.map(h => [h.kind, h.qty]), [['adjust', -1], ['refund', 2], ['sale', -2], ['entry', 10], ['entry', 10]]);
  const s = (await c.call('/api/settings')).body;
  await c.call('/api/settings', { method: 'PUT', body: { commandId: cid(), revision: s.revision, blockNegativeStock: true } });
  const blocked = await sell(c, { items: [{ kind: 'product', refId: c.pomada.id, qty: 25 }] });
  assert.equal(blocked.code, 'OUT_OF_STOCK', 'RN-25 configurável');
  assert.equal((await stockOf(c, c.pomada.id)).balance, 19, 'nada foi baixado');
});

test('comissões: pendente, vale, fechamento imutável e estorno depois do fechamento vira ajuste', async t => {
  const c = await boot(); t.after(() => c.app.close());
  await c.post('/api/cash/open', { openingCents: 0 });
  await sell(c, { items: [{ kind: 'service', refId: c.corte.id, barberId: c.rafa.id }, { kind: 'product', refId: c.pomada.id, barberId: c.rafa.id, qty: 1 }], tipCents: 1000 });
  assert.equal((await c.call('/api/commissions', { as: 'ana' })).status, 403, 'comissão é do administrador');
  let sum = (await c.call(`/api/commissions?to=${DAY}`)).body.find(r => r.barberId === c.rafa.id);
  assert.equal(sum.commissionCents, 2250 + 399, '50% do corte + 10% da pomada');
  assert.equal(sum.tipsCents, 1000);
  const adv = (await c.post('/api/advances', { barberId: c.rafa.id, amountCents: 1500, reason: 'Vale para o almoço' }, 'main')).body;
  assert.equal(adv.totals.netCents, 2649 + 1000 - 1500);
  assert.equal((await c.post('/api/payouts', { barberId: c.rafa.id, to: '2026-12-31' }, 'main')).body.code, 'FUTURE_CUTOFF');
  assert.equal((await c.post('/api/payouts', { barberId: c.rafa.id, to: DAY, expectedNetCents: 1 }, 'main')).body.code, 'STATEMENT_CHANGED');
  const p = (await c.post('/api/payouts', { barberId: c.rafa.id, to: DAY, expectedNetCents: 2149 }, 'main')).body;
  assert.equal(p.number, 1);
  assert.deepEqual(p.totals, { commissionCents: 2649, tipsCents: 1000, ledgerCents: -1500, netCents: 2149 });
  assert.equal(p.items.length, 2);
  assert.equal((await c.post('/api/payouts', { barberId: c.rafa.id, to: DAY }, 'main')).body.code, 'NOTHING_PENDING');
  const k = (await c.call(`/api/comandas?day=${DAY}`, { as: 'ana' })).body[0];
  await c.post(`/api/comandas/${k.id}/refund`, { revision: k.revision, reason: 'Reclamação', adminAuth: admin });
  const st = (await c.call(`/api/commissions/${c.rafa.id}?to=${DAY}`)).body;
  assert.deepEqual(st.ledger.map(l => l.amountCents), [-2649, -1000], 'comissão e gorjeta já pagas voltam como ajuste');
  assert.equal(st.totals.netCents, -3649);
  assert.equal((await c.call(`/api/payouts/${p.id}`)).body.totals.netCents, 2149, 'fechamento antigo não muda');
});

test('relatório do período e painel do dia', async t => {
  const c = await boot(); t.after(() => c.app.close());
  await c.post('/api/cash/open', { openingCents: 0 });
  await sell(c, { items: [{ kind: 'service', refId: c.corte.id, barberId: c.rafa.id }], payments: [{ method: 'cash', amountCents: 4500 }] });
  await sell(c, { items: [{ kind: 'service', refId: c.barba.id, barberId: c.rafa.id }, { kind: 'product', refId: c.pomada.id, qty: 1 }], tipCents: 500 });
  const r = (await c.call(`/api/reports?from=2026-11-30&to=${DAY}`)).body;
  assert.equal(r.totals.comandas, 2);
  assert.equal(r.totals.revenueCents, 4500 + 4000 + 3990, 'faturamento sem gorjeta');
  assert.equal(r.totals.tipsCents, 500);
  assert.equal(r.totals.averageTicketCents, 6245);
  assert.deepEqual(r.byDay.map(d => d.comandas), [0, 2]);
  assert.deepEqual(r.byMethod.map(m => [m.method, m.amountCents]), [['cash', 4500], ['pix', 8490]]);
  assert.equal(r.byItem[0].name, 'Corte');
  assert.equal((await c.call(`/api/reports?from=${DAY}&to=${DAY}`, { as: 'ana' })).status, 403);
  const d = (await c.call('/api/dashboard', { as: 'ana' })).body;
  assert.equal(d.day, DAY);
  assert.equal(d.sales.revenueCents, 12490);
  assert.equal(d.cash.cashCents, 4500);
  assert.equal(d.byBarber[0].commissionCents, undefined, 'recepção não vê comissão');
  assert.equal(d.pendingCommissionCents, undefined);
  assert.ok(d.lowStock.some(p => p.name === 'Pomada' && p.status === 'empty'), 'pomada vendida sem entrada fica negativa e aparece no painel');
  const da = (await c.call('/api/dashboard')).body;
  assert.ok(da.pendingCommissionCents > 0);
});
