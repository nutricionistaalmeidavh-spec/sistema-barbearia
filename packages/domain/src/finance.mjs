/**
 * Contas a pagar e a receber e fiado: contas puras, sem banco e sem relógio.
 * Datas sempre "AAAA-MM-DD" (dia local da barbearia); dinheiro em centavos.
 */
import { assertCents } from './money.mjs';

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
export function isDay(s) {
  const m = DAY.exec(s ?? '');
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
const toDay = d => d.toISOString().slice(0, 10);
const parse = s => { if (!isDay(s)) throw new RangeError('Data inválida'); const [y, m, d] = s.split('-').map(Number); return { y, m, d }; };

export function addDays(day, n) { const { y, m, d } = parse(day); return toDay(new Date(Date.UTC(y, m - 1, d + n))); }

/** Mesmo dia em outro mês; se o mês for mais curto, cai no último dia (31/01 + 1 mês = 28/02). */
export function addMonths(day, n) {
  const { y, m, d } = parse(day);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return toDay(new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))));
}

export function daysBetween(from, to) {
  const a = parse(from), b = parse(to);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 864e5);
}

/** Situação de uma conta em relação a hoje: vencida, vence hoje, vence em até 7 dias, em dia, paga ou cancelada. */
export function billSituation({ status, dueDate }, today) {
  if (status === 'paid') return 'paid';
  if (status === 'cancelled') return 'cancelled';
  const diff = daysBetween(today, dueDate);
  return diff < 0 ? 'overdue' : diff === 0 ? 'today' : diff <= 7 ? 'soon' : 'open';
}

/**
 * Recebimento do fiado: o valor quita primeiro as contas que vencem antes (e, no empate, as mais antigas).
 * bills: [{ id, dueDate, createdAt, openCents }] -> [{ id, cents }]
 */
export function allocateOldestFirst(amountCents, bills) {
  assertCents(amountCents, 'Valor');
  if (amountCents === 0) throw new RangeError('Informe o valor');
  const open = bills.filter(b => b.openCents > 0)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || String(a.createdAt).localeCompare(String(b.createdAt)));
  const total = open.reduce((t, b) => t + b.openCents, 0);
  if (amountCents > total) throw new RangeError(`O valor passa do que o cliente deve (${(total / 100).toFixed(2).replace('.', ',')} reais)`);
  let left = amountCents;
  const out = [];
  for (const b of open) {
    if (left === 0) break;
    const cents = Math.min(left, b.openCents);
    out.push({ id: b.id, cents });
    left -= cents;
  }
  return out;
}

/** Fiado novo cabe no limite? limit 0 = sem limite. */
export function creditFits({ openCents, newCents, limitCents }) {
  return limitCents === 0 || openCents + newCents <= limitCents;
}
