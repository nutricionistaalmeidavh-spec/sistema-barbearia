import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { createApp } from '../src/server.mjs';
import { signLicense } from '../src/vendor/artisys-licensing.mjs';

const PASS = 'senha-forte-123';
let seq = 0;
const cid = () => `p5-${++seq}`;

async function boot(dataPath, opts = {}) {
  const app = createApp({ dataPath, autoBackup: false, ...opts });
  const origin = await app.listen({ port: 0 });
  let cookie = '';
  const call = async (route, { method = 'GET', body } = {}) => {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (cookie) headers.cookie = cookie;
    const res = await fetch(origin + route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, body: await res.json() };
  };
  const post = (route, body) => call(route, { method: 'POST', body: { commandId: cid(), ...body } });
  return { app, call, post };
}
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nb-p5-')), 'barbearia.db');

test('restaurar backup pela tela: confere a senha, troca na reabertura e guarda o banco anterior', async () => {
  const dataPath = tmp();
  let s = await boot(dataPath);
  await s.call('/api/auth/setup', { method: 'POST', body: { username: 'dono', password: PASS, displayName: 'Dono' } });
  await s.post('/api/services', { name: 'Corte', priceCents: 4500, durationMin: 30 });
  const made = (await s.call('/api/backups', { method: 'POST' })).body;
  await s.post('/api/services', { name: 'Depois do backup', priceCents: 1000, durationMin: 10 });

  assert.equal((await s.call('/api/backups/restore', { method: 'POST', body: { fileName: made.fileName, password: 'errada' } })).status, 403);
  assert.equal((await s.call('/api/backups/restore', { method: 'POST', body: { fileName: '../barbearia.db', password: PASS } })).status, 400);
  // Pedir e cancelar não mexe em nada.
  assert.equal((await s.call('/api/backups/restore', { method: 'POST', body: { fileName: made.fileName, password: PASS } })).status, 202);
  assert.equal((await s.call('/api/backups/restore', { method: 'DELETE' })).status, 200);
  const r = await s.call('/api/backups/restore', { method: 'POST', body: { fileName: made.fileName, password: PASS } });
  assert.equal(r.status, 202);
  assert.equal(r.body.restartRequired, true);
  assert.equal((await s.call('/api/backups')).body.pendingRestore.fileName, made.fileName);
  // Até reabrir, o banco atual segue valendo.
  assert.equal((await s.call('/api/services')).body.length, 2);
  await s.app.close();

  s = await boot(dataPath);
  await s.call('/api/auth/login', { method: 'POST', body: { username: 'dono', password: PASS } });
  assert.deepEqual((await s.call('/api/services')).body.map(x => x.name), ['Corte']);
  const b = (await s.call('/api/backups')).body;
  assert.equal(b.pendingRestore, null);
  assert.equal(b.lastRestore.ok, true);
  const kept = b.items.find(i => i.kind === 'pre-restore');
  assert.ok(kept, 'o banco anterior aparece na lista para poder voltar');
  const audit = (await s.call('/api/audit')).body.items.map(i => i.action);
  assert.ok(audit.includes('BACKUP_RESTORED'));

  // Desfazer: restaurar o banco anterior traz de volta o serviço lançado depois do backup.
  await s.call('/api/backups/restore', { method: 'POST', body: { fileName: kept.fileName, password: PASS } });
  await s.app.close();
  s = await boot(dataPath);
  await s.call('/api/auth/login', { method: 'POST', body: { username: 'dono', password: PASS } });
  assert.equal((await s.call('/api/services')).body.length, 2);
  await s.app.close();
});

test('pedido de restauração com backup ruim não prende o sistema', async () => {
  const dataPath = tmp();
  let s = await boot(dataPath);
  await s.call('/api/auth/setup', { method: 'POST', body: { username: 'dono', password: PASS, displayName: 'Dono' } });
  const made = (await s.call('/api/backups', { method: 'POST' })).body;
  await s.call('/api/backups/restore', { method: 'POST', body: { fileName: made.fileName, password: PASS } });
  await s.app.close();
  fs.writeFileSync(path.join(path.dirname(dataPath), 'backups', made.fileName), 'isto não é um banco');
  s = await boot(dataPath);
  await s.call('/api/auth/login', { method: 'POST', body: { username: 'dono', password: PASS } });
  const b = (await s.call('/api/backups')).body;
  assert.equal(b.lastRestore.ok, false);
  assert.equal(b.pendingRestore, null);
  assert.equal((await s.post('/api/services', { name: 'Segue funcionando', priceCents: 100, durationMin: 5 })).status, 201);
  await s.app.close();
});

test('edição comercial: teste de 14 dias, depois só consulta até ativar a chave desta instalação', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const edition = { edition: 'commercial', publicKey: publicKey.export({ type: 'spki', format: 'pem' }), vendor: 'ArtiSys' };
  const dataPath = tmp();
  let clock = new Date(2026, 11, 1, 10, 0);
  const s = await boot(dataPath, { edition, now: () => clock });
  await s.call('/api/auth/setup', { method: 'POST', body: { username: 'dono', password: PASS, displayName: 'Dono' } });
  let lic = (await s.call('/api/license')).body;
  assert.equal(lic.mode, 'trial');
  assert.equal(lic.daysLeft, 14);
  assert.match(lic.installationCode, /^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
  assert.equal((await s.post('/api/services', { name: 'Corte', priceCents: 4500, durationMin: 30 })).status, 201);

  clock = new Date(2026, 11, 16, 10, 0);
  lic = (await s.call('/api/license')).body;
  assert.equal(lic.mode, 'trial-over');
  const blocked = await s.post('/api/services', { name: 'Barba', priceCents: 3500, durationMin: 25 });
  assert.equal(blocked.status, 402);
  assert.equal(blocked.body.code, 'LICENSE_REQUIRED');
  assert.equal((await s.call('/api/services')).status, 200, 'consultar continua liberado');
  assert.equal((await s.call('/api/backups', { method: 'POST' })).status, 201, 'backup continua liberado');

  const issue = (deviceIds, expiresAt = null) => signLicense({ licenseId: randomUUID(), product: 'nexus-barber', customerId: 'Barbearia Exemplo', issuedAt: clock.toISOString(), expiresAt, deviceIds }, privateKey);
  const other = await s.call('/api/license', { method: 'POST', body: { token: issue(['AAAA-BBBB-CCCC']) } });
  assert.equal(other.status, 400);
  assert.equal(other.body.details.reason, 'device-mismatch');
  const forged = generateKeyPairSync('ed25519').privateKey;
  const fake = signLicense({ licenseId: 'x', product: 'nexus-barber', customerId: 'Pirata', issuedAt: clock.toISOString(), deviceIds: [lic.installationCode] }, forged);
  assert.equal((await s.call('/api/license', { method: 'POST', body: { token: fake } })).body.details.reason, 'signature');

  const ok = await s.call('/api/license', { method: 'POST', body: { token: issue([lic.installationCode], '2027-12-31T23:59:59.000Z') } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.mode, 'licensed');
  assert.equal(ok.body.customer, 'Barbearia Exemplo');
  assert.equal((await s.post('/api/services', { name: 'Barba', priceCents: 3500, durationMin: 25 })).status, 201);

  clock = new Date(2028, 0, 2, 10, 0);
  assert.equal((await s.call('/api/license')).body.mode, 'expired');
  assert.equal((await s.post('/api/services', { name: 'Sobrancelha', priceCents: 1500, durationMin: 10 })).status, 402);
  await s.app.close();

  // A licença fica fora do banco: continua valendo depois de reabrir.
  clock = new Date(2027, 5, 1, 10, 0);
  const again = await boot(dataPath, { edition, now: () => clock });
  assert.equal((await again.call('/api/license')).body.mode, 'licensed');
  await again.app.close();
});

test('edição livre não tem trava nem pede licença', async () => {
  const s = await boot(tmp(), { edition: { edition: 'free' } });
  const lic = (await s.call('/api/license')).body;
  assert.equal(lic.mode, 'free');
  assert.equal(lic.licensed, true);
  await s.app.close();
});
