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
  printerName: r.printer_name ?? '', paperMm: r.paper_mm, printOnClose: r.print_on_close === 1, receiptHeader: r.receipt_header, receiptFooter: r.receipt_footer,
  creditEnabled: r.credit_enabled === 1, creditLimitCents: r.credit_limit_cents, creditDays: r.credit_days,
  birthdayMessage: r.birthday_message,
  revision: r.revision, updatedAt: r.updated_at,
});
const yesNo = (v, cur, label) => v === undefined ? cur : v === true ? 1 : v === false ? 0 : bad(`${label} deve ser sim ou não`);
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
    printer_name: body.printerName === undefined ? cur.printer_name : (String(body.printerName ?? '').trim().slice(0, 120) || null),
    paper_mm: body.paperMm === undefined ? cur.paper_mm : ([58, 80].includes(body.paperMm) ? body.paperMm : bad('Papel da impressora deve ser 58 ou 80 mm')),
    print_on_close: yesNo(body.printOnClose, cur.print_on_close, 'Imprimir ao fechar a comanda'),
    receipt_header: body.receiptHeader === undefined ? cur.receipt_header : String(body.receiptHeader ?? '').trim().slice(0, 120),
    receipt_footer: body.receiptFooter === undefined ? cur.receipt_footer : String(body.receiptFooter ?? '').trim().slice(0, 120),
    credit_enabled: yesNo(body.creditEnabled, cur.credit_enabled, 'Fiado'),
    credit_limit_cents: requireInt(body.creditLimitCents ?? cur.credit_limit_cents, 'Limite de fiado por cliente', 0, 100_000_000),
    credit_days: requireInt(body.creditDays ?? cur.credit_days, 'Prazo do fiado (dias)', 1, 180),
    birthday_message: body.birthdayMessage === undefined ? cur.birthday_message : requireString(body.birthdayMessage, 'Mensagem de aniversário', 500),
    approval_mode: body.approvalMode === undefined ? cur.approval_mode : (['reason', 'pin'].includes(body.approvalMode) ? body.approvalMode : bad('Modo de liberação inválido')),
  };
  if (![5, 10, 15, 20, 30].includes(next.slot_minutes)) bad('Intervalo da agenda deve ser 5, 10, 15, 20 ou 30 minutos');
  db.prepare(`UPDATE shop_settings SET display_name=?,phone=?,slot_minutes=?,buffer_minutes=?,max_discount_pct=?,backup_keep_daily=?,default_commission_bp=?,no_show_warn=?,block_negative_stock=?,approval_mode=?,lan_access=?,
    printer_name=?,paper_mm=?,print_on_close=?,receipt_header=?,receipt_footer=?,credit_enabled=?,credit_limit_cents=?,credit_days=?,birthday_message=?,
    revision=revision+1,updated_at=? WHERE id='local'`)
    .run(next.display_name, next.phone, next.slot_minutes, next.buffer_minutes, next.max_discount_pct, next.backup_keep_daily, next.default_commission_bp, next.no_show_warn, next.block_negative_stock, next.approval_mode, next.lan_access,
      next.printer_name, next.paper_mm, next.print_on_close, next.receipt_header, next.receipt_footer, next.credit_enabled, next.credit_limit_cents, next.credit_days, next.birthday_message, new Date().toISOString());
  const changed = Object.fromEntries(Object.entries(next).filter(([k, v]) => cur[k] !== v));
  audit(db, 'settings', 'SETTINGS_UPDATED', changed, actor.id);
  return readSettings(db);
}
