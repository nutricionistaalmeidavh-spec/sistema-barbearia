/**
 * Recibo não fiscal e conferência da comanda para impressora térmica (58 ou 80 mm).
 * Só texto em colunas fixas: a mesma saída serve para a impressão pelo Windows e para a prévia na tela.
 * 58 mm = 32 colunas, 80 mm = 48 colunas (fonte padrão das térmicas).
 */
import { formatBRL } from './money.mjs';

export const COLUMNS = { 58: 32, 80: 48 };
const money = c => formatBRL(c).replace(/ /g, ' ');

/** Quebra o texto em linhas de até `width` colunas, sem cortar palavras quando dá. */
export function wrap(text, width) {
  const out = [];
  for (const para of String(text ?? '').split(/\r?\n/)) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (word.length > width) {
        if (line) out.push(line);
        let i = 0;
        for (; i + width < word.length; i += width) out.push(word.slice(i, i + width));
        line = word.slice(i);
        continue;
      }
      if (!line) line = word;
      else if (line.length + 1 + word.length <= width) line += ' ' + word;
      else { out.push(line); line = word; }
    }
    out.push(line);
  }
  return out;
}
export const center = (text, width) => wrap(text, width).map(l => ' '.repeat(Math.floor((width - l.length) / 2)) + l);
/** Texto à esquerda e valor à direita na mesma linha; se não couber, o valor desce. */
export function pair(left, right, width) {
  const l = String(left), r = String(right);
  if (l.length + 1 + r.length <= width) return [l + ' '.repeat(width - l.length - r.length) + r];
  const lines = wrap(l, width);
  const last = lines.at(-1);
  if (last.length + 1 + r.length <= width) lines[lines.length - 1] = last + ' '.repeat(width - last.length - r.length) + r;
  else lines.push(' '.repeat(Math.max(0, width - r.length)) + r);
  return lines;
}

const fmtDate = (iso, timeZone) => iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', ...(timeZone ? { timeZone } : {}) }).replace(',', '') : '';
const fmtDay = day => day ? day.split('-').reverse().join('/') : '';

/**
 * Linhas do recibo. `comanda` no formato da API (getComanda); `shop`: { name, phone, header, footer };
 * `paperMm`: 58 ou 80. Comanda aberta sai como "conferência" (pré-conta), sem pagamentos.
 */
export function receiptLines(comanda, shop, { paperMm = 80, timeZone, copy = false } = {}) {
  const W = COLUMNS[paperMm];
  if (!W) throw new RangeError('Papel deve ser de 58 ou 80 mm');
  const rule = '-'.repeat(W), out = [];
  const push = (...ls) => out.push(...ls.flat());
  push(center(shop.name || 'Barbearia', W));
  if (shop.header) push(center(shop.header, W));
  if (shop.phone) push(center(shop.phone, W));
  push(rule);
  const open = comanda.status === 'open';
  push(center(open ? 'CONFERÊNCIA DA COMANDA' : comanda.status === 'refunded' ? 'COMANDA ESTORNADA' : comanda.status === 'cancelled' ? 'COMANDA CANCELADA' : 'RECIBO', W));
  push(center('Não é documento fiscal', W));
  if (copy) push(center('2ª via', W));
  push(rule);
  push(pair(`Comanda nº ${comanda.number}`, fmtDate(open ? comanda.openedAt : comanda.closedAt ?? comanda.openedAt, timeZone), W));
  push(wrap(`Cliente: ${comanda.clientName}`, W));
  push(rule);
  for (const it of comanda.items) {
    push(wrap(it.name, W));
    const who = it.barberName ? (it.kind === 'service' ? it.barberName : `vend. ${it.barberName}`) : '';
    push(pair(`  ${it.qty} x ${money(it.unitCents)}${who ? ' · ' + who : ''}`, money(it.grossCents), W));
  }
  push(rule);
  push(pair('Subtotal', money(comanda.subtotalCents), W));
  if (comanda.discountCents) push(pair(comanda.discount?.kind === 'pct' && comanda.discount.value ? `Desconto (${(comanda.discount.value / 100).toLocaleString('pt-BR')}%)` : 'Desconto', '-' + money(comanda.discountCents), W));
  push(pair('Total', money(comanda.totalCents), W));
  if (comanda.tipCents) push(pair('Gorjeta', money(comanda.tipCents), W));
  push(pair('TOTAL A PAGAR', money(comanda.dueCents), W));
  if (!open && comanda.payments?.length) {
    push(rule);
    for (const p of comanda.payments) {
      const label = p.method === 'account' && comanda.credit?.dueDate ? `${p.label} (vence ${fmtDay(comanda.credit.dueDate)})` : p.label;
      push(pair(label, money(p.amountCents), W));
      if (p.changeCents) push(pair('  Recebido', money(p.receivedCents), W), pair('  Troco', money(p.changeCents), W));
    }
  }
  if (comanda.status === 'refunded' && comanda.refundReason) push(rule, wrap(`Estorno: ${comanda.refundReason}`, W));
  push(rule);
  if (open) push(center('Confira os itens antes de pagar.', W));
  if (shop.footer) push(center(shop.footer, W));
  return out;
}
