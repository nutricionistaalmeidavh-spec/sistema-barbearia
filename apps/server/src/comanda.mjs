/**
 * Comanda (RN-08 a RN-19): itens com preço congelado, desconto rateado, gorjeta, pagamento dividido,
 * comissão calculada no fechamento e estorno (nunca edição de comanda fechada).
 */
import { randomUUID } from 'node:crypto';
import { HttpError, bad, conflict, missing, requireString, checkRevision } from './http-errors.mjs';
import { audit } from './audit.mjs';
import { computeTotals, settlePayments, itemCommission, PAY_METHODS as METHODS } from '../../../packages/domain/src/comanda.mjs';
import { requireOpenSession, movement } from './cash.mjs';
import { saleMovements, refundMovements } from './stock.mjs';
import { reverseOnRefund } from './commissions.mjs';
import { dayBounds } from './clock.mjs';
import { chargeCredit, refundCredit, creditOfComanda } from './finance.mjs';

import { clockIso as iso } from './clock.mjs';
const shop = db => db.prepare("SELECT max_discount_pct, default_commission_bp, approval_mode FROM shop_settings WHERE id='local'").get();
const wrap = fn => { try { return fn(); } catch (e) { if (e instanceof RangeError) bad(e.message); throw e; } };

function view(db, r) {
  const items = db.prepare(`SELECT i.*, b.name AS barber_name FROM comanda_item i LEFT JOIN barber b ON b.id=i.barber_id WHERE comanda_id=? ORDER BY position`).all(r.id)
    .map(i => ({ kind: i.kind, refId: i.ref_id, name: i.name, barberId: i.barber_id, barberName: i.barber_name, qty: i.qty, unitCents: i.unit_cents,
      grossCents: i.gross_cents, discountCents: i.discount_cents, netCents: i.net_cents, commissionCents: i.commission_cents, commissionSource: i.commission_source }));
  const payments = db.prepare('SELECT method, amount_cents AS amountCents, received_cents AS receivedCents, change_cents AS changeCents FROM comanda_payment WHERE comanda_id=? ORDER BY position').all(r.id)
    .map(p => ({ ...p, label: METHODS[p.method] }));
  const name = id => id ? db.prepare('SELECT display_name FROM operator_account WHERE id=?').get(id)?.display_name : null;
  return {
    id: r.id, number: r.number, status: r.status, clientId: r.client_id, clientName: r.client_name, appointmentId: r.appointment_id,
    discount: { kind: r.discount_kind, value: r.discount_value }, subtotalCents: r.subtotal_cents, discountCents: r.discount_cents, totalCents: r.total_cents,
    tipCents: r.tip_cents, tipBarberId: r.tip_barber_id, dueCents: r.total_cents + r.tip_cents, notes: r.notes,
    discountAuthorizedBy: r.discount_authorized_by, openedAt: r.opened_at, closedAt: r.closed_at, closedBy: name(r.closed_by),
    refundedAt: r.refunded_at, refundedBy: name(r.refunded_by), refundReason: r.refund_reason ?? '', revision: r.revision, items, payments,
    credit: payments.some(p => p.method === 'account') ? creditOfComanda(db, r.id) : null,
  };
}
export function getComanda(db, id) { return view(db, db.prepare('SELECT * FROM comanda WHERE id=?').get(id) ?? missing('Comanda')); }

export function listComandas(db, { day }) {
  let since; try { since = dayBounds(day)[0]; } catch { bad('Data inválida'); }
  const rows = db.prepare(`SELECT * FROM comanda WHERE status='open' OR COALESCE(refunded_at, closed_at, opened_at) >= ? ORDER BY status='open' DESC, number DESC LIMIT 200`).all(since);
  return rows.map(r => view(db, r));
}

/* ---------- Itens ---------- */
function resolveItems(db, list) {
  if (!Array.isArray(list) || list.length > 60) bad('Itens inválidos');
  return list.map(it => {
    const qty = it?.qty ?? 1;
    if (!Number.isInteger(qty) || qty < 1 || qty > 999) bad('Quantidade inválida');
    if (it.kind === 'service') {
      const s = db.prepare('SELECT * FROM service WHERE id=?').get(it.refId) ?? bad('Serviço inexistente');
      const b = db.prepare('SELECT * FROM barber WHERE id=?').get(it.barberId) ?? bad(`Escolha o barbeiro de "${s.name}"`, 'BARBER_REQUIRED');
      const o = db.prepare('SELECT * FROM barber_service WHERE barber_id=? AND service_id=?').get(b.id, s.id);
      if (o && o.enabled === 0) bad(`${b.name} não faz "${s.name}"`, 'BARBER_DOES_NOT_DO');
      return { kind: 'service', refId: s.id, name: s.name, barberId: b.id, qty, unitCents: o?.price_cents ?? s.price_cents, s, b, o };
    }
    if (it.kind === 'product') {
      const p = db.prepare('SELECT * FROM product WHERE id=?').get(it.refId) ?? bad('Produto inexistente');
      const b = it.barberId ? db.prepare('SELECT * FROM barber WHERE id=?').get(it.barberId) ?? bad('Vendedor inexistente') : null;
      return { kind: 'product', refId: p.id, name: p.name, barberId: b?.id ?? null, qty, unitCents: p.price_cents, p, b };
    }
    bad('Tipo de item inválido');
  });
}

function writeItems(db, id, items, lines, commissions = []) {
  db.prepare('DELETE FROM comanda_item WHERE comanda_id=?').run(id);
  const ins = db.prepare(`INSERT INTO comanda_item(comanda_id,position,kind,ref_id,name,barber_id,qty,unit_cents,gross_cents,discount_cents,net_cents,
    commission_kind,commission_bp,commission_source,commission_cents) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  items.forEach((it, i) => { const c = commissions[i]; ins.run(id, i, it.kind, it.refId, it.name, it.barberId, it.qty, it.unitCents, lines[i].grossCents, lines[i].discountCents, lines[i].netCents,
    c?.kind ?? null, c?.bp ?? null, c?.source ?? null, c?.cents ?? 0); });
}

/** Desconto acima do limite exige um administrador (RN-11). */
function authorizeDiscount(db, actor, totals, body, authorizeAdmin, current) {
  const max = shop(db).max_discount_pct;
  if (totals.discountCents === 0 || totals.discountPct <= max) return null;
  if (actor.role === 'admin') return actor.username;
  if (body.adminAuth) return authorizeAdmin(body.adminAuth).username;
  if (current && current.discount_authorized_by && current.discount_cents >= totals.discountCents) return current.discount_authorized_by;
  const byReason = shop(db).approval_mode === 'reason';
  const reason = typeof body.approvalReason === 'string' ? body.approvalReason.trim().slice(0, 200) : '';
  if (byReason && reason) {
    // Sem o dono por perto: libera com motivo; fica na auditoria e no Início do dono.
    audit(db, current?.id ?? 'comanda', 'DISCOUNT_BY_REASON', { pct: totals.discountPct, cents: totals.discountCents, maxPct: max, reason }, actor.id);
    return `${actor.username} (motivo: ${reason})`;
  }
  throw new HttpError(403, 'DISCOUNT_NEEDS_ADMIN', `Desconto de ${totals.discountPct.toLocaleString('pt-BR')}% passa do limite de ${max}%. ${byReason ? 'Escreva o motivo ou peça' : 'Peça'} a senha do administrador.`, { maxPct: max, byReason });
}

/* ---------- Comandos ---------- */
export function openComanda(db, actor, body) {
  let clientId = null, clientName, items = [], appointmentId = null;
  if (body?.appointmentId) {
    const a = db.prepare('SELECT * FROM appointment WHERE id=?').get(body.appointmentId) ?? missing('Agendamento');
    if (['cancelled', 'no_show', 'done'].includes(a.status)) conflict('Este atendimento já foi encerrado', 'APPOINTMENT_CLOSED');
    const existing = db.prepare("SELECT id, number FROM comanda WHERE appointment_id=? AND status IN ('open','closed')").get(a.id);
    if (existing) throw new HttpError(409, 'COMANDA_EXISTS', `Este atendimento já tem a comanda nº ${existing.number}`, { id: existing.id });
    appointmentId = a.id; clientId = a.client_id; clientName = a.client_name;
    items = db.prepare('SELECT service_id FROM appointment_item WHERE appointment_id=? ORDER BY position').all(a.id).map(i => ({ kind: 'service', refId: i.service_id, barberId: a.barber_id, qty: 1 }));
    if (['scheduled', 'confirmed', 'arrived'].includes(a.status))
      db.prepare("UPDATE appointment SET status='in_service', revision=revision+1, updated_at=? WHERE id=?").run(iso(), a.id);
  } else if (body?.clientId) {
    const c = db.prepare('SELECT id, name FROM client WHERE id=? AND active=1').get(body.clientId) ?? bad('Cliente inexistente');
    clientId = c.id; clientName = c.name;
  } else clientName = body?.clientName ? requireString(body.clientName, 'Nome do cliente', 80) : 'Cliente avulso';
  const resolved = resolveItems(db, items);
  const totals = wrap(() => computeTotals(resolved));
  const id = randomUUID(), number = db.prepare('SELECT COALESCE(MAX(number),0)+1 AS n FROM comanda').get().n;
  db.prepare(`INSERT INTO comanda(id,number,client_id,client_name,appointment_id,subtotal_cents,total_cents,opened_by,opened_at) VALUES(?,?,?,?,?,?,?,?,?)`)
    .run(id, number, clientId, clientName, appointmentId, totals.subtotalCents, totals.totalCents, actor.id, iso());
  writeItems(db, id, resolved, totals.lines);
  audit(db, id, 'COMANDA_OPENED', { number, client: clientName, fromAppointment: !!appointmentId }, actor.id);
  return getComanda(db, id);
}

export function updateComanda(db, actor, id, body, { authorizeAdmin }) {
  const cur = db.prepare('SELECT * FROM comanda WHERE id=?').get(id) ?? missing('Comanda');
  checkRevision(cur, body?.revision);
  if (cur.status !== 'open') conflict('Comanda fechada não se edita. Faça o estorno.', 'COMANDA_NOT_OPEN'); // RN-13
  const items = resolveItems(db, body.items ?? []);
  const discount = body.discount ?? { kind: cur.discount_kind, value: cur.discount_value };
  const totals = wrap(() => computeTotals(items, discount));
  const authorizedBy = authorizeDiscount(db, actor, totals, body, authorizeAdmin, cur);
  const tip = body.tipCents ?? cur.tip_cents;
  if (!Number.isSafeInteger(tip) || tip < 0 || tip > 10_000_00) bad('Gorjeta inválida');
  const tipBarber = tip > 0 ? (body.tipBarberId ?? cur.tip_barber_id) : null;
  if (tip > 0 && !db.prepare('SELECT 1 FROM barber WHERE id=?').get(tipBarber)) bad('Escolha o barbeiro que recebe a gorjeta', 'TIP_BARBER_REQUIRED');
  let clientId = cur.client_id, clientName = cur.client_name;
  if (body.clientId) { const c = db.prepare('SELECT id,name FROM client WHERE id=? AND active=1').get(body.clientId) ?? bad('Cliente inexistente'); clientId = c.id; clientName = c.name; }
  else if (body.clientName !== undefined) { clientId = null; clientName = requireString(body.clientName, 'Nome do cliente', 80); }
  const notes = body.notes === undefined ? cur.notes : String(body.notes ?? '').trim().slice(0, 500);
  db.prepare(`UPDATE comanda SET client_id=?,client_name=?,discount_kind=?,discount_value=?,subtotal_cents=?,discount_cents=?,total_cents=?,tip_cents=?,tip_barber_id=?,
    discount_authorized_by=?,notes=?,revision=revision+1 WHERE id=?`).run(clientId, clientName, discount.kind, discount.value, totals.subtotalCents, totals.discountCents,
    totals.totalCents, tip, tipBarber, authorizedBy, notes, id);
  writeItems(db, id, items, totals.lines);
  if (authorizedBy && authorizedBy !== cur.discount_authorized_by) audit(db, id, 'DISCOUNT_AUTHORIZED', { number: cur.number, discountPct: totals.discountPct, authorizedBy }, actor.id);
  return getComanda(db, id);
}

export function closeComanda(db, actor, id, body, { authorizeAdmin } = {}) {
  const cur = db.prepare('SELECT * FROM comanda WHERE id=?').get(id) ?? missing('Comanda');
  checkRevision(cur, body?.revision);
  if (cur.status !== 'open') conflict('Esta comanda já foi fechada', 'COMANDA_NOT_OPEN');
  const session = requireOpenSession(db); // RN-12
  const stored = db.prepare('SELECT * FROM comanda_item WHERE comanda_id=? ORDER BY position').all(id);
  if (!stored.length) bad('A comanda não tem itens', 'EMPTY_COMANDA');
  const items = resolveItems(db, stored.map(i => ({ kind: i.kind, refId: i.ref_id, barberId: i.barber_id, qty: i.qty })));
  // Preço congelado: usa o que está na comanda, não o da tabela de hoje (RN-14).
  items.forEach((it, i) => { it.unitCents = stored[i].unit_cents; });
  const totals = wrap(() => computeTotals(items, { kind: cur.discount_kind, value: cur.discount_value }));
  const payments = wrap(() => settlePayments(totals.totalCents + cur.tip_cents, body.payments));
  const s = shop(db);
  const commissions = items.map((it, i) => it.kind === 'service'
    ? itemCommission({ override: it.o && { commissionBp: it.o.commission_bp, commissionFixedCents: it.o.commission_fixed_cents }, service: { commissionBp: it.s.commission_bp },
      barber: { commissionBp: it.b.commission_bp }, shopDefaultBp: s.default_commission_bp, netCents: totals.lines[i].netCents })
    : it.barberId && it.p.commission_bp != null
      ? itemCommission({ service: { commissionBp: it.p.commission_bp }, netCents: totals.lines[i].netCents })
      : { kind: 'pct', bp: 0, source: 'sem comissão', cents: 0 });
  writeItems(db, id, items, totals.lines, commissions);
  saleMovements(db, actor, id, items); // RN-24: a venda baixa o estoque
  const insPay = db.prepare('INSERT INTO comanda_payment(comanda_id,position,method,amount_cents,received_cents,change_cents) VALUES(?,?,?,?,?,?)');
  payments.forEach((p, i) => {
    insPay.run(id, i, p.method, p.amountCents, p.receivedCents, p.changeCents);
    // Fiado vira conta a receber do cliente; só o que foi pago agora entra no caixa.
    if (p.method === 'account') chargeCredit(db, actor, cur, p.amountCents, body, authorizeAdmin);
    else movement(db, session, actor, { kind: 'sale', method: p.method, amountCents: p.amountCents, comandaId: id });
  });
  db.prepare("UPDATE comanda SET status='closed', subtotal_cents=?, discount_cents=?, total_cents=?, cash_session_id=?, closed_by=?, closed_at=?, revision=revision+1 WHERE id=?")
    .run(totals.subtotalCents, totals.discountCents, totals.totalCents, session.id, actor.id, iso(), id);
  if (cur.appointment_id) db.prepare("UPDATE appointment SET status='done', revision=revision+1, updated_at=? WHERE id=? AND status NOT IN ('cancelled','no_show')").run(iso(), cur.appointment_id);
  audit(db, id, 'COMANDA_CLOSED', { number: cur.number, totalCents: totals.totalCents, tipCents: cur.tip_cents, payments: payments.map(p => `${p.method}:${p.amountCents}`) }, actor.id);
  return getComanda(db, id);
}

export function cancelComanda(db, actor, id, body) {
  const cur = db.prepare('SELECT * FROM comanda WHERE id=?').get(id) ?? missing('Comanda');
  checkRevision(cur, body?.revision);
  if (cur.status !== 'open') conflict('Só comanda aberta pode ser cancelada. Fechada se estorna.', 'COMANDA_NOT_OPEN');
  const reason = requireString(body.reason, 'Motivo', 200);
  db.prepare("UPDATE comanda SET status='cancelled', refund_reason=?, refunded_by=?, refunded_at=?, revision=revision+1 WHERE id=?").run(reason, actor.id, iso(), id);
  if (cur.appointment_id) db.prepare("UPDATE appointment SET status='arrived', revision=revision+1, updated_at=? WHERE id=? AND status='in_service'").run(iso(), cur.appointment_id);
  audit(db, id, 'COMANDA_CANCELLED', { number: cur.number, reason }, actor.id);
  return getComanda(db, id);
}

/** Estorno (RN-13): devolve o dinheiro pelo mesmo meio, anula as comissões; exige administrador. */
export function refundComanda(db, actor, id, body, { authorizeAdmin }) {
  const cur = db.prepare('SELECT * FROM comanda WHERE id=?').get(id) ?? missing('Comanda');
  checkRevision(cur, body?.revision);
  if (cur.status !== 'closed') conflict('Só comanda fechada pode ser estornada', 'COMANDA_NOT_CLOSED');
  const reason = requireString(body.reason, 'Motivo do estorno', 200);
  const approver = actor.role === 'admin' ? actor : body.adminAuth ? authorizeAdmin(body.adminAuth)
    : (() => { throw new HttpError(403, 'REFUND_NEEDS_ADMIN', 'Estorno precisa da senha do administrador.'); })();
  const session = requireOpenSession(db);
  const payments = db.prepare("SELECT method, amount_cents FROM comanda_payment WHERE comanda_id=? AND method <> 'account'").all(id);
  refundCredit(db, actor, cur, reason, session);
  for (const p of payments) movement(db, session, actor, { kind: 'refund', method: p.method, amountCents: -p.amount_cents, comandaId: id, reason });
  db.prepare("UPDATE comanda SET status='refunded', refunded_by=?, refunded_at=?, refund_reason=?, revision=revision+1 WHERE id=?").run(actor.id, iso(), reason, id);
  reverseOnRefund(db, actor, cur, reason);
  refundMovements(db, actor, id);
  audit(db, id, 'COMANDA_REFUNDED', { number: cur.number, totalCents: cur.total_cents, reason, authorizedBy: approver.username }, actor.id);
  return getComanda(db, id);
}
