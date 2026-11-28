/**
 * Comissões (RN-15 a RN-19). A comissão nasce no fechamento da comanda e fica pendente até o fechamento
 * do período do barbeiro: comissões + gorjetas − vales ± ajustes = a pagar. Período fechado não muda;
 * estorno depois do fechamento vira ajuste negativo no período seguinte.
 */
import { randomUUID } from 'node:crypto';
import { bad, conflict, missing, requireString } from './http-errors.mjs';
import { audit } from './audit.mjs';
import { clockIso as iso, clockNow, localDay, dayBounds } from './clock.mjs';
import { payoutTotals } from '../../../packages/domain/src/stock.mjs';

const endOf = to => { try { return dayBounds(to)[1]; } catch { bad('Data de corte inválida'); } };
const barberRow = (db, id) => db.prepare('SELECT id, name, color, active FROM barber WHERE id=?').get(id) ?? missing('Barbeiro');

function pendingParts(db, barberId, end) {
  const items = db.prepare(`SELECT c.number AS comandaNumber, c.client_name AS clientName, c.closed_at AS closedAt, i.kind, i.name, i.qty, i.net_cents AS netCents,
    i.commission_cents AS commissionCents, i.commission_source AS source, i.commission_bp AS bp, i.commission_kind AS commissionKind
    FROM comanda_item i JOIN comanda c ON c.id=i.comanda_id
    WHERE i.barber_id=? AND i.payout_id IS NULL AND c.status='closed' AND c.closed_at < ? ORDER BY c.closed_at, i.position`).all(barberId, end);
  const tips = db.prepare(`SELECT number AS comandaNumber, client_name AS clientName, closed_at AS closedAt, tip_cents AS tipCents FROM comanda
    WHERE tip_barber_id=? AND tip_payout_id IS NULL AND status='closed' AND tip_cents > 0 AND closed_at < ? ORDER BY closed_at`).all(barberId, end);
  const ledger = db.prepare(`SELECT l.id, l.kind, l.amount_cents AS amountCents, l.reason, l.created_at AS createdAt, c.number AS comandaNumber, o.display_name AS by
    FROM barber_ledger l LEFT JOIN comanda c ON c.id=l.comanda_id LEFT JOIN operator_account o ON o.id=l.created_by
    WHERE l.barber_id=? AND l.payout_id IS NULL AND l.created_at < ? ORDER BY l.created_at`).all(barberId, end);
  return { items, tips, ledger };
}
const firstDay = parts => {
  const dates = [...parts.items.map(i => i.closedAt), ...parts.tips.map(t => t.closedAt), ...parts.ledger.map(l => l.createdAt)].sort();
  return dates.length ? localDay(new Date(dates[0])) : null;
};

/** Resumo do que está pendente para cada barbeiro até a data de corte (inclusive). */
export function pendingSummary(db, { to = localDay(clockNow()) } = {}) {
  const end = endOf(to);
  return db.prepare('SELECT id, name, color, active FROM barber ORDER BY active DESC, name COLLATE NOCASE').all().map(b => {
    const parts = pendingParts(db, b.id, end);
    const totals = payoutTotals(parts);
    const services = parts.items.filter(i => i.kind === 'service').length;
    return { barberId: b.id, name: b.name, color: b.color, active: b.active === 1, from: firstDay(parts), to, services,
      products: parts.items.length - services, salesCents: parts.items.reduce((t, i) => t + i.netCents, 0), ...totals,
      advancesCents: parts.ledger.filter(l => l.kind === 'advance').reduce((t, l) => t + l.amountCents, 0), hasPending: parts.items.length + parts.tips.length + parts.ledger.length > 0 };
  }).filter(r => r.active || r.hasPending);
}

/** Extrato detalhado do barbeiro (o mesmo que vai para o fechamento). */
export function statement(db, barberId, { to = localDay(clockNow()) } = {}) {
  const b = barberRow(db, barberId), parts = pendingParts(db, b.id, endOf(to));
  return { barber: { id: b.id, name: b.name }, from: firstDay(parts), to, ...parts, totals: payoutTotals(parts) };
}

/** Vale (adiantamento) para o barbeiro: desconta no próximo fechamento. */
export function addAdvance(db, actor, body) {
  const b = barberRow(db, body?.barberId);
  const amount = body.amountCents;
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 100_000_000) bad('Valor do vale inválido');
  const reason = requireString(body.reason, 'Motivo', 200);
  const id = randomUUID();
  db.prepare("INSERT INTO barber_ledger(id,barber_id,kind,amount_cents,reason,created_by,created_at) VALUES(?,?,'advance',?,?,?,?)").run(id, b.id, -amount, reason, actor.id, iso());
  audit(db, id, 'ADVANCE_CREATED', { barber: b.name, amountCents: amount, reason }, actor.id);
  return statement(db, b.id);
}

/** Vale lançado errado pode ser apagado só enquanto não entrou em fechamento. */
export function removeAdvance(db, actor, id) {
  const l = db.prepare('SELECT * FROM barber_ledger WHERE id=?').get(id) ?? missing('Vale');
  if (l.kind !== 'advance') conflict('Ajuste automático não pode ser apagado', 'NOT_AN_ADVANCE');
  if (l.payout_id) conflict('Este vale já entrou num fechamento', 'ALREADY_PAID');
  db.prepare('DELETE FROM barber_ledger WHERE id=?').run(id);
  audit(db, id, 'ADVANCE_REMOVED', { barberId: l.barber_id, amountCents: -l.amount_cents, reason: l.reason }, actor.id);
  return statement(db, l.barber_id);
}

/** Fecha o período do barbeiro até a data de corte. Imutável depois de fechado. */
export function closePayout(db, actor, body) {
  const b = barberRow(db, body?.barberId);
  const to = body.to ?? localDay(clockNow());
  if (to > localDay(clockNow())) bad('A data de corte não pode ser no futuro', 'FUTURE_CUTOFF');
  const end = endOf(to), parts = pendingParts(db, b.id, end);
  if (!parts.items.length && !parts.tips.length && !parts.ledger.length) conflict('Nada pendente para fechar neste período', 'NOTHING_PENDING');
  if (body.expectedNetCents !== undefined && body.expectedNetCents !== payoutTotals(parts).netCents)
    conflict('Entrou movimento novo desde que você abriu o extrato. Confira de novo.', 'STATEMENT_CHANGED');
  const totals = payoutTotals(parts), id = randomUUID();
  const number = (db.prepare('SELECT MAX(number) AS n FROM commission_payout').get().n ?? 0) + 1;
  const note = String(body.note ?? '').trim().slice(0, 300);
  db.prepare(`INSERT INTO commission_payout(id,number,barber_id,period_from,period_to,commission_cents,tips_cents,ledger_cents,net_cents,note,closed_by,closed_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, number, b.id, firstDay(parts), to, totals.commissionCents, totals.tipsCents, totals.ledgerCents, totals.netCents, note, actor.id, iso());
  db.prepare(`UPDATE comanda_item SET payout_id=? WHERE barber_id=? AND payout_id IS NULL AND comanda_id IN (SELECT id FROM comanda WHERE status='closed' AND closed_at < ?)`).run(id, b.id, end);
  db.prepare("UPDATE comanda SET tip_payout_id=? WHERE tip_barber_id=? AND tip_payout_id IS NULL AND status='closed' AND tip_cents > 0 AND closed_at < ?").run(id, b.id, end);
  db.prepare('UPDATE barber_ledger SET payout_id=? WHERE barber_id=? AND payout_id IS NULL AND created_at < ?').run(id, b.id, end);
  audit(db, id, 'PAYOUT_CLOSED', { number, barber: b.name, to, ...totals }, actor.id);
  return getPayout(db, id);
}

export function getPayout(db, id) {
  const p = db.prepare(`SELECT p.*, b.name AS barber_name, o.display_name AS closed_by_name FROM commission_payout p JOIN barber b ON b.id=p.barber_id
    LEFT JOIN operator_account o ON o.id=p.closed_by WHERE p.id=?`).get(id) ?? missing('Fechamento');
  const items = db.prepare(`SELECT c.number AS comandaNumber, c.client_name AS clientName, c.closed_at AS closedAt, i.kind, i.name, i.qty, i.net_cents AS netCents,
    i.commission_cents AS commissionCents, i.commission_source AS source, i.commission_bp AS bp, i.commission_kind AS commissionKind FROM comanda_item i JOIN comanda c ON c.id=i.comanda_id WHERE i.payout_id=? ORDER BY c.closed_at, i.position`).all(id);
  const tips = db.prepare('SELECT number AS comandaNumber, client_name AS clientName, closed_at AS closedAt, tip_cents AS tipCents FROM comanda WHERE tip_payout_id=? ORDER BY closed_at').all(id);
  const ledger = db.prepare(`SELECT l.kind, l.amount_cents AS amountCents, l.reason, l.created_at AS createdAt, c.number AS comandaNumber FROM barber_ledger l
    LEFT JOIN comanda c ON c.id=l.comanda_id WHERE l.payout_id=? ORDER BY l.created_at`).all(id);
  const shop = db.prepare("SELECT display_name FROM shop_settings WHERE id='local'").get().display_name;
  return { id: p.id, number: p.number, shop, barber: { id: p.barber_id, name: p.barber_name }, from: p.period_from, to: p.period_to,
    totals: { commissionCents: p.commission_cents, tipsCents: p.tips_cents, ledgerCents: p.ledger_cents, netCents: p.net_cents },
    note: p.note, closedAt: p.closed_at, closedBy: p.closed_by_name, items, tips, ledger };
}

export function listPayouts(db, { barberId } = {}) {
  return db.prepare(`SELECT p.id, p.number, p.period_from AS "from", p.period_to AS "to", p.net_cents AS netCents, p.commission_cents AS commissionCents,
    p.tips_cents AS tipsCents, p.ledger_cents AS ledgerCents, p.closed_at AS closedAt, b.name AS barberName, p.barber_id AS barberId
    FROM commission_payout p JOIN barber b ON b.id=p.barber_id ${barberId ? 'WHERE p.barber_id=?' : ''} ORDER BY p.closed_at DESC LIMIT 100`).all(...(barberId ? [barberId] : []));
}

/**
 * No estorno: comissão e gorjeta ainda pendentes somem; as que já foram pagas viram ajuste negativo
 * no próximo período (RN-19: período fechado não muda).
 */
export function reverseOnRefund(db, actor, comanda, reason) {
  const paid = db.prepare(`SELECT barber_id, SUM(commission_cents) AS c FROM comanda_item WHERE comanda_id=? AND payout_id IS NOT NULL AND commission_cents > 0 GROUP BY barber_id`).all(comanda.id);
  const ins = db.prepare("INSERT INTO barber_ledger(id,barber_id,kind,amount_cents,reason,comanda_id,created_by,created_at) VALUES(?,?,'adjustment',?,?,?,?,?)");
  for (const r of paid) ins.run(randomUUID(), r.barber_id, -r.c, `Estorno da comanda nº ${comanda.number} (comissão já paga): ${reason}`.slice(0, 200), comanda.id, actor.id, iso());
  if (comanda.tip_payout_id && comanda.tip_cents > 0)
    ins.run(randomUUID(), comanda.tip_barber_id, -comanda.tip_cents, `Estorno da comanda nº ${comanda.number} (gorjeta já paga)`, comanda.id, actor.id, iso());
  db.prepare('UPDATE comanda_item SET commission_cents=0 WHERE comanda_id=? AND payout_id IS NULL').run(comanda.id);
}
