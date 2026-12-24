// Edição vendida: e-mail e código na Central de Licenças. A Central aqui é simulada.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server.mjs';
import { createLicensing, readEdition } from '../src/license.mjs';

const PASS = 'senha-forte-123';
const EMAIL = 'cliente@example.com', edition = { edition: 'commercial', licensing: 'central', vendor: 'ArtiSys', support: null, updates: true };
const vault = { available: () => true, encrypt: s => Buffer.from(s).map(b => b ^ 90), decrypt: b => Buffer.from(b).map(x => x ^ 90).toString() };
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nb-central-')), 'barbearia.db');
const central = (state = {}) => async (url, init) => {
  state.calls = (state.calls ?? 0) + 1;
  if (state.offline) throw new Error('sem rede');
  if (state.status) return Response.json({ error: 'x' }, { status: state.status });
  if (!url.includes('/verify')) return Response.json({ product: 'BARBEARIA', active: state.active !== false, expiresAt: state.expiresAt ?? null });
  const body = JSON.parse(init.body);
  assert.equal(body.product, 'BARBEARIA'); assert.match(body.installationId, /^barbearia-/);
  return Response.json({ licenseId: 'license-1', accountEmail: body.email, product: 'BARBEARIA', expiresAt: state.expiresAt ?? null, activatedAt: '2026-12-24T12:00:00Z' });
};

test('pela API: sem ativar fica só para consulta; com o código, lança normalmente', async () => {
  const dataPath = tmp(), state = {}, app = createApp({ dataPath, autoBackup: false, edition, vault, fetchImpl: central(state) });
  const origin = await app.listen({ port: 0 });
  let cookie = '', n = 0;
  const call = async (route, method = 'GET', body) => {
    const r = await fetch(origin + route, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), cookie }, body: body && JSON.stringify(body) });
    cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return { status: r.status, body: await r.json() };
  };
  const service = () => call('/api/services', 'POST', { commandId: `c-${++n}`, name: `Corte ${n}`, priceCents: 4500, durationMin: 30 });
  assert.equal((await call('/api/auth/setup', 'POST', { username: 'dono', password: PASS, displayName: 'Dono' })).status, 201);
  const before = (await call('/api/license')).body;
  assert.equal(before.mode, 'inactive'); assert.equal(before.licensed, false); assert.equal(before.activation, 'central');
  assert.equal((await service()).status, 402);
  assert.equal((await call('/api/license', 'POST', { email: 'x', code: '123456' })).body.message, 'Confira o e-mail.');
  assert.equal((await call('/api/license', 'POST', { email: EMAIL, code: '12' })).status, 400);
  assert.equal(state.calls ?? 0, 0, 'dado inválido não chega na Central');
  const ok = await call('/api/license', 'POST', { email: ` ${EMAIL.toUpperCase()} `, code: '123 456' });
  assert.equal(ok.status, 200); assert.equal(ok.body.mode, 'licensed'); assert.equal(ok.body.customer, EMAIL);
  assert.equal((await service()).status, 201);
  await app.close();
});

test('licença confirmada vale sem internet; cancelada ou vencida deixa de valer', async () => {
  const dataPath = tmp(), state = {};
  let clock = new Date('2026-12-24T12:00:00Z');
  const open = () => createLicensing({ dataPath, edition, vault, now: () => clock, fetchImpl: central(state) });
  await open().activate({ email: EMAIL, code: '123456' });
  const file = fs.readFileSync(path.join(path.dirname(dataPath), 'licenca.bin'), 'utf8');
  assert.ok(!file.includes(EMAIL), 'recibo cifrado');
  for (const failure of [{ offline: true }, { offline: false, status: 503 }]) {
    Object.assign(state, failure); const l = open(); await l.refresh(); assert.equal(l.status().licensed, true);
  }
  Object.assign(state, { status: null, expiresAt: '2027-12-24T23:59:59.999Z' });
  let l = open(); await l.refresh(); assert.equal(l.status().expiresAt, '2027-12-24T23:59:59.999Z');
  clock = new Date('2028-01-01T00:00:00Z'); assert.equal(l.status().mode, 'expired');
  clock = new Date('2027-01-01T00:00:00Z'); state.active = false;
  l = open(); await l.refresh(); assert.match(l.status().message, /não está mais ativa/);
  assert.equal(open().status().licensed, false, 'continua bloqueada ao reabrir');
});

test('cofre indisponível, código recusado e recibo copiado de outro computador não ativam', async () => {
  const dataPath = tmp(), state = {};
  await assert.rejects(createLicensing({ dataPath, edition, vault: { available: () => false }, fetchImpl: central(state) }).activate({ email: EMAIL, code: '123456' }), /armazenamento seguro/);
  assert.equal(state.calls ?? 0, 0);
  await assert.rejects(createLicensing({ dataPath, edition, vault, fetchImpl: central({ status: 400 }) }).activate({ email: EMAIL, code: '123456' }), /inválido ou vencido/);
  await createLicensing({ dataPath, edition, vault, fetchImpl: central() }).activate({ email: EMAIL, code: '123456' });
  const other = tmp();
  createLicensing({ dataPath: other, edition, vault });
  fs.copyFileSync(path.join(path.dirname(dataPath), 'licenca.bin'), path.join(path.dirname(other), 'licenca.bin'));
  assert.equal(createLicensing({ dataPath: other, edition, vault }).status().licensed, false);
});

test('manifesto do instalador vendido não precisa de chave', () => {
  const file = path.join(path.dirname(tmp()), 'edition.json');
  fs.writeFileSync(file, JSON.stringify({ edition: 'commercial', licensing: 'central', vendor: 'ArtiSys', updates: true }));
  assert.equal(readEdition(file).licensing, 'central');
});
