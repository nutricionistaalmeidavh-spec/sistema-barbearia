/** Configurações da barbearia, com revisão otimista e auditoria. */
import { bad, conflict, requireInt, requireString } from './http-errors.mjs';
import { audit } from './audit.mjs';

const view = r => ({
  displayName: r.display_name, phone: r.phone ?? '', timezone: r.timezone, slotMinutes: r.slot_minutes,
  bufferMinutes: r.buffer_minutes, maxDiscountPct: r.max_discount_pct, backupKeepDaily: r.backup_keep_daily,
  defaultCommissionBp: r.default_commission_bp,
  noShowWarn: r.no_show_warn,
  blockNegativeStock: r.block_negative_stock === 1,
  approvalMode: r.approval_mode,
  lanAccess: r.lan_access === 1,
  revision: r.revision, updatedAt: r.updated_at,
});
export function readSettings(db) { return view(db.prepare("SELECT * FROM shop_settings WHERE id='local'").get()); }

export function updateSettings(db, actor, body) {
  const cur = db.prepare("SELECT * FROM shop_settings WHERE id='local'").get();
  if (!Number.isSafeInteger(body?.revision)) bad('Revisão obrigatória');
  if (body.revision !== cur.revision) conflict('As configurações foram alteradas em outra tela. Recarregue.', 'REVISION_CONFLICT');
  const next = {
    display_name: requireString(body.displayName ?? cur.display_name, 'Nome da barbearia', 80),
    phone: body.phone === undefined ? cur.phone : (String(body.phone).trim().slice(0, 30) || null),
    slot_minutes: body.slotMinutes ?? cur.slot_minutes,
    buffer_minutes: requireInt(body.bufferMinutes ?? cur.buffer_minutes, 'Intervalo entre atendimentos', 0, 60),
    max_discount_pct: requireInt(body.maxDiscountPct ?? cur.max_discount_pct, 'Desconto máximo sem PIN', 0, 100),
    backup_keep_daily: requireInt(body.backupKeepDaily ?? cur.backup_keep_daily, 'Backups diários mantidos', 3, 365),
    default_commission_bp: requireInt(body.defaultCommissionBp ?? cur.default_commission_bp, 'Comissão padrão (pontos-base)', 0, 10000),
    no_show_warn: requireInt(body.noShowWarn ?? cur.no_show_warn, 'Faltas para avisar', 0, 20),
    block_negative_stock: body.blockNegativeStock === undefined ? cur.block_negative_stock : (body.blockNegativeStock === true ? 1 : body.blockNegativeStock === false ? 0 : bad('Bloquear estoque negativo deve ser sim ou não')),
    lan_access: body.lanAccess === undefined ? cur.lan_access : (body.lanAccess === true ? 1 : body.lanAccess === false ? 0 : bad('Acesso pelo celular deve ser sim ou não')),
    approval_mode: body.approvalMode === undefined ? cur.approval_mode : (['reason', 'pin'].includes(body.approvalMode) ? body.approvalMode : bad('Modo de liberação inválido')),
  };
  if (![5, 10, 15, 20, 30].includes(next.slot_minutes)) bad('Intervalo da agenda deve ser 5, 10, 15, 20 ou 30 minutos');
  db.prepare(`UPDATE shop_settings SET display_name=?,phone=?,slot_minutes=?,buffer_minutes=?,max_discount_pct=?,backup_keep_daily=?,default_commission_bp=?,no_show_warn=?,block_negative_stock=?,approval_mode=?,lan_access=?,
    revision=revision+1,updated_at=? WHERE id='local'`)
    .run(next.display_name, next.phone, next.slot_minutes, next.buffer_minutes, next.max_discount_pct, next.backup_keep_daily, next.default_commission_bp, next.no_show_warn, next.block_negative_stock, next.approval_mode, next.lan_access, new Date().toISOString());
  const changed = Object.fromEntries(Object.entries(next).filter(([k, v]) => cur[k] !== v));
  audit(db, 'settings', 'SETTINGS_UPDATED', changed, actor.id);
  return readSettings(db);
}
