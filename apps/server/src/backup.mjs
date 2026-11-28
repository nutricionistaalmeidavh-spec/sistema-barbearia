/**
 * Backups locais: diário automático, manual e rotação (N diários + 12 mensais).
 * O destino extra (pen drive, pasta do Drive) é só uma segunda cópia do mesmo arquivo.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { vacuumInto } from './db.mjs';
import { BACKUP_FILE } from './restore.mjs';

const NAME = /^barbearia-(daily|manual)-(\d{4})-(\d{2})-(\d{2})-(\d{6})\.db$/;
const pad = n => String(n).padStart(2, '0');
const fileStamp = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

/** Data do backup pelo nome do arquivo (hora local de quando foi feito); a data do arquivo muda ao copiar. */
function whenOf(f) {
  const m = f.match(/(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})\.db$/);
  if (m) return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).toISOString();
  const ms = f.match(/^antes-da-v\d+-de-v\d+-(\d{13})\.db$/);
  return ms ? new Date(Number(ms[1])).toISOString() : null;
}

export function backupDir(db) { return path.join(path.dirname(db.location()), 'backups'); }

export function createBackup(db, kind = 'manual', now = new Date(), extraDir = null) {
  if (!['daily', 'manual'].includes(kind)) throw new Error('Tipo de backup inválido');
  const fileName = `barbearia-${kind}-${fileStamp(now)}.db`;
  const result = vacuumInto(db, path.join(backupDir(db), fileName));
  db.prepare('INSERT INTO backup_log(id,kind,file_name,bytes,created_at) VALUES(?,?,?,?,?)')
    .run(randomUUID(), kind, fileName, result.bytes, now.toISOString());
  let copiedTo = null;
  if (extraDir) {
    fs.mkdirSync(extraDir, { recursive: true });
    copiedTo = path.join(extraDir, fileName);
    fs.copyFileSync(result.path, copiedTo, fs.constants.COPYFILE_EXCL);
  }
  return { fileName, bytes: result.bytes, createdAt: now.toISOString(), copiedTo };
}

export function listBackups(db) {
  const dir = backupDir(db);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => BACKUP_FILE.test(f)).map(f => {
    const st = fs.statSync(path.join(dir, f));
    return { fileName: f, bytes: st.size, createdAt: whenOf(f) ?? st.mtime.toISOString(), kind: NAME.exec(f)?.[1] ?? (f.startsWith('antes-da-restauracao') ? 'pre-restore' : 'pre-migration') };
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.fileName.localeCompare(a.fileName));
}

export function lastBackupAt(db) {
  return db.prepare('SELECT MAX(created_at) AS at FROM backup_log').get().at ?? null;
}

/** Faz o backup diário se o último backup diário tem mais de 20 horas. */
export function ensureDailyBackup(db, now = new Date()) {
  const last = db.prepare("SELECT MAX(created_at) AS at FROM backup_log WHERE kind='daily'").get().at;
  if (last && now - new Date(last) < 20 * 3600 * 1000) return null;
  const made = createBackup(db, 'daily', now);
  rotateBackups(db);
  return made;
}

/** Mantém os N diários mais recentes e o primeiro diário de cada um dos últimos 12 meses. Manuais não são apagados. */
export function rotateBackups(db) {
  const keep = db.prepare("SELECT backup_keep_daily AS n FROM shop_settings WHERE id='local'").get()?.n ?? 30;
  const daily = listBackups(db).filter(b => b.kind === 'daily').map(b => b.fileName).sort();
  const recent = new Set(daily.slice(-keep));
  const monthly = new Map();
  for (const f of daily) { const m = NAME.exec(f); const key = m[2] + m[3]; if (!monthly.has(key)) monthly.set(key, f); }
  const months = new Set([...monthly.values()].slice(-12));
  const removed = [];
  for (const f of daily) {
    if (recent.has(f) || months.has(f)) continue;
    fs.rmSync(path.join(backupDir(db), f), { force: true });
    removed.push(f);
  }
  return removed;
}
