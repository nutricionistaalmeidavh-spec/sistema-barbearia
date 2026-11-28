import test from 'node:test';
import assert from 'node:assert/strict';
import { computeTotals, settlePayments, itemCommission, expectedByMethod } from '../src/comanda.mjs';

test('desconto da comanda rateado entre os itens', () => {
  const t = computeTotals([{ unitCents: 4500, qty: 1 }, { unitCents: 3500, qty: 1 }, { unitCents: 3990, qty: 2 }], { kind: 'pct', value: 1000 });
  assert.equal(t.subtotalCents, 15980);
  assert.equal(t.discountCents, 1598);
  assert.equal(t.totalCents, 14382);
  assert.equal(t.lines.reduce((s, l) => s + l.discountCents, 0), 1598, 'o rateio soma exatamente o desconto');
  assert.deepEqual(t.lines.map(l => l.netCents), [4050, 3150, 7182]);
  assert.equal(computeTotals([{ unitCents: 1000, qty: 1 }], { kind: 'cents', value: 333 }).totalCents, 667);
  assert.throws(() => computeTotals([{ unitCents: 1000, qty: 1 }], { kind: 'cents', value: 1001 }), /maior que o total/);
  assert.equal(computeTotals([]).totalCents, 0);
});

test('pagamento dividido e troco', () => {
  const p = settlePayments(9000, [{ method: 'pix', amountCents: 5000 }, { method: 'cash', amountCents: 4000, receivedCents: 5000 }]);
  assert.equal(p[1].changeCents, 1000);
  assert.throws(() => settlePayments(9000, [{ method: 'pix', amountCents: 5000 }]), /Faltam 40 reais/);
  assert.throws(() => settlePayments(9000, [{ method: 'cash', amountCents: 9000, receivedCents: 5000 }]), /menor/);
  assert.throws(() => settlePayments(9000, [{ method: 'cheque', amountCents: 9000 }]), /Forma/);
});

test('comissão sobre o líquido, com a prioridade das regras', () => {
  assert.deepEqual(itemCommission({ service: { commissionBp: 5000 }, barber: { commissionBp: 4000 }, shopDefaultBp: 4000, netCents: 4050 }),
    { kind: 'pct', bp: 5000, source: 'serviço', cents: 2025 });
  assert.equal(itemCommission({ override: { commissionFixedCents: 2000 }, netCents: 1500 }).cents, 1500, 'fixo não passa do valor do item');
});

test('esperado no caixa por forma de pagamento', () => {
  const e = expectedByMethod([{ method: 'cash', amountCents: 10000 }, { method: 'cash', amountCents: 4000 }, { method: 'cash', amountCents: -3000 }, { method: 'pix', amountCents: 5000 }]);
  assert.equal(e.cash, 11000); assert.equal(e.pix, 5000); assert.equal(e.credit, 0);
});
