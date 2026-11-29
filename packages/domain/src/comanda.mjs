/**
 * Comanda e caixa (RN-08 a RN-23): contas em centavos, sem relógio e sem banco.
 */
import { assertCents, allocate } from './money.mjs';
import { commissionRule, commissionCents } from './catalog.mjs';

export const METHODS = { cash: 'Dinheiro', pix: 'Pix', debit: 'Débito', credit: 'Crédito', other: 'Outro' };
/** Formas de pagamento da comanda: as do caixa mais o fiado (conta a receber do cliente, não entra no caixa). */
export const PAY_METHODS = { ...METHODS, account: 'Fiado' };

/**
 * Totais da comanda. O desconto da comanda (em % ou R$) é rateado entre os itens (RN-16).
 * items: [{ unitCents, qty }]; discount: { kind: 'pct' | 'cents', value } (pct em pontos-base: 1000 = 10%)
 */
export function computeTotals(items, discount = { kind: 'cents', value: 0 }) {
  const gross = items.map(i => { assertCents(i.unitCents, 'Preço'); if (!Number.isInteger(i.qty) || i.qty < 1 || i.qty > 999) throw new RangeError('Quantidade inválida'); return i.unitCents * i.qty; });
  const subtotal = gross.reduce((a, b) => a + b, 0);
  let discountCents = 0;
  if (discount?.kind === 'pct') {
    if (!Number.isInteger(discount.value) || discount.value < 0 || discount.value > 10000) throw new RangeError('Desconto deve estar entre 0% e 100%');
    discountCents = Math.floor((subtotal * discount.value + 5000) / 10000);
  } else if (discount?.kind === 'cents' || discount === undefined || discount === null) {
    discountCents = assertCents(discount?.value ?? 0, 'Desconto');
  } else throw new RangeError('Tipo de desconto inválido');
  if (discountCents > subtotal) throw new RangeError('O desconto não pode ser maior que o total');
  const shares = gross.length ? allocate(discountCents, gross) : [];
  const lines = gross.map((g, i) => ({ grossCents: g, discountCents: shares[i], netCents: g - shares[i] }));
  return { lines, subtotalCents: subtotal, discountCents, totalCents: subtotal - discountCents,
    discountPct: subtotal ? Math.round(discountCents / subtotal * 10000) / 100 : 0 };
}

/**
 * Pagamentos (RN-10): a soma tem de bater com o devido (total + gorjeta).
 * No dinheiro, o recebido pode ser maior; o sistema calcula o troco. Só um pagamento em dinheiro dá troco.
 */
export function settlePayments(dueCents, payments) {
  assertCents(dueCents, 'Total');
  if (!Array.isArray(payments) || payments.length === 0 || payments.length > 6) throw new RangeError('Informe de 1 a 6 pagamentos');
  const out = payments.map(p => {
    if (!PAY_METHODS[p?.method]) throw new RangeError('Forma de pagamento inválida');
    assertCents(p.amountCents, 'Valor do pagamento');
    if (p.amountCents === 0) throw new RangeError('Pagamento sem valor');
    let received = p.amountCents, change = 0;
    if (p.method === 'cash' && p.receivedCents != null) {
      assertCents(p.receivedCents, 'Valor recebido');
      if (p.receivedCents < p.amountCents) throw new RangeError('O valor recebido em dinheiro é menor que o pagamento');
      received = p.receivedCents; change = received - p.amountCents;
    }
    return { method: p.method, amountCents: p.amountCents, receivedCents: received, changeCents: change };
  });
  if (out.filter(p => p.method === 'account').length > 1) throw new RangeError('Use o fiado uma vez só por comanda');
  const paid = out.reduce((s, p) => s + p.amountCents, 0);
  if (paid !== dueCents) throw new RangeError(paid < dueCents ? `Faltam ${(dueCents - paid) / 100} reais para fechar` : 'Os pagamentos passam do total');
  return out;
}

/** Comissão de cada item na hora de fechar (RN-15/16), sobre o valor líquido do item. */
export function itemCommission({ override, service, barber, shopDefaultBp, netCents }) {
  const rule = commissionRule({ override, service, barber, shopDefaultBp });
  return { ...rule, cents: commissionCents(rule, netCents) };
}

/**
 * Esperado no caixa por forma de pagamento (RN-21/22).
 * movements: [{ kind: 'opening'|'sale'|'refund'|'supply'|'withdrawal', method, amountCents (com sinal) }]
 */
export function expectedByMethod(movements) {
  const out = Object.fromEntries(Object.keys(METHODS).map(m => [m, 0]));
  for (const m of movements) out[m.method] = (out[m.method] ?? 0) + m.amountCents;
  return out;
}
