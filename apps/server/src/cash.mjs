/**
 * Caixa (RN-20 a RN-23): um aberto por vez; saldo esperado = soma dos movimentos; fechamento com conferência.
 */
import { randomUUID } from 'node:crypto';
import { HttpError, bad, conflict, missing, requireString } from './http-errors.mjs';
import { audit } from './audit.mjs';
import { expectedByMethod, METHODS } from '../../../packages/domain/src/comanda.mjs';

import { clockIso as iso } from './clock.mjs';
const cents = (v, label) => { if (!Number.isSafeInteger(v) || v < 0 || v > 100_000_000) bad(`${label} inválido`); return v; };

export function openSession(db) { return db.prepare("SELECT * FROM cash_session WHERE status='open'").get() ?? null; }
export function requireOpenSession(db) {
  return openSession(db) ?? (() => { throw new HttpError(409, 'CASH_CLOSED', 'Abra o caixa antes de receber.'); })();
}

function summary(db, s) {
  const movements = db.prepare(`SELECT m.id, m.kind, m.method, m.amount_cents AS amountCents, m.reason, m.comanda_id AS comandaId, m.created_at AS createdAt,
    c.number AS comandaNumber, o.display_name AS by FROM cash_movement m LEFT JOIN comanda c ON c.id=m.comanda_id
    LEFT JOIN operator_account o ON o.id=m.created_by WHERE m.session_id=? ORDER BY m.created_at`).all(s.id);
  const sales = db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(total_cents),0) AS total, COALESCE(SUM(tip_cents),0) AS tips, COALESCE(SUM(discount_cents),0) AS discounts
    FROM comanda WHERE cash_session_id=? AND status IN ('closed','refunded')`).get(s.id);
  const refunded = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(total_cents),0) AS total FROM comanda WHERE cash_session_id=? AND status='refunded'").get(s.id);
  // Fiado vendido neste caixa (não entra na gaveta) e contas recebidas/pagas por ele.
  const credit = db.prepare("SELECT COALESCE(SUM(p.amount_cents),0) AS n FROM comanda_payment p JOIN comanda c ON c.id=p.comanda_id WHERE c.cash_session_id=? AND c.status='closed' AND p.method='account'").get(s.id).n;
  const sumKind = k => db.prepare('SELECT COALESCE(SUM(amount_cents),0) AS n FROM cash_movement WHERE session_id=? AND kind=?').get(s.id, k).n;
  return {
    id: s.id, status: s.status, openingCents: s.opening_cents, openedAt: s.opened_at, closedAt: s.closed_at,
    openedBy: db.prepare('SELECT display_name FROM operator_account WHERE id=?').get(s.opened_by)?.display_name,
    expected: s.expected_json ? JSON.parse(s.expected_json) : expectedByMethod(movements),
    countedCashCents: s.counted_cash_cents, differenceCents: s.difference_cents, closeNote: s.close_note ?? '',
    sales: { count: sales.n, totalCents: sales.total, tipsCents: sales.tips, discountsCents: sales.discounts, refundedCount: refunded.n, refundedCents: refunded.total,
      creditCents: credit, receiptsCents: sumKind('receipt'), billsCents: -sumKind('bill') },
    movements,
  };
}

export function currentCash(db) { const s = openSession(db); return s ? summary(db, s) : null; }
export function getSession(db, id) { return summary(db, db.prepare('SELECT * FROM cash_session WHERE id=?').get(id) ?? missing('Caixa')); }
export function listSessions(db, limit = 30) {
  return db.prepare('SELECT * FROM cash_session ORDER BY opened_at DESC LIMIT ?').all(limit).map(s => { const x = summary(db, s); delete x.movements; return x; });
}

export function movement(db, session, actor, { kind, method = 'cash', amountCents, reason = null, comandaId = null, billId = null }) {
  db.prepare('INSERT INTO cash_movement(id,session_id,kind,method,amount_cents,reason,comanda_id,bill_id,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(randomUUID(), session.id, kind, method, amountCents, reason, comandaId, billId, actor.id, iso());
}

export function openCash(db, actor, body) {
  if (openSession(db)) conflict('Já existe um caixa aberto', 'CASH_ALREADY_OPEN');
  const opening = cents(body?.openingCents, 'Troco inicial');
  const id = randomUUID();
  db.prepare("INSERT INTO cash_session(id,status,opening_cents,opened_by,opened_at) VALUES(?, 'open', ?, ?, ?)").run(id, opening, actor.id, iso());
  const s = openSession(db);
  movement(db, s, actor, { kind: 'opening', amountCents: opening, reason: 'Troco inicial' });
  audit(db, id, 'CASH_OPENED', { openingCents: opening }, actor.id);
  return summary(db, s);
}

/** Sangria (retirada) e suprimento (reforço): valor e motivo obrigatórios (RN-22). */
export function addMovement(db, actor, body) {
  const s = requireOpenSession(db);
  if (!['supply', 'withdrawal'].includes(body?.kind)) bad('Tipo de movimento inválido');
  const amount = cents(body.amountCents, 'Valor');
  if (amount === 0) bad('Informe o valor');
  const reason = requireString(body.reason, 'Motivo', 120);
  if (body.kind === 'withdrawal') {
    const cash = expectedByMethod(db.prepare('SELECT method, amount_cents AS amountCents FROM cash_movement WHERE session_id=?').all(s.id)).cash;
    if (amount > cash) conflict(`Só há ${(cash / 100).toFixed(2).replace('.', ',')} reais em dinheiro no caixa`, 'NOT_ENOUGH_CASH');
  }
  movement(db, s, actor, { kind: body.kind, amountCents: body.kind === 'withdrawal' ? -amount : amount, reason });
  audit(db, s.id, body.kind === 'withdrawal' ? 'CASH_WITHDRAWAL' : 'CASH_SUPPLY', { amountCents: amount, reason }, actor.id);
  return summary(db, s);
}

/** Fechamento (RN-21/23): confere o dinheiro contado; diferença exige observação; caixa fechado não reabre. */
export function closeCash(db, actor, body) {
  const s = requireOpenSession(db);
  const open = db.prepare("SELECT COUNT(*) AS n FROM comanda WHERE status='open'").get().n;
  if (open && body?.ignoreOpenComandas !== true) conflict(`Há ${open} comanda(s) aberta(s). Feche ou cancele antes, ou confirme para fechar mesmo assim.`, 'OPEN_COMANDAS');
  const counted = cents(body?.countedCashCents, 'Dinheiro contado');
  const expected = summary(db, s).expected;
  const diff = counted - expected.cash;
  const note = String(body.note ?? '').trim().slice(0, 300);
  if (diff !== 0 && !note) bad(`Há ${diff > 0 ? 'sobra' : 'falta'} de ${(Math.abs(diff) / 100).toFixed(2).replace('.', ',')} reais. Escreva uma observação.`, 'NOTE_REQUIRED');
  db.prepare("UPDATE cash_session SET status='closed', closed_by=?, closed_at=?, expected_json=?, counted_cash_cents=?, difference_cents=?, close_note=? WHERE id=?")
    .run(actor.id, iso(), JSON.stringify(expected), counted, diff, note || null, s.id);
  audit(db, s.id, 'CASH_CLOSED', { expectedCashCents: expected.cash, countedCashCents: counted, differenceCents: diff, note }, actor.id);
  return getSession(db, s.id);
}
export { METHODS };
