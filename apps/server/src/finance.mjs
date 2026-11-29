/**
 * Contas a pagar e a receber (V2) e fiado. O fiado nasce no fechamento da comanda como conta a receber
 * do cliente; o recebimento entra no caixa aberto. Conta paga com o dinheiro da gaveta sai do caixa.
 * Nada é apagado: conta errada se cancela com motivo.
 */
import { randomUUID } from 'node:crypto';
import { HttpError, bad, conflict, missing, requireString, checkRevision } from './http-errors.mjs';
import { audit } from './audit.mjs';
import { clockIso as iso, clockNow, localDay } from './clock.mjs';
import { requireOpenSession, movement } from './cash.mjs';
import { METHODS, expectedByMethod } from '../../../packages/domain/src/comanda.mjs';
import { addMonths, addDays, isDay, billSituation, allocateOldestFirst, creditFits } from '../../../packages/domain/src/finance.mjs';
import { whatsappLink } from '../../../packages/domain/src/people.mjs';
import { formatBRL } from '../../../packages/domain/src/money.mjs';

export const CATEGORIES = {
  payable: ['Aluguel', 'Energia', 'Água', 'Internet e telefone', 'Fornecedor', 'Produtos', 'Salários', 'Impostos', 'Manutenção', 'Marketing', 'Outros'],
  receivable: ['Fiado', 'Parceria', 'Aluguel de cadeira', 'Outros'],
};
const today = () => localDay(clockNow());
const shop = db => db.prepare("SELECT display_name, credit_enabled, credit_limit_cents, credit_days FROM shop_settings WHERE id='local'").get();
const cents = (v, label) => { if (!Number.isSafeInteger(v) || v <= 0 || v > 100_000_000) bad(`${label} inválido`); return v; };
const day = (v, label) => { if (!isDay(v)) bad(`${label} inválida`); return v; };

function view(db, r, { withPayments = false } = {}) {
  const out = {
    id: r.id, kind: r.kind, description: r.description, category: r.category, counterparty: r.counterparty,
    clientId: r.client_id, clientName: r.client_name ?? null, comandaId: r.comanda_id, comandaNumber: r.comanda_number ?? null,
    amountCents: r.amount_cents, paidCents: r.paid_cents, openCents: r.status === 'open' ? r.amount_cents - r.paid_cents : 0,
    dueDate: r.due_date, status: r.status, situation: billSituation({ status: r.status, dueDate: r.due_date }, today()),
    notes: r.notes, seriesId: r.series_id, createdAt: r.created_at, cancelReason: r.cancel_reason ?? '', revision: r.revision,
  };
  if (withPayments) out.payments = db.prepare(`SELECT p.amount_cents AS amountCents, p.method, p.cash_session_id IS NOT NULL AS viaCash, p.paid_on AS paidOn, p.created_at AS createdAt,
    o.display_name AS by FROM bill_payment p LEFT JOIN operator_account o ON o.id=p.created_by WHERE p.bill_id=? ORDER BY p.created_at`).all(r.id)
    .map(p => ({ ...p, viaCash: p.viaCash === 1, label: METHODS[p.method] }));
  return out;
}
const SELECT = `SELECT b.*, c.name AS client_name, k.number AS comanda_number FROM bill b LEFT JOIN client c ON c.id=b.client_id LEFT JOIN comanda k ON k.id=b.comanda_id`;
const row = (db, id) => db.prepare(`${SELECT} WHERE b.id=?`).get(id) ?? missing('Conta');
export const getBill = (db, id) => view(db, row(db, id), { withPayments: true });

/** Lista por vencimento. status: open (padrão), paid, cancelled ou all. */
export function listBills(db, { kind, status = 'open', from, to } = {}) {
  const where = [], args = [];
  if (kind) { if (!CATEGORIES[kind]) bad('Tipo de conta inválido'); where.push('b.kind=?'); args.push(kind); }
  if (status !== 'all') { if (!['open', 'paid', 'cancelled'].includes(status)) bad('Situação inválida'); where.push('b.status=?'); args.push(status); }
  if (from) { where.push('b.due_date>=?'); args.push(day(from, 'Data inicial')); }
  if (to) { where.push('b.due_date<=?'); args.push(day(to, 'Data final')); }
  const items = db.prepare(`${SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY b.due_date, b.created_at LIMIT 500`).all(...args).map(r => view(db, r));
  return { items, summary: billsSummary(db) };
}

/** Números do topo da tela e do Início do dono. */
export function billsSummary(db) {
  const t = today(), week = addDays(t, 7);
  const sum = (kind, cond, ...a) => db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents - paid_cents),0) AS cents FROM bill WHERE kind=? AND status='open' AND ${cond}`).get(kind, ...a);
  const pack = k => ({ overdue: sum(k, 'due_date < ?', t), today: sum(k, 'due_date = ?', t), week: sum(k, 'due_date > ? AND due_date <= ?', t, week), open: sum(k, '1=1') });
  const credit = db.prepare("SELECT COUNT(DISTINCT client_id) AS clients, COALESCE(SUM(amount_cents - paid_cents),0) AS cents FROM bill WHERE comanda_id IS NOT NULL AND status='open'").get();
  return { today: t, payable: pack('payable'), receivable: pack('receivable'), credit };
}

export function createBill(db, actor, body) {
  const kind = CATEGORIES[body?.kind] ? body.kind : bad('Escolha se é a pagar ou a receber');
  const description = requireString(body.description, 'Descrição', 120);
  const category = body.category ? requireString(body.category, 'Categoria', 40) : 'Outros';
  const counterparty = String(body.counterparty ?? '').trim().slice(0, 80);
  const amount = cents(body.amountCents, 'Valor');
  const first = day(body.dueDate, 'Data de vencimento');
  const repeat = body.repeatMonths ?? 1;
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 24) bad('Repetir: de 1 a 24 meses');
  const notes = String(body.notes ?? '').trim().slice(0, 300);
  let clientId = null;
  if (body.clientId) clientId = (db.prepare('SELECT id FROM client WHERE id=?').get(body.clientId) ?? bad('Cliente inexistente')).id;
  const series = repeat > 1 ? randomUUID() : null, t = iso(), ids = [];
  const ins = db.prepare(`INSERT INTO bill(id,kind,description,category,counterparty,client_id,amount_cents,due_date,notes,series_id,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (let i = 0; i < repeat; i++) {
    const id = randomUUID();
    ins.run(id, kind, repeat > 1 ? `${description} (${i + 1}/${repeat})` : description, category, counterparty, clientId, amount, addMonths(first, i), notes, series, actor.id, t);
    ids.push(id);
  }
  audit(db, series ?? ids[0], 'BILL_CREATED', { kind, description, category, amountCents: amount, dueDate: first, repeat }, actor.id);
  return { items: ids.map(id => getBill(db, id)) };
}

export function updateBill(db, actor, id, body) {
  const cur = row(db, id);
  checkRevision(cur, body?.revision);
  if (cur.status !== 'open') conflict('Só conta em aberto se altera', 'BILL_NOT_OPEN');
  if (cur.comanda_id && (body.amountCents !== undefined || body.description !== undefined)) conflict('O valor do fiado vem da comanda. Para mudar, estorne a comanda.', 'BILL_FROM_COMANDA');
  const next = {
    description: body.description === undefined ? cur.description : requireString(body.description, 'Descrição', 120),
    category: body.category === undefined ? cur.category : requireString(body.category, 'Categoria', 40),
    counterparty: body.counterparty === undefined ? cur.counterparty : String(body.counterparty ?? '').trim().slice(0, 80),
    amount: body.amountCents === undefined ? cur.amount_cents : cents(body.amountCents, 'Valor'),
    due: body.dueDate === undefined ? cur.due_date : day(body.dueDate, 'Data de vencimento'),
    notes: body.notes === undefined ? cur.notes : String(body.notes ?? '').trim().slice(0, 300),
  };
  if (next.amount < cur.paid_cents) bad('O valor não pode ser menor do que já foi pago');
  db.prepare('UPDATE bill SET description=?,category=?,counterparty=?,amount_cents=?,due_date=?,notes=?,status=?,revision=revision+1 WHERE id=?')
    .run(next.description, next.category, next.counterparty, next.amount, next.due, next.notes, next.amount === cur.paid_cents ? 'paid' : 'open', id);
  audit(db, id, 'BILL_UPDATED', { description: next.description, amountCents: next.amount, dueDate: next.due }, actor.id);
  return getBill(db, id);
}

/** Registra um pagamento (a pagar) ou recebimento (a receber), parcial ou total. */
function settle(db, actor, bill, { amountCents, method, viaCash, paidOn }) {
  let session = null;
  if (viaCash) {
    session = requireOpenSession(db);
    if (bill.kind === 'payable') {
      if (method !== 'cash') bad('Do caixa só sai dinheiro. Para Pix ou cartão, desmarque "com o dinheiro do caixa".', 'CASH_ONLY');
      const drawer = expectedByMethod(db.prepare('SELECT method, amount_cents AS amountCents FROM cash_movement WHERE session_id=?').all(session.id)).cash;
      if (amountCents > drawer) conflict(`Só há ${formatBRL(drawer)} em dinheiro no caixa`, 'NOT_ENOUGH_CASH');
    }
    movement(db, session, actor, { kind: bill.kind === 'payable' ? 'bill' : 'receipt', method, amountCents: bill.kind === 'payable' ? -amountCents : amountCents,
      reason: bill.description, comandaId: bill.comanda_id ?? null, billId: bill.id });
  }
  db.prepare('INSERT INTO bill_payment(id,bill_id,amount_cents,method,cash_session_id,paid_on,created_by,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(randomUUID(), bill.id, amountCents, method, session?.id ?? null, paidOn, actor.id, iso());
  const paid = bill.paid_cents + amountCents;
  db.prepare('UPDATE bill SET paid_cents=?, status=?, revision=revision+1 WHERE id=?').run(paid, paid === bill.amount_cents ? 'paid' : 'open', bill.id);
}

export function payBill(db, actor, id, body) {
  const cur = row(db, id);
  checkRevision(cur, body?.revision);
  if (cur.status !== 'open') conflict(cur.status === 'paid' ? 'Esta conta já foi paga' : 'Esta conta foi cancelada', 'BILL_NOT_OPEN');
  const open = cur.amount_cents - cur.paid_cents;
  const amount = body.amountCents === undefined ? open : cents(body.amountCents, 'Valor');
  if (amount > open) bad(`O valor passa do que falta (${formatBRL(open)})`);
  if (!METHODS[body.method]) bad('Escolha a forma de pagamento');
  const paidOn = body.paidOn === undefined ? today() : day(body.paidOn, 'Data do pagamento');
  settle(db, actor, cur, { amountCents: amount, method: body.method, viaCash: body.viaCash !== false, paidOn });
  audit(db, id, cur.kind === 'payable' ? 'BILL_PAID' : 'BILL_RECEIVED', { description: cur.description, amountCents: amount, method: body.method, viaCash: body.viaCash !== false }, actor.id);
  return getBill(db, id);
}

export function cancelBill(db, actor, id, body) {
  const cur = row(db, id);
  checkRevision(cur, body?.revision);
  if (cur.status !== 'open') conflict('Só conta em aberto se cancela', 'BILL_NOT_OPEN');
  const reason = requireString(body.reason, 'Motivo', 200);
  db.prepare("UPDATE bill SET status='cancelled', cancelled_by=?, cancelled_at=?, cancel_reason=?, revision=revision+1 WHERE id=?").run(actor.id, iso(), reason, id);
  audit(db, id, 'BILL_CANCELLED', { description: cur.description, openCents: cur.amount_cents - cur.paid_cents, reason, credit: !!cur.comanda_id }, actor.id);
  return getBill(db, id);
}

/* ---------- Fiado ---------- */

const creditOpen = (db, clientId) => db.prepare("SELECT COALESCE(SUM(amount_cents - paid_cents),0) AS n FROM bill WHERE client_id=? AND comanda_id IS NOT NULL AND status='open'").get(clientId).n;
const chargeText = (shopName, name, openCents) => `Olá, ${name.split(' ')[0]}! Aqui é da ${shopName}. Passando para lembrar do seu saldo de ${formatBRL(openCents).replace(/ /g, ' ')} em aberto com a gente. Qualquer dúvida, é só chamar.`;

/** Quem deve: um por cliente, com o total em aberto e o vencimento mais antigo. */
export function creditList(db) {
  const s = shop(db);
  const rows = db.prepare(`SELECT c.id, c.name, c.phone_display, c.phone_e164, COUNT(*) AS bills, SUM(b.amount_cents - b.paid_cents) AS open_cents, MIN(b.due_date) AS oldest
    FROM bill b JOIN client c ON c.id=b.client_id WHERE b.comanda_id IS NOT NULL AND b.status='open' GROUP BY c.id ORDER BY MIN(b.due_date), c.name`).all();
  const t = today();
  const items = rows.map(r => ({ clientId: r.id, name: r.name, phone: r.phone_display ?? '', bills: r.bills, openCents: r.open_cents, oldestDue: r.oldest,
    overdue: r.oldest < t, whatsapp: whatsappLink(r.phone_e164, chargeText(s.display_name, r.name, r.open_cents)) }));
  return { items, totalCents: items.reduce((x, i) => x + i.openCents, 0), overdueCents: items.filter(i => i.overdue).reduce((x, i) => x + i.openCents, 0), limitCents: s.credit_limit_cents, enabled: s.credit_enabled === 1 };
}

export function clientCredit(db, clientId) {
  const c = db.prepare('SELECT id, name, phone_display, phone_e164 FROM client WHERE id=?').get(clientId) ?? missing('Cliente');
  const s = shop(db), openCents = creditOpen(db, c.id);
  const bills = db.prepare(`${SELECT} WHERE b.client_id=? AND b.comanda_id IS NOT NULL ORDER BY b.status='open' DESC, b.due_date DESC LIMIT 50`).all(c.id).map(r => view(db, r, { withPayments: true }));
  return { clientId: c.id, name: c.name, phone: c.phone_display ?? '', openCents, limitCents: s.credit_limit_cents, enabled: s.credit_enabled === 1, defaultDays: s.credit_days,
    availableCents: s.credit_limit_cents ? Math.max(0, s.credit_limit_cents - openCents) : null,
    whatsapp: openCents ? whatsappLink(c.phone_e164, chargeText(s.display_name, c.name, openCents)) : null, bills };
}

/** Recebe o fiado no balcão: quita as contas que vencem antes. Dinheiro pode ter troco. */
export function receiveCredit(db, actor, clientId, body) {
  const c = db.prepare('SELECT id, name FROM client WHERE id=?').get(clientId) ?? missing('Cliente');
  if (!METHODS[body?.method]) bad('Escolha a forma de pagamento');
  const amount = cents(body.amountCents, 'Valor');
  let change = 0;
  if (body.method === 'cash' && body.receivedCents != null) {
    if (!Number.isSafeInteger(body.receivedCents) || body.receivedCents < amount) bad('O valor recebido em dinheiro é menor que o pagamento');
    change = body.receivedCents - amount;
  }
  requireOpenSession(db);
  const open = db.prepare("SELECT id, due_date AS dueDate, created_at AS createdAt, amount_cents - paid_cents AS openCents FROM bill WHERE client_id=? AND comanda_id IS NOT NULL AND status='open'").all(c.id);
  let parts; try { parts = allocateOldestFirst(amount, open); } catch (e) { bad(e.message, 'CREDIT_OVERPAID'); }
  for (const p of parts) settle(db, actor, row(db, p.id), { amountCents: p.cents, method: body.method, viaCash: true, paidOn: today() });
  audit(db, c.id, 'CREDIT_RECEIVED', { client: c.name, amountCents: amount, method: body.method, bills: parts.length }, actor.id);
  return { ...clientCredit(db, c.id), received: { amountCents: amount, changeCents: change, bills: parts.length } };
}

/** No fechamento da comanda: cria o fiado. Chamado dentro da mesma transação. */
export function chargeCredit(db, actor, comanda, amountCents, body, authorizeAdmin) {
  const s = shop(db);
  if (s.credit_enabled !== 1) conflict('O fiado está desligado nas Configurações', 'CREDIT_DISABLED');
  if (!comanda.client_id) bad('Fiado só para cliente cadastrado. Escolha o cliente na comanda.', 'CREDIT_NEEDS_CLIENT');
  const client = db.prepare('SELECT id, name, active FROM client WHERE id=?').get(comanda.client_id);
  if (!client || client.active !== 1) bad('Fiado só para cliente cadastrado e ativo', 'CREDIT_NEEDS_CLIENT');
  const openCents = creditOpen(db, client.id);
  if (!creditFits({ openCents, newCents: amountCents, limitCents: s.credit_limit_cents })) {
    const ok = actor.role === 'admin' || (body.adminAuth && authorizeAdmin(body.adminAuth));
    if (!ok) throw new HttpError(403, 'CREDIT_LIMIT', `${client.name} já deve ${formatBRL(openCents)}. Com este fiado passa do limite de ${formatBRL(s.credit_limit_cents)}: peça a senha do administrador.`,
      { openCents, limitCents: s.credit_limit_cents });
    audit(db, comanda.id, 'CREDIT_OVER_LIMIT', { client: client.name, openCents, newCents: amountCents, limitCents: s.credit_limit_cents }, actor.id);
  }
  const due = body.creditDueDate === undefined || body.creditDueDate === null ? addDays(today(), s.credit_days) : day(body.creditDueDate, 'Vencimento do fiado');
  if (due < today()) bad('O vencimento do fiado não pode ser no passado');
  const id = randomUUID();
  db.prepare(`INSERT INTO bill(id,kind,description,category,counterparty,client_id,comanda_id,amount_cents,due_date,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, 'receivable', `Fiado da comanda nº ${comanda.number}`, 'Fiado', client.name, client.id, comanda.id, amountCents, due, actor.id, iso());
  audit(db, id, 'CREDIT_CHARGED', { client: client.name, comanda: comanda.number, amountCents, dueDate: due }, actor.id);
  return id;
}

/** No estorno da comanda: o que já foi pago do fiado volta pelo caixa e o resto é cancelado. */
export function refundCredit(db, actor, comanda, reason, session) {
  const b = db.prepare("SELECT * FROM bill WHERE comanda_id=? AND status <> 'cancelled'").get(comanda.id);
  if (!b) return;
  const paid = db.prepare('SELECT method, cash_session_id IS NOT NULL AS via, SUM(amount_cents) AS cents FROM bill_payment WHERE bill_id=? GROUP BY method, via').all(b.id);
  for (const p of paid.filter(p => p.cents > 0)) {
    if (p.via) movement(db, session, actor, { kind: 'refund', method: p.method, amountCents: -p.cents, comandaId: comanda.id, billId: b.id, reason: `Fiado devolvido: ${reason}` });
    db.prepare('INSERT INTO bill_payment(id,bill_id,amount_cents,method,cash_session_id,paid_on,created_by,created_at) VALUES(?,?,?,?,?,?,?,?)')
      .run(randomUUID(), b.id, -p.cents, p.method, p.via ? session.id : null, today(), actor.id, iso());
  }
  db.prepare("UPDATE bill SET status='cancelled', paid_cents=0, cancelled_by=?, cancelled_at=?, cancel_reason=?, revision=revision+1 WHERE id=?")
    .run(actor.id, iso(), `Comanda estornada: ${reason}`, b.id);
}

export const creditOfComanda = (db, comandaId) => {
  const b = db.prepare('SELECT id, amount_cents, paid_cents, due_date, status FROM bill WHERE comanda_id=?').get(comandaId);
  return b ? { billId: b.id, amountCents: b.amount_cents, paidCents: b.paid_cents, dueDate: b.due_date, status: b.status } : null;
};
