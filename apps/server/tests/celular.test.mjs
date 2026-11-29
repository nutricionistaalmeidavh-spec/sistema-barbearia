import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server.mjs';
import { isLocalAddress } from '../src/lan.mjs';

// Celular dos barbeiros pelo Wi-Fi: só rede local, só barbeiro, só consulta.
const PASS = 'senha-forte-123';
let seq = 0;
const cid = () => `cel-${++seq}`;
const DAY = '2026-12-01';

function client(origin) {
  const jar = {};
  return async (route, { method = 'GET', body, as = 'main' } = {}) => {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (jar[as]) headers.cookie = jar[as];
    const res = await fetch(origin + route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) jar[as] = set.split(';')[0];
    return { status: res.status, body: (res.headers.get('content-type') ?? '').includes('json') ? await res.json() : null };
  };
}

async function boot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-cel-'));
  const app = createApp({ dataPath: path.join(dir, 'barbearia.db'), autoBackup: false, now: () => new Date(2026, 11, 1, 9, 0) });
  const pc = client(await app.listen({ port: 0 }));
  const send = (method, route, body) => pc(route, { method, body: { commandId: cid(), ...body } });
  await pc('/api/auth/setup', { method: 'POST', body: { username: 'dono', password: PASS, displayName: 'Dono' } });
  const corte = (await send('POST', '/api/services', { name: 'Corte', priceCents: 5000, durationMin: 30 })).body;
  const week = [0, 1, 2, 3, 4, 5, 6].map(weekday => ({ weekday, start: 540, end: 1140 }));
  const bruno = (await send('POST', '/api/barbers', { name: 'Bruno Costa', color: '#7048e8', schedule: week })).body;
  const rafa = (await send('POST', '/api/barbers', { name: 'Rafael Lima', color: '#e8590c', schedule: week })).body;
  await send('POST', '/api/operators', { username: 'bruno', password: PASS, displayName: 'Bruno Costa', role: 'barber' });
  await send('POST', '/api/operators', { username: 'recepcao', password: PASS, displayName: 'Ana', role: 'reception' });
  await send('POST', '/api/appointments', { barberId: bruno.id, clientName: 'Gabriel', date: DAY, start: '10:00', serviceIds: [corte.id] });
  await send('POST', '/api/appointments', { barberId: rafa.id, clientName: 'Outro cliente', date: DAY, start: '10:00', serviceIds: [corte.id] });
  return { app, pc, send };
}

test('endereços aceitos no celular: só rede local', () => {
  for (const a of ['192.168.0.15', '10.0.0.2', '172.20.1.1', '::ffff:192.168.1.9', '127.0.0.1', '::1', 'fe80::1', 'fd12::3']) assert.equal(isLocalAddress(a), true, a);
  for (const a of ['8.8.8.8', '172.32.0.1', '200.150.10.1', '2804:14c::1', '']) assert.equal(isLocalAddress(a), false, a);
});

test('celular: desligado por padrão; ligado, só o barbeiro entra e só consulta a própria agenda', async t => {
  const c = await boot(); t.after(() => c.app.close());
  assert.deepEqual((await c.pc('/api/lan')).body, { enabled: false, running: false, port: null, error: null, urls: [] });

  const s = (await c.pc('/api/settings')).body;
  await c.app.configureLan({ port: 0, host: '127.0.0.1' });
  assert.equal((await c.send('PUT', '/api/settings', { revision: s.revision, lanAccess: true })).body.lanAccess, true);
  const st = (await c.pc('/api/lan')).body;
  assert.equal(st.running, true);
  const phone = client(`http://127.0.0.1:${st.port}`);

  assert.equal((await phone('/api/auth/status')).body.lan, true);
  const rec = await phone('/api/auth/login', { method: 'POST', body: { username: 'recepcao', password: PASS }, as: 'ana' });
  assert.equal(rec.body.code, 'LAN_BARBER_ONLY');
  assert.equal((await phone('/api/auth/status', { as: 'ana' })).body.user, null, 'sessão da recepção não fica aberta');

  assert.equal((await phone('/api/auth/login', { method: 'POST', body: { username: 'bruno', password: PASS } })).status, 200);
  const day = (await phone(`/api/agenda?date=${DAY}`)).body;
  assert.deepEqual(day.appointments.map(a => a.clientName), ['Gabriel'], 'não vê os clientes dos outros barbeiros');
  assert.equal(day.barbers.length, 1);
  assert.equal((await phone('/api/me/commissions')).status, 200);

  // Nada de escrever nem de ver outras telas pelo celular.
  assert.equal((await phone('/api/comandas')).body.code, 'LAN_READ_ONLY');
  assert.equal((await phone('/api/clients')).body.code, 'LAN_READ_ONLY');
  assert.equal((await phone('/api/appointments', { method: 'POST', body: { commandId: cid() } })).body.code, 'LAN_READ_ONLY');

  // Desligar fecha a porta do celular.
  const s2 = (await c.pc('/api/settings')).body;
  await c.send('PUT', '/api/settings', { revision: s2.revision, lanAccess: false });
  assert.equal((await c.pc('/api/lan')).body.running, false);
  await assert.rejects(fetch(`http://127.0.0.1:${st.port}/api/health`));
});
