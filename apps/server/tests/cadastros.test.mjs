import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server.mjs';

const PASS = 'senha-forte-123';
let seq = 0;
const cid = () => `cmd-${++seq}`;

async function boot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-cad-'));
  const app = createApp({ dataPath: path.join(dir, 'barbearia.db'), autoBackup: false });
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
  const post = (route, body, as) => call(route, { method: 'POST', body: { commandId: cid(), ...body }, as });
  const patch = (route, body, as) => call(route, { method: 'PATCH', body: { commandId: cid(), ...body }, as });
  await call('/api/auth/setup', { method: 'POST', body: { username: 'dono', password: PASS, displayName: 'Dono' } });
  return { app, call, post, patch };
}

test('serviços, combos e regra de inativação', async t => {
  const { app, call, post, patch } = await boot(); t.after(() => app.close());
  const corte = (await post('/api/services', { name: 'Corte', category: 'Cabelo', priceCents: 4500, durationMin: 30 })).body;
  const barba = (await post('/api/services', { name: 'Barba', category: 'Barba', priceCents: 3500, durationMin: 25, commissionBp: 5000 })).body;
  assert.equal((await post('/api/services', { name: 'Ruim', priceCents: 100, durationMin: 7 })).status, 400, 'duração múltipla de 5');
  assert.equal((await post('/api/services', { name: 'Combo 1', isCombo: true, priceCents: 7000, durationMin: 55, comboItems: [corte.id] })).status, 400);
  const combo = await post('/api/services', { name: 'Corte + Barba', isCombo: true, priceCents: 7000, durationMin: 55, comboItems: [corte.id, barba.id] });
  assert.equal(combo.status, 201);
  assert.deepEqual(combo.body.comboItems.sort(), [corte.id, barba.id].sort());
  const off = await patch(`/api/services/${corte.id}`, { revision: corte.revision, active: false });
  assert.equal(off.body.code, 'IN_ACTIVE_COMBO');
  const stale = await patch(`/api/services/${barba.id}`, { revision: 99, priceCents: 4000 });
  assert.equal(stale.body.code, 'REVISION_CONFLICT');
  assert.equal((await call('/api/services')).body.length, 3);
});

test('barbeiro com jornada, exceções de serviço e folga', async t => {
  const { app, call, post, patch } = await boot(); t.after(() => app.close());
  const corte = (await post('/api/services', { name: 'Corte', priceCents: 4500, durationMin: 30 })).body;
  const created = await post('/api/barbers', { name: 'Rafael Lima', phone: '(31) 98888-1111', color: '#E8590C', commissionBp: 4500,
    schedule: [{ weekday: 2, start: 540, end: 720 }, { weekday: 2, start: 780, end: 1140 }] });
  assert.equal(created.status, 201);
  assert.equal(created.body.color, '#e8590c');
  assert.equal(created.body.phone, '(31) 98888-1111');
  assert.equal(created.body.schedule.length, 2);
  const overlap = await patch(`/api/barbers/${created.body.id}`, { revision: 0, schedule: [{ weekday: 1, start: 540, end: 720 }, { weekday: 1, start: 700, end: 800 }] });
  assert.equal(overlap.status, 400);
  const upd = await patch(`/api/barbers/${created.body.id}`, { revision: 0, services: [{ serviceId: corte.id, priceCents: 5500, commissionBp: 5000 }] });
  assert.equal(upd.status, 200);
  assert.equal(upd.body.services[0].priceCents, 5500);
  assert.equal(upd.body.revision, 1);
  const folga = await post('/api/time-off', { barberId: created.body.id, startsAt: '2026-12-24T13:00', endsAt: '2026-12-24T19:00', reason: 'Véspera de Natal' });
  assert.equal(folga.status, 201);
  assert.equal((await call('/api/time-off?from=2026-12-24T00:00&to=2026-12-25T00:00')).body.length, 1);
  assert.equal((await call('/api/time-off?from=2026-12-26T00:00&to=2026-12-27T00:00')).body.length, 0);
  const del = await call(`/api/time-off/${folga.body.id}?commandId=${cid()}`, { method: 'DELETE' });
  assert.equal(del.status, 200);
});

test('produtos não repetem código de barras', async t => {
  const { app, post } = await boot(); t.after(() => app.close());
  assert.equal((await post('/api/products', { name: 'Pomada Modeladora', barcode: '7891234567895', priceCents: 3990, costCents: 1800, minStock: 5 })).status, 201);
  const dup = await post('/api/products', { name: 'Outra', barcode: '7891234567895', priceCents: 1000 });
  assert.equal(dup.body.code, 'BARCODE_TAKEN');
  assert.equal((await post('/api/products', { name: 'Gel', barcode: '12ab', priceCents: 1000 })).status, 400);
});

test('clientes: cadastro rápido, celular repetido, busca sem acento', async t => {
  const { app, call, post, patch } = await boot(); t.after(() => app.close());
  const joao = await post('/api/clients', { name: 'joão da silva', phone: '31 98765-4321' });
  assert.equal(joao.status, 201);
  assert.equal(joao.body.name, 'João da Silva');
  assert.equal(joao.body.phone, '(31) 98765-4321');
  assert.equal(joao.body.whatsapp, 'https://wa.me/5531987654321');
  const dup = await post('/api/clients', { name: 'Maria', phone: '+55 (31) 98765-4321' });
  assert.equal(dup.body.code, 'PHONE_TAKEN');
  assert.equal((await post('/api/clients', { name: 'Maria', phone: '31987654321', allowDuplicatePhone: true })).status, 201);
  assert.equal((await post('/api/clients', { name: 'Zé', phone: '1234' })).body.code, 'INVALID_PHONE');
  assert.equal((await call('/api/clients?q=joao')).body.total, 1);
  assert.equal((await call('/api/clients?q=SILVA')).body.total, 1);
  assert.equal((await call('/api/clients?q=4321')).body.total, 2);
  const off = await patch(`/api/clients/${joao.body.id}`, { revision: 0, active: false });
  assert.equal(off.body.active, false);
  assert.equal((await call('/api/clients?q=joao')).body.total, 0);
  assert.equal((await call('/api/clients?q=joao&inactive=1')).body.total, 1);
});

test('importação CSV com prévia e erros por linha', async t => {
  const { app, call, post } = await boot(); t.after(() => app.close());
  await post('/api/clients', { name: 'Já Existe', phone: '(11) 91111-1111' });
  const csv = '﻿Nome;Celular;E-mail;Nascimento\n' +
    'Pedro Alves;(21) 99999-0001;pedro@exemplo.com;15/03/1990\n' +
    '"Souza, Lucas";21999990002;;\n' +
    'Repetido;(11) 91111-1111;;\n' +
    ';21999990003;;\n' +
    'Data Ruim;21999990004;;31/02/1990\n' +
    'Dobrado;21 99999-0001;;\n';
  const preview = await post('/api/clients/import', { csv, dryRun: true });
  assert.equal(preview.status, 200);
  assert.deepEqual(preview.body.summary, { ok: 2, duplicate: 2, error: 2 });
  assert.equal(preview.body.rows.find(r => r.line === 5).status, 'error');
  assert.equal((await call('/api/clients')).body.total, 1, 'prévia não grava');
  const done = await post('/api/clients/import', { csv, dryRun: false });
  assert.equal(done.status, 201);
  assert.equal(done.body.summary.ok, 2);
  assert.equal((await call('/api/clients')).body.total, 3);
  assert.equal((await call('/api/clients?q=lucas')).body.items[0].name, 'Souza, Lucas');
});

test('recepção mexe em clientes e folgas, mas não no catálogo', async t => {
  const { app, call, post } = await boot(); t.after(() => app.close());
  await post('/api/operators', { username: 'recepcao', password: PASS, displayName: 'Ana', role: 'reception' });
  await call('/api/auth/login', { method: 'POST', body: { username: 'recepcao', password: PASS }, as: 'ana' });
  assert.equal((await call('/api/services', { as: 'ana' })).status, 200);
  assert.equal((await post('/api/services', { name: 'Corte', priceCents: 4500, durationMin: 30 }, 'ana')).status, 403);
  assert.equal((await post('/api/clients', { name: 'Cliente Teste' }, 'ana')).status, 201);
  assert.equal((await post('/api/time-off', { startsAt: '2026-12-25T00:00', endsAt: '2026-12-26T00:00', reason: 'Natal' }, 'ana')).status, 201);
  assert.equal((await call('/api/settings', { as: 'ana' })).body.defaultCommissionBp, 4000);
});
