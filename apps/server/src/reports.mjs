/**
 * Painel do dia e relatórios por período. Faturamento = comandas fechadas (estornadas saem), sem gorjeta (RN-18).
 * Datas agrupadas pelo dia local da barbearia.
 */
import { bad } from './http-errors.mjs';
import { clockNow, localDay, dayBounds } from './clock.mjs';
import { listStock } from './stock.mjs';
import { currentCash } from './cash.mjs';
import { billsSummary, creditList } from './finance.mjs';
import { birthdays } from './clients.mjs';
import { PAY_METHODS as METHODS } from '../../../packages/domain/src/comanda.mjs';

const bounds = (from, to) => { try { return dayBounds(from, to); } catch { bad('Período inválido'); } };
const sumBy = (list, key, val) => {
  const m = new Map();
  for (const x of list) { const k = key(x); m.set(k, (m.get(k) ?? 0) + val(x)); }
  return m;
};

function periodData(db, from, to) {
  const [a, b] = bounds(from, to);
  const comandas = db.prepare(`SELECT id, number, status, client_name, subtotal_cents, discount_cents, total_cents, tip_cents, tip_barber_id, closed_at, refunded_at
    FROM comanda WHERE status IN ('closed','refunded') AND closed_at >= ? AND closed_at < ?`).all(a, b);
  const closed = comandas.filter(c => c.status === 'closed');
  const ids = closed.map(c => c.id);
  const inList = ids.length ? `(${ids.map(() => '?').join(',')})` : "('')";
  const items = db.prepare(`SELECT i.*, b.name AS barber_name FROM comanda_item i LEFT JOIN barber b ON b.id=i.barber_id WHERE comanda_id IN ${inList}`).all(...ids);
  const payments = db.prepare(`SELECT method, amount_cents FROM comanda_payment WHERE comanda_id IN ${inList}`).all(...ids);
  return { comandas, closed, items, payments };
}

export function report(db, { from, to }) {
  if (!from || !to || from > to) bad('Escolha o período');
  const { comandas, closed, items, payments } = periodData(db, from, to);
  const revenue = closed.reduce((t, c) => t + c.total_cents, 0);
  const refunded = comandas.filter(c => c.status === 'refunded');
  const days = [];
  const byDay = new Map();
  for (const c of closed) { const d = localDay(new Date(c.closed_at)); const r = byDay.get(d) ?? { day: d, comandas: 0, revenueCents: 0, tipsCents: 0 }; r.comandas++; r.revenueCents += c.total_cents; r.tipsCents += c.tip_cents; byDay.set(d, r); }
  for (let d = new Date(from + 'T12:00:00'); localDay(d) <= to; d.setDate(d.getDate() + 1)) days.push(byDay.get(localDay(d)) ?? { day: localDay(d), comandas: 0, revenueCents: 0, tipsCents: 0 });
  const barbers = new Map();
  for (const i of items.filter(i => i.barber_id)) {
    const r = barbers.get(i.barber_id) ?? { barberId: i.barber_id, name: i.barber_name, services: 0, products: 0, revenueCents: 0, commissionCents: 0, tipsCents: 0 };
    if (i.kind === 'service') r.services += i.qty; else r.products += i.qty;
    r.revenueCents += i.net_cents; r.commissionCents += i.commission_cents; barbers.set(i.barber_id, r);
  }
  for (const c of closed.filter(c => c.tip_cents > 0)) {
    const r = barbers.get(c.tip_barber_id) ?? { barberId: c.tip_barber_id, name: db.prepare('SELECT name FROM barber WHERE id=?').get(c.tip_barber_id)?.name, services: 0, products: 0, revenueCents: 0, commissionCents: 0, tipsCents: 0 };
    r.tipsCents += c.tip_cents; barbers.set(c.tip_barber_id, r);
  }
  const catalog = new Map();
  for (const i of items) {
    const k = i.kind + ':' + i.ref_id, r = catalog.get(k) ?? { kind: i.kind, refId: i.ref_id, name: i.name, qty: 0, revenueCents: 0 };
    r.qty += i.qty; r.revenueCents += i.net_cents; catalog.set(k, r);
  }
  const methods = sumBy(payments, p => p.method, p => p.amount_cents);
  return {
    from, to,
    totals: { comandas: closed.length, revenueCents: revenue, discountsCents: closed.reduce((t, c) => t + c.discount_cents, 0), tipsCents: closed.reduce((t, c) => t + c.tip_cents, 0),
      averageTicketCents: closed.length ? Math.round(revenue / closed.length) : 0, refunds: refunded.length, refundedCents: refunded.reduce((t, c) => t + c.total_cents, 0),
      servicesCents: items.filter(i => i.kind === 'service').reduce((t, i) => t + i.net_cents, 0), productsCents: items.filter(i => i.kind === 'product').reduce((t, i) => t + i.net_cents, 0),
      commissionCents: items.reduce((t, i) => t + i.commission_cents, 0), creditCents: payments.filter(p => p.method === 'account').reduce((t, p) => t + p.amount_cents, 0) },
    byDay: days,
    byBarber: [...barbers.values()].sort((x, y) => y.revenueCents - x.revenueCents),
    byItem: [...catalog.values()].sort((x, y) => y.revenueCents - x.revenueCents),
    byMethod: Object.keys(METHODS).map(m => ({ method: m, label: METHODS[m], amountCents: methods.get(m) ?? 0 })).filter(m => m.amountCents > 0),
  };
}

/** Painel do dia: o que a recepção e o dono olham ao longo do expediente. */
export function dashboard(db, { day = localDay(clockNow()), role }) {
  const r = report(db, { from: day, to: day });
  const appts = db.prepare(`SELECT a.id, a.start_min, a.end_min, a.status, COALESCE(c.name, a.client_name) AS client, b.name AS barber, b.color
    FROM appointment a JOIN barber b ON b.id=a.barber_id LEFT JOIN client c ON c.id=a.client_id WHERE a.date=? ORDER BY a.start_min`).all(day);
  const now = clockNow(), nowMin = day === localDay(now) ? now.getHours() * 60 + now.getMinutes() : -1;
  const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const count = s => appts.filter(a => s.includes(a.status)).length;
  const cash = currentCash(db);
  const lowStock = listStock(db).filter(p => p.status !== 'ok').map(p => ({ id: p.id, name: p.name, balance: p.balance, minStock: p.minStock, status: p.status }));
  const out = {
    day,
    sales: r.totals,
    byBarber: r.byBarber.map(b => role === 'admin' ? b : { ...b, commissionCents: undefined }),
    byMethod: r.byMethod,
    agenda: {
      total: appts.filter(a => !['cancelled'].includes(a.status)).length, done: count(['done']), inService: count(['in_service', 'arrived']),
      waiting: count(['scheduled', 'confirmed']), noShow: count(['no_show']), cancelled: count(['cancelled']),
      next: appts.filter(a => ['scheduled', 'confirmed', 'arrived'].includes(a.status) && a.end_min > nowMin).slice(0, 6)
        .map(a => ({ id: a.id, start: hhmm(a.start_min), client: a.client, barber: a.barber, color: a.color, status: a.status })),
    },
    cash: cash ? { open: true, cashCents: cash.expected.cash ?? 0, openedAt: cash.openedAt } : { open: false },
    lowStock,
    birthdays: birthdays(db, { days: 0 }).items.slice(0, 8),
    credit: (({ totalCents, overdueCents, items }) => ({ totalCents, overdueCents, clients: items.length }))(creditList(db)),
  };
  if (role === 'admin') {
    out.bills = billsSummary(db);
    out.pendingCommissionCents = db.prepare(`SELECT COALESCE(SUM(i.commission_cents),0) AS n FROM comanda_item i JOIN comanda c ON c.id=i.comanda_id WHERE i.payout_id IS NULL AND c.status='closed'`).get().n;
    out.month = report(db, { from: day.slice(0, 8) + '01', to: day }).totals;
    // Desconto acima do limite e encaixe liberados com motivo, sem a senha do dono.
    out.approvals = db.prepare(`SELECT l.id, l.action, l.payload_json, l.created_at, o.display_name AS by FROM audit_log l LEFT JOIN operator_account o ON o.id=l.actor_id
      WHERE l.action IN ('DISCOUNT_BY_REASON','OVERBOOK_BY_REASON') ORDER BY l.created_at DESC LIMIT 8`).all()
      .map(r => ({ id: r.id, kind: r.action === 'DISCOUNT_BY_REASON' ? 'discount' : 'overbook', at: r.created_at, by: r.by, ...JSON.parse(r.payload_json) }));
  }
  return out;
}
