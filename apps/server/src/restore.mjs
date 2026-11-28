/**
 * Restauração de backup. Pela tela: o administrador pede, o pedido fica marcado num arquivo
 * e a troca acontece na próxima abertura, antes de o banco ser aberto (nada fica pela metade).
 * Também roda offline pela linha de comando.
 * Origem: PDV-Nexus-2.0 apps/server/src/restore.mjs (MIT), adaptado.
 * Uso: node apps/server/src/restore.mjs --inspect <backup.db>
 *      node apps/server/src/restore.mjs --offline <backup.db> <barbearia.db>
 */
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrationFiles } from './db.mjs';

export function inspectBackup(source) {
  if (!source || !fs.existsSync(source)) throw new Error('Arquivo de backup não encontrado');
  const db = new DatabaseSync(source, { readOnly: true });
  try {
    if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('Backup corrompido');
    if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Referências inválidas');
    const versions = db.prepare('SELECT version FROM schema_migrations').all().map(x => x.version);
    const latest = Math.max(...migrationFiles().map(m => m.version));
    if (!versions.includes(1) || versions.some(v => v > latest)) throw new Error('Backup de versão incompatível com este aplicativo');
    const operators = db.prepare('SELECT COUNT(*) AS n FROM operator_account').get().n;
    return { compatible: true, schemaVersion: Math.max(...versions), operators, fileBytes: fs.statSync(source).size };
  } finally { db.close(); }
}

export function restoreBackup(source, destination) {
  if (!source || !destination) throw new Error('Origem e destino são obrigatórios');
  if (path.resolve(source) === path.resolve(destination)) throw new Error('Origem e destino precisam ser diferentes');
  if (fs.existsSync(destination + '-wal') || fs.existsSync(destination + '-shm')) throw new Error('Feche o Nexus Barber antes de restaurar');
  inspectBackup(source);
  fs.mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
  const temporary = destination + '.restore-' + process.pid + '.tmp';
  const previous = destination + '.antes-da-restauracao-' + Date.now() + '.db';
  fs.copyFileSync(source, temporary, fs.constants.COPYFILE_EXCL);
  let moved = false;
  try {
    if (fs.existsSync(destination)) { fs.renameSync(destination, previous); moved = true; }
    fs.renameSync(temporary, destination);
    return { restored: destination, previous: moved ? previous : null };
  } catch (e) {
    if (moved && !fs.existsSync(destination)) fs.renameSync(previous, destination);
    throw e;
  } finally { fs.rmSync(temporary, { force: true }); }
}

/** Nomes aceitos na pasta de backups (sem caminho: nada de ../). */
export const BACKUP_FILE = /^(barbearia-(daily|manual)-\d{4}-\d{2}-\d{2}-\d{6}|antes-da-v\d+-de-v\d+-\d+|antes-da-restauracao-\d{4}-\d{2}-\d{2}-\d{6})\.db$/;
export const markerPath = dataPath => dataPath + '.restaurar.json';
const backupsOf = dataPath => path.join(path.dirname(dataPath), 'backups');
const pad = n => String(n).padStart(2, '0');
const stamp = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

/** Confere o backup e deixa o pedido marcado. A troca só acontece quando o sistema reabrir. */
export function requestRestore(dataPath, fileName, actor, now = new Date()) {
  if (typeof fileName !== 'string' || !BACKUP_FILE.test(fileName)) throw Object.assign(new Error('Backup inválido'), { status: 400, code: 'BAD_BACKUP' });
  const source = path.join(backupsOf(dataPath), fileName);
  let info;
  try { info = inspectBackup(source); } catch (e) { throw Object.assign(new Error(e.message), { status: 409, code: 'BACKUP_UNUSABLE' }); }
  const request = { fileName, requestedAt: now.toISOString(), requestedBy: actor.id, requestedByName: actor.displayName };
  fs.writeFileSync(markerPath(dataPath), JSON.stringify(request), { mode: 0o600 });
  return { ...request, ...info };
}

export function pendingRestore(dataPath) {
  try { return JSON.parse(fs.readFileSync(markerPath(dataPath), 'utf8')); } catch { return null; }
}
export function cancelRestore(dataPath) {
  const had = fs.existsSync(markerPath(dataPath));
  fs.rmSync(markerPath(dataPath), { force: true });
  return had;
}

/**
 * Roda na abertura, antes do banco abrir. O pedido é apagado primeiro, para um backup ruim
 * nunca prender o sistema num ciclo. O banco atual vai para a pasta de backups e dá para voltar.
 */
export function applyPendingRestore(dataPath, now = new Date()) {
  const request = pendingRestore(dataPath);
  if (!fs.existsSync(markerPath(dataPath))) return null;
  fs.rmSync(markerPath(dataPath), { force: true });
  if (!request || !BACKUP_FILE.test(String(request.fileName))) return { ok: false, error: 'Pedido de restauração ilegível' };
  try {
    // Desligamento brusco pode deixar o -wal: abrir e fechar grava o que faltou no arquivo principal.
    if (fs.existsSync(dataPath) && (fs.existsSync(dataPath + '-wal') || fs.existsSync(dataPath + '-shm'))) {
      const open = new DatabaseSync(dataPath); open.exec('PRAGMA wal_checkpoint(TRUNCATE)'); open.close();
    }
    const r = restoreBackup(path.join(backupsOf(dataPath), request.fileName), dataPath);
    let keptAs = null;
    if (r.previous) { keptAs = `antes-da-restauracao-${stamp(now)}.db`; fs.renameSync(r.previous, path.join(backupsOf(dataPath), keptAs)); }
    return { ok: true, ...request, keptAs, at: now.toISOString() };
  } catch (e) { return { ok: false, ...request, error: e.message, at: now.toISOString() }; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, a, b] = process.argv.slice(2);
  try {
    if (mode === '--inspect' && a && !b) console.log(JSON.stringify(inspectBackup(a), null, 2));
    else if (mode === '--offline' && a && b) { const r = restoreBackup(a, b); console.log('Restaurado:', r.restored, '| Banco anterior guardado em:', r.previous ?? 'nenhum'); }
    else { console.error('Uso: --inspect <backup.db> OU --offline <backup.db> <barbearia.db>'); process.exitCode = 2; }
  } catch (e) { console.error('Falha:', e.message); process.exitCode = 1; }
}
