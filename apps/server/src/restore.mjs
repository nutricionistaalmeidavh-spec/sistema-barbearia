/**
 * Restauração offline e explícita (com o app fechado).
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

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, a, b] = process.argv.slice(2);
  try {
    if (mode === '--inspect' && a && !b) console.log(JSON.stringify(inspectBackup(a), null, 2));
    else if (mode === '--offline' && a && b) { const r = restoreBackup(a, b); console.log('Restaurado:', r.restored, '| Banco anterior guardado em:', r.previous ?? 'nenhum'); }
    else { console.error('Uso: --inspect <backup.db> OU --offline <backup.db> <barbearia.db>'); process.exitCode = 2; }
  } catch (e) { console.error('Falha:', e.message); process.exitCode = 1; }
}
