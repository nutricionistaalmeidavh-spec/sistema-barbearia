import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSlot, freeSlots, blocksForDay, weekdayOf, canMove, editable } from '../src/agenda.mjs';

const day = [{ start: 540, end: 720 }, { start: 780, end: 1140 }]; // 9-12 e 13-19

test('horário livre, fora da jornada, bloqueado e sobreposto', () => {
  assert.deepEqual(checkSlot({ start: 540, end: 570, day }), []);
  assert.equal(checkSlot({ start: 700, end: 730, day })[0].code, 'OUTSIDE_SCHEDULE', 'atravessa o almoço');
  assert.equal(checkSlot({ start: 600, end: 630, day: [] })[0].message, 'O barbeiro não trabalha neste dia');
  assert.equal(checkSlot({ start: 600, end: 630, day, blocks: [{ start: 600, end: 660, reason: 'Médico' }] })[0].code, 'TIME_OFF');
  const busy = [{ start: 600, end: 630, label: 'João' }];
  assert.equal(checkSlot({ start: 615, end: 645, day, busy })[0].code, 'OVERLAP');
  assert.deepEqual(checkSlot({ start: 630, end: 660, day, busy }), [], 'encosta sem sobrepor');
  assert.equal(checkSlot({ start: 630, end: 660, day, busy, buffer: 5 })[0].code, 'OVERLAP', 'respeita a limpeza');
});

test('próximos horários livres', () => {
  const busy = [{ start: 540, end: 600 }];
  assert.deepEqual(freeSlots({ duration: 30, day, busy, step: 30 }).slice(0, 3), [600, 630, 660]);
  assert.deepEqual(freeSlots({ duration: 30, day, busy, step: 30, from: 1115 }), []);
  assert.equal(freeSlots({ duration: 30, day, step: 30 }).includes(690), true);
  assert.equal(freeSlots({ duration: 60, day, step: 30 }).includes(690), false);
});

test('bloqueios recortados por dia e dia da semana', () => {
  const list = [{ startsAt: '2026-12-24T13:00', endsAt: '2026-12-26T00:00', reason: 'Natal' }];
  assert.deepEqual(blocksForDay('2026-12-24', list), [{ start: 780, end: 1440, reason: 'Natal' }]);
  assert.deepEqual(blocksForDay('2026-12-25', list), [{ start: 0, end: 1440, reason: 'Natal' }]);
  assert.deepEqual(blocksForDay('2026-12-26', list), []);
  assert.equal(weekdayOf('2026-11-28'), 6);
});

test('mudanças de situação permitidas', () => {
  assert.equal(canMove('scheduled', 'arrived'), true);
  assert.equal(canMove('done', 'cancelled'), false);
  assert.equal(canMove('cancelled', 'scheduled'), false);
  assert.equal(editable('in_service'), false);
});
