import test from 'node:test';
import assert from 'node:assert/strict';
import { receiptLines, wrap, pair, COLUMNS } from '../src/receipt.mjs';
import { addMonths, addDays, billSituation, allocateOldestFirst, creditFits, isDay } from '../src/finance.mjs';
import { upcomingBirthdays, birthdaysOfMonth, birthdayIn, fillMessage } from '../src/people.mjs';
import { settlePayments, expectedByMethod } from '../src/comanda.mjs';

const shop = { name: 'Barbearia Navalha de Ouro', phone: '(31) 3333-0000', header: 'Rua das Flores, 120 - Centro', footer: 'Obrigado pela preferência!' };
const comanda = {
  number: 42, status: 'closed', clientName: 'João Pedro de Albuquerque Figueiredo', openedAt: '2026-12-04T13:00:00.000Z', closedAt: '2026-12-04T13:40:00.000Z',
  items: [
    { kind: 'service', name: 'Corte degradê navalhado com desenho e acabamento na tesoura', qty: 1, unitCents: 4500, grossCents: 4500, barberName: 'Rafael' },
    { kind: 'product', name: 'Pomada modeladora', qty: 2, unitCents: 3990, grossCents: 7980, barberName: 'Rafael' },
  ],
  subtotalCents: 12480, discount: { kind: 'pct', value: 1000 }, discountCents: 1248, totalCents: 11232, tipCents: 1000, dueCents: 12232,
  payments: [{ method: 'cash', label: 'Dinheiro', amountCents: 5000, receivedCents: 10000, changeCents: 5000 }, { method: 'account', label: 'Fiado', amountCents: 7232 }],
  credit: { dueDate: '2027-01-03' },
};

test('recibo cabe na largura do papel (58 e 80 mm) e traz totais, troco e vencimento do fiado', () => {
  for (const mm of [58, 80]) {
    const lines = receiptLines(comanda, shop, { paperMm: mm, timeZone: 'America/Sao_Paulo' });
    assert.ok(lines.every(l => l.length <= COLUMNS[mm]), `alguma linha passou de ${COLUMNS[mm]} colunas em ${mm} mm`);
    const text = lines.join('\n');
    assert.match(text, /RECIBO/);
    assert.match(text, /Não é documento fiscal/);
    assert.match(text, /Comanda nº 42/);
    assert.match(text, /04\/12\/2026 10:40/, 'hora local da barbearia, sem vírgula');
    assert.match(text, /Desconto \(10%\)\s+-R\$ 12,48/);
    assert.match(text, /TOTAL A PAGAR\s+R\$ 122,32/);
    assert.match(text, /Troco\s+R\$ 50,00/);
    assert.match(text, /Fiado \(vence 03\/01\/2027\)/);
    assert.match(text, /Obrigado pela preferência!/);
  }
});

test('comanda aberta sai como conferência, sem pagamentos; 2ª via é marcada', () => {
  const open = receiptLines({ ...comanda, status: 'open', payments: [] }, shop, { paperMm: 58 }).join('\n');
  assert.match(open, /CONFERÊNCIA DA COMANDA/);
  assert.doesNotMatch(open, /Dinheiro/);
  assert.match(open, /Confira os itens/);
  assert.match(receiptLines(comanda, shop, { copy: true }).join('\n'), /2ª via/);
  assert.throws(() => receiptLines(comanda, shop, { paperMm: 76 }), /58 ou 80/);
});

test('quebra de texto e valor alinhado à direita', () => {
  assert.deepEqual(wrap('um dois três', 7), ['um dois', 'três']);
  assert.deepEqual(wrap('abcdefghij', 4), ['abcd', 'efgh', 'ij']);
  assert.deepEqual(pair('Total', 'R$ 1,00', 16), ['Total    R$ 1,00']);
  const long = pair('Uma descrição bem comprida', 'R$ 10,00', 16);
  assert.ok(long.every(l => l.length <= 16));
  assert.ok(long.at(-1).endsWith('R$ 10,00'));
});

test('datas das contas: mês mais curto, ano bissexto e situação', () => {
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2026-12-10', 2), '2027-02-10');
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(isDay('2026-02-30'), false);
  const t = '2026-12-04';
  assert.equal(billSituation({ status: 'open', dueDate: '2026-12-03' }, t), 'overdue');
  assert.equal(billSituation({ status: 'open', dueDate: t }, t), 'today');
  assert.equal(billSituation({ status: 'open', dueDate: '2026-12-11' }, t), 'soon');
  assert.equal(billSituation({ status: 'open', dueDate: '2026-12-12' }, t), 'open');
  assert.equal(billSituation({ status: 'paid', dueDate: '2026-12-01' }, t), 'paid');
});

test('recebimento do fiado quita primeiro o que vence antes e não aceita valor maior que a dívida', () => {
  const bills = [{ id: 'b', dueDate: '2026-12-20', createdAt: '2', openCents: 3000 }, { id: 'a', dueDate: '2026-12-10', createdAt: '1', openCents: 2000 }, { id: 'c', dueDate: '2026-12-20', createdAt: '3', openCents: 1000 }];
  assert.deepEqual(allocateOldestFirst(4500, bills), [{ id: 'a', cents: 2000 }, { id: 'b', cents: 2500 }]);
  assert.deepEqual(allocateOldestFirst(6000, bills).map(p => p.cents), [2000, 3000, 1000]);
  assert.throws(() => allocateOldestFirst(6001, bills), /passa do que o cliente deve/);
  assert.throws(() => allocateOldestFirst(0, bills), /Informe o valor/);
  assert.equal(creditFits({ openCents: 9000, newCents: 1000, limitCents: 10000 }), true);
  assert.equal(creditFits({ openCents: 9000, newCents: 1001, limitCents: 10000 }), false);
  assert.equal(creditFits({ openCents: 1e9, newCents: 1, limitCents: 0 }), true, 'limite 0 = sem limite');
});

test('fiado é forma de pagamento da comanda, uma vez só, e nunca conta como dinheiro no caixa', () => {
  const p = settlePayments(5000, [{ method: 'pix', amountCents: 2000 }, { method: 'account', amountCents: 3000 }]);
  assert.equal(p[1].method, 'account');
  assert.throws(() => settlePayments(5000, [{ method: 'account', amountCents: 2000 }, { method: 'account', amountCents: 3000 }]), /uma vez só/);
  assert.equal(expectedByMethod([{ method: 'pix', amountCents: 2000 }]).account, undefined);
});

test('aniversariantes: virada do ano, 29 de fevereiro e mensagem pronta', () => {
  const clients = [{ name: 'Ana', birthdate: '1990-01-02' }, { name: 'Bruno', birthdate: '1985-12-30' }, { name: 'Caio', birthdate: '2000-02-29' }, { name: 'Davi', birthdate: '1999-12-25' }];
  const next = upcomingBirthdays(clients, '2026-12-30', 7);
  assert.deepEqual(next.map(c => [c.name, c.inDays, c.age]), [['Bruno', 0, 41], ['Ana', 3, 37]]);
  assert.equal(birthdayIn('2000-02-29', 2027), '2027-02-28');
  assert.equal(birthdayIn('2000-02-29', 2028), '2028-02-29');
  assert.deepEqual(birthdaysOfMonth(clients, 12, 2026).map(c => c.name), ['Davi', 'Bruno']);
  assert.deepEqual(upcomingBirthdays(clients, '2027-02-28', 0).map(c => c.name), ['Caio']);
  assert.equal(fillMessage('Parabéns, {nome}! Abraço da {barbearia}.', { name: 'João Pedro Silva', shop: 'Navalha de Ouro' }), 'Parabéns, João! Abraço da Navalha de Ouro.');
});
