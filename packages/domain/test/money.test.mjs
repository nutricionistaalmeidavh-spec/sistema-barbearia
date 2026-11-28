import test from 'node:test';
import assert from 'node:assert/strict';
import { percentOf, allocate, formatBRL, parseBRL } from '../src/money.mjs';

test('percentual arredonda meio para cima', () => {
  assert.equal(percentOf(4500, 40), 1800);
  assert.equal(percentOf(3333, 50), 1667);
  assert.equal(percentOf(1000, 12.5), 125);
  assert.equal(percentOf(0, 40), 0);
  assert.throws(() => percentOf(100, 101));
  assert.throws(() => percentOf(10.5, 10));
});

test('rateio soma exatamente o total e respeita a proporção', () => {
  const parts = allocate(1000, [4500, 2500, 3000]);
  assert.deepEqual(parts, [450, 250, 300]);
  const odd = allocate(100, [300, 300, 300]);
  assert.equal(odd.reduce((a, b) => a + b, 0), 100);
  assert.deepEqual(odd, [34, 33, 33]);
  assert.deepEqual(allocate(0, [0, 0]), [0, 0]);
  assert.throws(() => allocate(10, [0, 0]));
  assert.throws(() => allocate(500, [100, 100]));
});

test('formata e lê reais', () => {
  assert.equal(formatBRL(123456).replace(/\s/g, ' '), 'R$ 1.234,56');
  assert.equal(parseBRL('1.234,56'), 123456);
  assert.equal(parseBRL('R$ 45,00'), 4500);
  assert.equal(parseBRL('12.5'), 1250);
  assert.equal(parseBRL('45'), 4500);
  assert.equal(parseBRL('abc'), null);
  assert.equal(parseBRL('1,2,3'), null);
});
