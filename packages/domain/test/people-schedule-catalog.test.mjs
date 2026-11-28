import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhoneBR, whatsappLink, searchKey, tidyName, validBirthdate } from '../src/people.mjs';
import { validateWeek, hhmmToMin, minToHHMM, weeklyMinutes, DEFAULT_WEEK } from '../src/schedule.mjs';
import { effectiveService, totalDuration, commissionRule, commissionCents, comboSavings } from '../src/catalog.mjs';

test('telefone brasileiro em vários formatos', () => {
  for (const s of ['(31) 98888-0000', '31988880000', '+55 31 98888 0000', '0055 31 98888-0000', '031 98888 0000'])
    assert.deepEqual(normalizePhoneBR(s), { e164: '+5531988880000', display: '(31) 98888-0000', mobile: true }, s);
  assert.equal(normalizePhoneBR('(31) 3222-1000').display, '(31) 3222-1000');
  for (const s of ['123', '(31) 88888-0000', '(01) 98888-0000', '', null, '(31) 1222-1000']) assert.equal(normalizePhoneBR(s), null, String(s));
  assert.equal(whatsappLink('+5531988880000', 'Olá, João!'), 'https://wa.me/5531988880000?text=Ol%C3%A1%2C%20Jo%C3%A3o!');
  assert.equal(whatsappLink('abc'), null);
});

test('nomes: busca sem acento e capitalização', () => {
  assert.equal(searchKey('  José  da SILVA '), 'jose da silva');
  assert.equal(tidyName('joão  da silva'), 'João da Silva');
  assert.equal(validBirthdate('1990-02-30'), null);
  assert.equal(validBirthdate('1990-02-28'), '1990-02-28');
  assert.equal(validBirthdate('2999-01-01'), null);
});

test('jornada semanal: ordena, valida e soma', () => {
  assert.equal(hhmmToMin('09:30'), 570);
  assert.equal(minToHHMM(1140), '19:00');
  assert.equal(hhmmToMin('25:00'), null);
  const w = validateWeek([{ weekday: 1, start: 780, end: 1140 }, { weekday: 1, start: 540, end: 720 }]);
  assert.equal(w[0].start, 540);
  assert.equal(weeklyMinutes(DEFAULT_WEEK), 5 * 9 * 60);
  assert.throws(() => validateWeek([{ weekday: 1, start: 540, end: 720 }, { weekday: 1, start: 700, end: 800 }]), /sobrepõem/);
  assert.throws(() => validateWeek([{ weekday: 2, start: 600, end: 600 }]), /fim/);
  assert.throws(() => validateWeek([{ weekday: 7, start: 0, end: 60 }]), /Dia/);
  assert.throws(() => validateWeek([{ weekday: 1, start: 541, end: 600 }]), /5 minutos/);
});

test('serviço efetivo e prioridade da comissão', () => {
  const corte = { id: 's1', priceCents: 4500, durationMin: 30, commissionBp: 4000 };
  assert.deepEqual(effectiveService(corte, { priceCents: 5500 }), { serviceId: 's1', priceCents: 5500, durationMin: 30 });
  assert.equal(totalDuration([{ durationMin: 30 }, { durationMin: 20 }]), 50);
  assert.equal(commissionRule({ service: corte, barber: { commissionBp: 5000 } }).source, 'serviço');
  assert.equal(commissionRule({ override: { commissionBp: 6000 }, service: corte }).bp, 6000);
  assert.equal(commissionRule({ service: { }, barber: { commissionBp: 5000 } }).source, 'barbeiro');
  assert.equal(commissionRule({ shopDefaultBp: 3000 }).bp, 3000);
  const fixed = commissionRule({ override: { commissionFixedCents: 2000, commissionBp: 1 } });
  assert.equal(commissionCents(fixed, 1500), 1500, 'fixo nunca passa do valor do item');
  assert.equal(commissionCents({ kind: 'pct', bp: 4000 }, 4500), 1800);
  assert.deepEqual(comboSavings(6000, [{ priceCents: 4500 }, { priceCents: 3000 }]), { fullCents: 7500, savingsCents: 1500 });
});
