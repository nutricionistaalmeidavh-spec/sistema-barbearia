import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server.mjs';

const PASS = 'senha-forte-123';
let seq = 0;
const cid = () => `ag-${++seq}`;
// Terça, 01/12/2026, 15:00 no horário local do computador.
const NOW = new Date(2026, 11, 1, 15, 0);
const DAY = '2026-12-01';

async function boot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-ag-'));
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
  const post = (route, body, as) => call(route, { method: 'POST', body: { commandId: cid(), ...body }, as });
  const patch = (route, body, as) => call(route, { method: 'PATCH', body: { commandId: cid(), ...body }, as });
  await call('/api/auth/setup', { method: 'POST', body: { username: 'dono', password: PASS, displayName: 'Dono' } });
  const corte = (await post('/api/services', { name: 'Corte', priceCents: 4500, durationMin: 30 })).body;
  const barba = (await post('/api/services', { name: 'Barba', priceCents: 3500, durationMin: 25 })).body;
  const pig = (await post('/api/services', { name: 'Pigmentação', priceCents: 3000, durationMin: 20 })).body;
  const week = [2, 3, 4, 5, 6].flatMap(weekday => [{ weekday, start: 540, end: 720 }, { weekday, start: 780, end: 1140 }]);
  const rafa = (await post('/api/barbers', { name: 'Rafael', color: '#e8590c', schedule: week })).body;
  await patch(`/api/barbers/${rafa.id}`, { revision: 0, services: [{ serviceId: corte.id, durationMin: 40, priceCents: 5500 }, { serviceId: pig.id, enabled: false }] });
  const diego = (await post('/api/barbers', { name: 'Diego', color: '#2f9e44', schedule: week })).body;
  const joao = (await post('/api/clients', { name: 'João', phone: '(31) 98765-4321' })).body;
  await post('/api/operators', { username: 'recepcao', password: PASS, displayName: 'Ana', role: 'reception' });
  await call('/api/auth/login', { method: 'POST', body: { username: 'recepcao', password: PASS }, as: 'ana' });
  return { app, call, post, patch, corte, barba, pig, rafa, diego, joao };
}

test('agendar soma a duração com a do barbeiro e congela o preço previsto', async t => {
  const c = await boot(); t.after(() => c.app.close());
  const r = await c.post('/api/appointments', { barberId: c.rafa.id, clientId: c.joao.id, date: DAY, start: '09:00', serviceIds: [c.corte.id, c.barba.id] }, 'ana');
  assert.equal(r.status, 201);
  assert.equal(r.body.end, '10:05', '40 min (do Rafael) + 25');
  assert.equal(r.body.totalCents, 9000);
  assert.equal(r.body.clientPhone, '(31) 98765-4321');
  const nope = await c.post('/api/appointments', { barberId: c.rafa.id, clientName: 'Avulso', date: DAY, start: '11:00', serviceIds: [c.pig.id] }, 'ana');
  assert.equal(nope.body.code, 'BARBER_DOES_NOT_DO');
  const day = await c.call(`/api/agenda?date=${DAY}`, { as: 'ana' });
  assert.equal(day.body.barbers.length, 2);
  assert.equal(day.body.appointments.length, 1);
});

test('conflito sugere horários e só o administrador libera o encaixe', async t => {
  const c = await boot(); t.after(() => c.app.close());
  await c.post('/api/appointments', { barberId: c.diego.id, clientName: 'Pedro', date: DAY, start: '10:00', serviceIds: [c.corte.id] }, 'ana');
  const clash = await c.post('/api/appointments', { barberId: c.diego.id, clientName: 'Lucas', date: DAY, start: '10:15', serviceIds: [c.corte.id] }, 'ana');
  assert.equal(clash.status, 409);
  assert.equal(clash.body.code, 'SLOT_TAKEN');
  assert.deepEqual(clash.body.details.suggestions.slice(0, 2), ['10:30', '10:45']);
  const wrong = await c.post('/api/appointments', { barberId: c.diego.id, clientName: 'Lucas', date: DAY, start: '10:15', serviceIds: [c.corte.id], overbook: true, adminAuth: { username: 'dono', password: 'errada-errada' } }, 'ana');
  assert.equal(wrong.body.code, 'ADMIN_AUTH_FAILED');
  const ok = await c.post('/api/appointments', { barberId: c.diego.id, clientName: 'Lucas', date: DAY, start: '10:15', serviceIds: [c.corte.id], overbook: true, adminAuth: { username: 'dono', password: PASS } }, 'ana');
  assert.equal(ok.status, 201);
  assert.equal(ok.body.overbooked, true);
  const log = await c.call('/api/audit?limit=5');
  assert.equal(log.body.items.find(a => a.action === 'APPOINTMENT_CREATED').payload.authorizedBy, 'dono');
});

test('fora da jornada e em bloqueio pede confirmação', async t => {
  const c = await boot(); t.after(() => c.app.close());
  const lunch = await c.post('/api/appointments', { barberId: c.diego.id, clientName: 'X', date: DAY, start: '11:45', serviceIds: [c.corte.id] }, 'ana');
  assert.equal(lunch.body.code, 'OUTSIDE_HOURS');
  const monday = await c.post('/api/appointments', { barberId: c.diego.id, clientName: 'X', date: '2026-11-30', start: '10:00', serviceIds: [c.corte.id] }, 'ana');
  assert.match(monday.body.message, /não trabalha neste dia/);
  await c.post('/api/time-off', { barberId: c.diego.id, startsAt: `${DAY}T16:00`, endsAt: `${DAY}T19:00`, reason: 'Dentista' }, 'ana');
  const blocked = await c.post('/api/appointments', { barberId: c.diego.id, clientName: 'X', date: DAY, start: '16:30', serviceIds: [c.corte.id] }, 'ana');
  assert.match(blocked.body.message, /Dentista/);
  const forced = await c.post('/api/appointments', { barberId: c.diego.id, clientName: 'X', date: DAY, start: '11:45', serviceIds: [c.corte.id], outsideHoursOk: true }, 'ana');
  assert.equal(forced.body.outsideHours, true);
  const free = await c.call(`/api/agenda/free?barberId=${c.diego.id}&date=${DAY}&duration=30`, { as: 'ana' });
  assert.equal(free.body.includes('16:00'), false);
  assert.equal(free.body.includes('15:30'), true);
});

test('remarcar arrastando, situação, cancelamento com motivo e falta', async t => {
  const c = await boot(); t.after(() => c.app.close());
  const a = (await c.post('/api/appointments', { barberId: c.rafa.id, clientId: c.joao.id, date: DAY, start: '09:00', serviceIds: [c.barba.id] }, 'ana')).body;
  const moved = await c.patch(`/api/appointments/${a.id}`, { revision: 0, barberId: c.diego.id, start: '14:00' }, 'ana');
  assert.equal(moved.status, 200);
  assert.equal(moved.body.barberId, c.diego.id);
  assert.equal(moved.body.end, '14:25');
  const stretched = await c.patch(`/api/appointments/${a.id}`, { revision: 1, durationMin: 45 }, 'ana');
  assert.equal(stretched.body.end, '14:45');
  const cancelNoReason = await c.post(`/api/appointments/${a.id}/status`, { revision: 2, status: 'cancelled' }, 'ana');
  assert.equal(cancelNoReason.status, 400);
  const b = (await c.post('/api/appointments', { barberId: c.rafa.id, clientId: c.joao.id, date: DAY, start: '16:00', serviceIds: [c.barba.id] }, 'ana')).body;
  const early = await c.post(`/api/appointments/${b.id}/status`, { revision: 0, status: 'no_show' }, 'ana');
  assert.equal(early.body.code, 'TOO_EARLY', 'agora são 15h');
  const past = (await c.post('/api/appointments', { barberId: c.rafa.id, clientId: c.joao.id, date: DAY, start: '13:00', serviceIds: [c.barba.id] }, 'ana')).body;
  const ns = await c.post(`/api/appointments/${past.id}/status`, { revision: 0, status: 'no_show' }, 'ana');
  assert.equal(ns.body.status, 'no_show');
  assert.equal((await c.call(`/api/appointments/${b.id}`, { as: 'ana' })).body.noShows, 1);
  const flow = ['arrived', 'in_service', 'done'];
  let rev = 0;
  for (const s of flow) { const r = await c.post(`/api/appointments/${b.id}/status`, { revision: rev++, status: s }, 'ana'); assert.equal(r.body.status, s); }
  assert.equal((await c.patch(`/api/appointments/${b.id}`, { revision: 3, start: '17:00' }, 'ana')).body.code, 'NOT_EDITABLE');
  assert.equal((await c.call(`/api/clients/${c.joao.id}/appointments`, { as: 'ana' })).body.length, 3);
});

test('fila de espera e permissões do barbeiro', async t => {
  const c = await boot(); t.after(() => c.app.close());
  const w = await c.post('/api/waitlist', { clientName: 'Marcos', phone: '31 99999-1111', barberId: c.rafa.id, serviceIds: [c.corte.id], date: DAY, preference: 'depois das 17h' }, 'ana');
  assert.equal(w.status, 201);
  assert.equal(w.body.phone, '(31) 99999-1111');
  assert.equal((await c.call(`/api/agenda?date=${DAY}`, { as: 'ana' })).body.waiting, 1);
  const booked = await c.post('/api/appointments', { barberId: c.rafa.id, clientName: 'Marcos', date: DAY, start: '17:00', serviceIds: [c.corte.id], waitlistId: w.body.id }, 'ana');
  assert.equal(booked.status, 201);
  assert.equal((await c.call('/api/waitlist', { as: 'ana' })).body.length, 0);
  await c.post('/api/operators', { username: 'rafael', password: PASS, displayName: 'Rafael', role: 'barber' });
  await c.call('/api/auth/login', { method: 'POST', body: { username: 'rafael', password: PASS }, as: 'rafa' });
  assert.equal((await c.call(`/api/agenda?date=${DAY}`, { as: 'rafa' })).status, 200);
  assert.equal((await c.post('/api/appointments', { barberId: c.rafa.id, clientName: 'Y', date: DAY, start: '18:00', serviceIds: [c.corte.id] }, 'rafa')).status, 403);
});
