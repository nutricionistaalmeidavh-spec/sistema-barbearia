import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server.mjs';
import { inspectBackup, restoreBackup } from '../src/restore.mjs';
import { rotateBackups, backupDir } from '../src/backup.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nb-'));
const PASS = 'senha-forte-123';

async function boot(opts = {}) {
  const dir = tmp();
  const app = createApp({ dataPath: path.join(dir, 'barbearia.db'), autoBackup: false, ...opts });
  const origin = await app.listen({ port: 0 });
  const jar = {};
  const call = async (route, { method = 'GET', body, as = 'main' } = {}) => {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (jar[as]) headers.cookie = jar[as];
    const res = await fetch(origin + route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) jar[as] = set.split(';')[0];
    return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() };
  };
  return { app, call, dir, origin };
}

test('primeiro acesso cria o administrador uma única vez', async t => {
  const { app, call } = await boot(); t.after(() => app.close());
  assert.equal((await call('/api/auth/status')).body.needsSetup, true);
  assert.equal((await call('/api/auth/setup', { method: 'POST', body: { username: 'dono', password: 'curta', displayName: 'Dono' } })).status, 400);
  const ok = await call('/api/auth/setup', { method: 'POST', body: { username: 'dono', password: PASS, displayName: 'Dono', shopName: 'Barbearia do Zé' } });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.user.role, 'admin');
  assert.equal((await call('/api/auth/setup', { method: 'POST', body: { username: 'outro', password: PASS }, as: 'x' })).status, 409);
  assert.equal((await call('/api/settings')).body.displayName, 'Barbearia do Zé');
});

test('login, bloqueio após 5 erros e logout', async t => {
  const { app, call } = await boot(); t.after(() => app.close());
  await call('/api/auth/setup', { method: 'POST', body: { username: 'dono', password: PASS } });
  await call('/api/auth/logout', { method: 'POST' });
  assert.equal((await call('/api/settings')).status, 401);
  for (let i = 0; i < 5; i++) assert.equal((await call('/api/auth/login', { method: 'POST', body: { username: 'dono', password: 'errada-errada' } })).status, 401);
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { username: 'dono', password: PASS } })).status, 429);
});

test('perfis são validados no host, não só na tela', async t => {
  const { app, call } = await boot(); t.after(() => app.close());
  await call('/api/auth/setup', { method: 'POST', body: { username: 'dono', password: PASS } });
  const created = await call('/api/operators', { method: 'POST', body: { commandId: 'op-1', username: 'recepcao', password: PASS, displayName: 'Ana', role: 'reception' } });
  assert.equal(created.status, 201);
  const again = await call('/api/operators', { method: 'POST', body: { commandId: 'op-1', username: 'recepcao', password: PASS, displayName: 'Ana', role: 'reception' } });
  assert.equal(again.status, 201, 'mesmo commandId devolve a mesma resposta');
  assert.equal(again.body.id, created.body.id);
  const reuse = await call('/api/operators', { method: 'POST', body: { commandId: 'op-1', username: 'outra', password: PASS, role: 'reception' } });
  assert.equal(reuse.body.code, 'IDEMPOTENCY_CONFLICT');

  await call('/api/auth/login', { method: 'POST', body: { username: 'recepcao', password: PASS }, as: 'ana' });
  assert.equal((await call('/api/settings', { as: 'ana' })).status, 200);
  assert.equal((await call('/api/operators', { as: 'ana' })).status, 403);
  assert.equal((await call('/api/audit', { as: 'ana' })).status, 403);
  assert.equal((await call('/api/backups', { method: 'POST', as: 'ana' })).status, 403);

  const off = await call(`/api/operators/${created.body.id}`, { method: 'PATCH', body: { commandId: 'op-2', enabled: false } });
  assert.equal(off.body.enabled, false);
  assert.equal((await call('/api/settings', { as: 'ana' })).status, 401, 'sessão de conta desativada cai na hora');
  const me = (await call('/api/auth/status')).body.user;
  assert.equal((await call(`/api/operators/${me.id}`, { method: 'PATCH', body: { commandId: 'op-3', enabled: false } })).status, 403);
});

test('configurações usam revisão e geram auditoria', async t => {
  const { app, call } = await boot(); t.after(() => app.close());
  await call('/api/auth/setup', { method: 'POST', body: { username: 'dono', password: PASS } });
  const s = (await call('/api/settings')).body;
  const up = await call('/api/settings', { method: 'PUT', body: { commandId: 'set-1', revision: s.revision, slotMinutes: 30, maxDiscountPct: 15 } });
  assert.equal(up.status, 200);
  assert.equal(up.body.slotMinutes, 30);
  const stale = await call('/api/settings', { method: 'PUT', body: { commandId: 'set-2', revision: s.revision, slotMinutes: 10 } });
  assert.equal(stale.body.code, 'REVISION_CONFLICT');
  assert.equal((await call('/api/settings', { method: 'PUT', body: { commandId: 'set-3', revision: up.body.revision, slotMinutes: 7 } })).status, 400);
  const log = (await call('/api/audit')).body.items.map(i => i.action);
  assert.ok(log.includes('SETTINGS_UPDATED') && log.includes('FIRST_ACCESS'));
});

test('bloqueia escrita vinda de outro site', async t => {
  const { app, origin } = await boot(); t.after(() => app.close());
  const res = await fetch(origin + '/api/auth/setup', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://site-malicioso.example' }, body: JSON.stringify({ username: 'x', password: PASS }) });
  assert.equal(res.status, 403);
});

test('backup manual, inspeção e restauração offline', async t => {
  const { app, call, dir } = await boot();
  await call('/api/auth/setup', { method: 'POST', body: { username: 'dono', password: PASS } });
  const made = await call('/api/backups', { method: 'POST' });
  assert.equal(made.status, 201);
  const list = (await call('/api/backups')).body;
  assert.equal(list.items[0].fileName, made.body.fileName);
  const file = path.join(dir, 'backups', made.body.fileName);
  assert.equal(inspectBackup(file).operators, 1);
  await app.close();
  const restored = restoreBackup(file, path.join(dir, 'barbearia.db'));
  assert.ok(restored.previous && fs.existsSync(restored.previous));
  assert.throws(() => inspectBackup(path.join(dir, 'nao-existe.db')));
});

test('backup diário roda uma vez por dia e a rotação guarda manuais', async t => {
  let clock = new Date('2026-01-01T10:00:00');
  const { app, call } = await boot({ now: () => clock });
  t.after(() => app.close());
  await call('/api/auth/setup', { method: 'POST', body: { username: 'dono', password: PASS } });
  const s = (await call('/api/settings')).body;
  await call('/api/settings', { method: 'PUT', body: { commandId: 'keep-3', revision: s.revision, backupKeepDaily: 3 } });
  const { ensureDailyBackup } = await import('../src/backup.mjs');
  for (let d = 0; d < 6; d++) { clock = new Date(2026, 0, 1 + d, 10); ensureDailyBackup(app.db, clock); assert.equal(ensureDailyBackup(app.db, clock), null); }
  clock = new Date(2026, 0, 7, 10);
  await call('/api/backups', { method: 'POST' });
  rotateBackups(app.db);
  const names = fs.readdirSync(backupDir(app.db));
  const daily = names.filter(n => n.includes('-daily-'));
  assert.equal(daily.length, 4, '3 mais recentes + o primeiro do mês: ' + daily.join());
  assert.ok(daily.includes('barbearia-daily-2026-01-01-100000.db'));
  assert.equal(names.filter(n => n.includes('-manual-')).length, 1);
});
