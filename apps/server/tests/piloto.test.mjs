import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server.mjs';

// Ajustes do piloto com personas: liberação com motivo, barbeiro ligado ao usuário, minhas comissões.
const PASS = 'senha-forte-123';
let seq = 0;
const cid = () => `pl-${++seq}`;
const NOW = new Date(2026, 11, 1, 15, 0);
const DAY = '2026-12-01';

async function boot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-pl-'));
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
  const send = (method, route, body, as) => call(route, { method, body: { commandId: cid(), ...body }, as });
  await call('/api/auth/setup', { method: 'POST', body: { username: 'dono', password: PASS, displayName: 'Dono' } });
  const corte = (await send('POST', '/api/services', { name: 'Corte', priceCents: 5000, durationMin: 30, commissionBp: 5000 }, 'main')).body;
  const week = [0, 1, 2, 3, 4, 5, 6].map(weekday => ({ weekday, start: 540, end: 1140 }));
  const rafa = (await send('POST', '/api/barbers', { name: 'Rafael Lima', color: '#e8590c', schedule: week }, 'main')).body;
  await send('POST', '/api/operators', { username: 'recepcao', password: PASS, displayName: 'Ana', role: 'reception' }, 'main');
  const bruno = (await send('POST', '/api/operators', { username: 'rafael', password: PASS, displayName: 'Rafael Lima', role: 'barber' }, 'main')).body;
  await call('/api/auth/login', { method: 'POST', body: { username: 'recepcao', password: PASS }, as: 'ana' });
  await call('/api/auth/login', { method: 'POST', body: { username: 'rafael', password: PASS }, as: 'rafa' });
  return { app, call, send, corte, rafa, barberUser: bruno };
}

test('sem o dono por perto: desconto e encaixe liberados com motivo vão para o Início do dono', async t => {
  const c = await boot(); t.after(() => c.app.close());
  await c.send('POST', '/api/cash/open', { openingCents: 0 }, 'ana');
  const k = (await c.send('POST', '/api/comandas', { clientName: 'Amigo' }, 'ana')).body;
  const items = [{ kind: 'service', refId: c.corte.id, barberId: c.rafa.id }];
  const over = await c.send('PUT', `/api/comandas/${k.id}`, { revision: k.revision, items, discount: { kind: 'pct', value: 1500 } }, 'ana');
  assert.equal(over.body.code, 'DISCOUNT_NEEDS_ADMIN');
  assert.equal(over.body.details.byReason, true);
  const ok = await c.send('PUT', `/api/comandas/${k.id}`, { revision: k.revision, items, discount: { kind: 'pct', value: 1500 }, approvalReason: 'Cliente amigo do dono' }, 'ana');
  assert.equal(ok.body.totalCents, 4250);
  assert.match(ok.body.discountAuthorizedBy, /recepcao \(motivo: Cliente amigo do dono\)/);

  const first = await c.send('POST', '/api/appointments', { barberId: c.rafa.id, clientName: 'Pedro', date: DAY, start: '16:00', serviceIds: [c.corte.id] }, 'ana');
  assert.equal(first.status, 201);
  const clash = await c.send('POST', '/api/appointments', { barberId: c.rafa.id, clientName: 'Lucas', date: DAY, start: '16:00', serviceIds: [c.corte.id], overbook: true }, 'ana');
  assert.equal(clash.body.code, 'SLOT_TAKEN');
  const fit = await c.send('POST', '/api/appointments', { barberId: c.rafa.id, clientName: 'Lucas', date: DAY, start: '16:00', serviceIds: [c.corte.id], overbook: true, approvalReason: 'Rafael aceitou' }, 'ana');
  assert.equal(fit.status, 201);
  assert.equal(fit.body.overbooked, true);

  const dash = (await c.call('/api/dashboard')).body;
  assert.deepEqual(dash.approvals.map(a => [a.kind, a.reason, a.by]).sort(), [['discount', 'Cliente amigo do dono', 'Ana'], ['overbook', 'Rafael aceitou', 'Ana']]);
  assert.equal((await c.call('/api/dashboard', { as: 'ana' })).body.approvals, undefined, 'só o dono vê');

  // O dono pode voltar a exigir a senha.
  const s = (await c.call('/api/settings')).body;
  assert.equal((await c.send('PUT', '/api/settings', { revision: s.revision, approvalMode: 'pin' }, 'main')).body.approvalMode, 'pin');
  const k2 = (await c.send('POST', '/api/comandas', { clientName: 'Outro' }, 'ana')).body;
  const denied = await c.send('PUT', `/api/comandas/${k2.id}`, { revision: k2.revision, items, discount: { kind: 'pct', value: 1500 }, approvalReason: 'tanto faz' }, 'ana');
  assert.equal(denied.body.code, 'DISCOUNT_NEEDS_ADMIN');
  assert.equal(denied.body.details.byReason, false);
});

test('barbeiro: ligado pelo nome ou pelo cadastro, vê só as próprias comissões', async t => {
  const c = await boot(); t.after(() => c.app.close());
  assert.equal((await c.call('/api/auth/status', { as: 'rafa' })).body.user.barberId, c.rafa.id, 'mesmo nome liga sozinho');
  assert.equal((await c.call('/api/me/commissions', { as: 'ana' })).status, 403);

  await c.send('POST', '/api/cash/open', { openingCents: 0 }, 'ana');
  const k = (await c.send('POST', '/api/comandas', { clientName: 'João' }, 'ana')).body;
  const filled = (await c.send('PUT', `/api/comandas/${k.id}`, { revision: k.revision, items: [{ kind: 'service', refId: c.corte.id, barberId: c.rafa.id }], tipCents: 1000, tipBarberId: c.rafa.id }, 'ana')).body;
  await c.send('POST', `/api/comandas/${k.id}/close`, { revision: filled.revision, payments: [{ method: 'pix', amountCents: 6000 }] }, 'ana');
  const mine = (await c.call('/api/me/commissions', { as: 'rafa' })).body;
  assert.equal(mine.totals.commissionCents, 2500);
  assert.equal(mine.totals.tipsCents, 1000);
  assert.equal(mine.totals.netCents, 3500);

  // Ligação explícita: outro nome no cadastro continua ligado; usuário de outro perfil é recusado.
  const ren = await c.send('PATCH', `/api/barbers/${c.rafa.id}`, { revision: c.rafa.revision, name: 'Rafa', operatorId: c.barberUser.id }, 'main');
  assert.equal(ren.body.operatorId, c.barberUser.id);
  assert.equal((await c.call('/api/auth/status', { as: 'rafa' })).body.user.barberId, c.rafa.id);
  const ops = (await c.call('/api/operators')).body;
  const ana = ops.find(o => o.username === 'recepcao');
  assert.equal((await c.send('PATCH', `/api/barbers/${c.rafa.id}`, { revision: ren.body.revision, operatorId: ana.id }, 'main')).status, 400);
});
