/**
 * Estoque (RN-24 a RN-26). Funções puras: saldo = soma dos movimentos; custo médio ponderado na entrada.
 */

/** RN-26: custo médio ponderado depois de uma entrada. Saldo zero ou negativo assume o custo da entrada. */
export function weightedCost({ balance, costCents, qty, unitCostCents }) {
  for (const [v, n] of [[qty, 'Quantidade'], [unitCostCents, 'Custo']]) if (!Number.isSafeInteger(v) || v < 0) throw new RangeError(`${n} inválido`);
  if (qty === 0) throw new RangeError('Quantidade inválida');
  if (balance <= 0) return unitCostCents;
  return Math.floor((balance * costCents + qty * unitCostCents) / (balance + qty) + 0.5);
}

/** Situação do saldo para a tela: zerado, abaixo do mínimo ou ok. */
export function stockStatus(balance, minStock) {
  if (balance <= 0) return 'empty';
  if (minStock > 0 && balance <= minStock) return 'low';
  return 'ok';
}

/** Soma do fechamento de comissão (RN-19): comissões + gorjetas + vales/ajustes (com sinal) = a pagar. */
export function payoutTotals({ items = [], tips = [], ledger = [] }) {
  const sum = (list, k) => list.reduce((t, x) => t + x[k], 0);
  const commissionCents = sum(items, 'commissionCents'), tipsCents = sum(tips, 'tipCents'), ledgerCents = sum(ledger, 'amountCents');
  return { commissionCents, tipsCents, ledgerCents, netCents: commissionCents + tipsCents + ledgerCents };
}
