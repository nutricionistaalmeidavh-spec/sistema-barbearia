import test from 'node:test';
import assert from 'node:assert/strict';
import { weightedCost, stockStatus, payoutTotals } from '../src/stock.mjs';

test('custo médio ponderado na entrada', () => {
  assert.equal(weightedCost({ balance: 10, costCents: 1800, qty: 10, unitCostCents: 2000 }), 1900);
  assert.equal(weightedCost({ balance: 3, costCents: 1000, qty: 1, unitCostCents: 1001 }), 1000, 'arredonda meio para cima no fim');
  assert.equal(weightedCost({ balance: 0, costCents: 1800, qty: 5, unitCostCents: 2100 }), 2100, 'saldo zerado assume o custo novo');
  assert.equal(weightedCost({ balance: -2, costCents: 1800, qty: 5, unitCostCents: 2100 }), 2100, 'saldo negativo também');
  assert.throws(() => weightedCost({ balance: 1, costCents: 1, qty: 0, unitCostCents: 1 }), RangeError);
});

test('situação do estoque', () => {
  assert.equal(stockStatus(0, 5), 'empty');
  assert.equal(stockStatus(-1, 0), 'empty');
  assert.equal(stockStatus(5, 5), 'low');
  assert.equal(stockStatus(6, 5), 'ok');
  assert.equal(stockStatus(1, 0), 'ok');
});

test('fechamento de comissão: comissões + gorjetas − vales', () => {
  const t = payoutTotals({ items: [{ commissionCents: 1823 }, { commissionCents: 359 }], tips: [{ tipCents: 1000 }], ledger: [{ amountCents: -5000 }, { amountCents: 200 }] });
  assert.deepEqual(t, { commissionCents: 2182, tipsCents: 1000, ledgerCents: -4800, netCents: -1618 });
});
