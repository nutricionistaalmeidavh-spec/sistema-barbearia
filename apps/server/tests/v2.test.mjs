import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../src/server.mjs';
import { openDatabase, migrationFiles } from '../src/db.mjs';

const PASS = 'senha-forte-123';
let seq = 0;
const cid = () => `v2-${++seq}`;

async function boot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-v2-'));
  const clock = { now: new Date(2026, 11, 4, 10, 40) };
  const app = createApp({ dataPath: path.join(dir, 'barbearia.db'), autoBackup: false, now: () => clock.now });
  const origin = await app.listen({ port: 0 });
  const jar = {};
  const raw = async (route, { method = 'GET', body, as = 'dono' } = {}) => {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (jar[as]) headers.cookie = jar[as];
    const res = await fetch(origin + route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) jar[as] = set.split(';')[0];
    return res;
  };
  const call = async (route, opts) => { const res = await raw(route, opts); return { status: res.status, body: await res.json() }; };
  const post = (route, body, as = 'dono') => call(route, { method: 'POST', body: { commandId: cid(), ...body }, as });
  await call('/api/auth/setup', { method: 'POST', body: { username: 'dono', password: PASS, displayName: 'Carlos Mendes' } });
  await post('/api/operators', { username: 'ana', password: PASS, displayName: 'Ana Souza', role: 'reception' });
  await call('/api/auth/login', { method: 'POST', body: { username: 'ana', password: PASS }, as: 'ana' });
  const corte = (await post('/api/services', { name: 'Corte degradê', priceCents: 4500, durationMin: 30 })).body;
  const rafa = (await post('/api/barbers', { name: 'Rafael', color: '#e8590c', commissionBp: 4000 })).body;
  const joao = (await post('/api/clients', { name: 'João Pedro', phone: '(31) 98888-1111', birthdate: '1990-12-04' })).body;
  /** Abre uma comanda de corte para o cliente e devolve pronta para fechar. */
  const comanda = async (clientId, as = 'ana') => {
    const k = (await post('/api/comandas', { clientId }, as)).body;
    return (await call(`/api/comandas/${k.id}`, { method: 'PUT', as, body: { commandId: cid(), revision: k.revision, items: [{ kind: 'service', refId: corte.id, barberId: rafa.id, qty: 1 }] } })).body;
  };
  const settings = async patch => { const cur = (await call('/api/settings')).body; return call('/api/settings', { method: 'PUT', body: { commandId: cid(), revision: cur.revision, ...patch } }); };
  return { app, clock, raw, call, post, comanda, settings, corte, rafa, joao };
}

test('fiado: só para cliente cadastrado, não entra no caixa, limite com senha do dono, recebimento e estorno', async t => {
  const c = await boot(); t.after(() => c.app.close());
  await c.post('/api/cash/open', { openingCents: 10000 }, 'ana');

  // Cliente só com o nome não pode ficar devendo.
  const avulso = (await c.post('/api/comandas', { clientName: 'Fulano' }, 'ana')).body;
  const k0 = (await c.call(`/api/comandas/${avulso.id}`, { method: 'PUT', as: 'ana', body: { commandId: cid(), revision: avulso.revision, items: [{ kind: 'service', refId: c.corte.id, barberId: c.rafa.id, qty: 1 }] } })).body;
  const noClient = await c.post(`/api/comandas/${k0.id}/close`, { revision: k0.revision, payments: [{ method: 'account', amountCents: 4500 }] }, 'ana');
  assert.equal(noClient.body.code, 'CREDIT_NEEDS_CLIENT');

  // Metade no Pix, metade no fiado, vencendo no prazo padrão (30 dias).
  let k1 = await c.comanda(c.joao.id);
  k1 = (await c.post(`/api/comandas/${k1.id}/close`, { revision: k1.revision, payments: [{ method: 'pix', amountCents: 2000 }, { method: 'account', amountCents: 2500 }] }, 'ana')).body;
  assert.equal(k1.status, 'closed');
  assert.deepEqual([k1.credit.amountCents, k1.credit.dueDate, k1.credit.status], [2500, '2027-01-03', 'open']);
  assert.ok(k1.items[0].commissionCents > 0, 'a comissão nasce no fechamento, mesmo no fiado');
  let cash = (await c.call('/api/cash', { as: 'ana' })).body.current;
  assert.equal(cash.expected.pix, 2000);
  assert.equal(cash.expected.cash, 10000, 'o fiado não entra na gaveta');
  assert.equal(cash.sales.creditCents, 2500);
  const receipt = (await c.call(`/api/comandas/${k1.id}/receipt`, { as: 'ana' })).body;
  assert.equal(receipt.paperMm, 80);
  assert.ok(receipt.lines.some(l => /Fiado \(vence 03\/01\/2027\)\s+R\$ 25,00/.test(l)));

  // Limite de R$ 50,00: a recepção precisa da senha do dono para passar.
  await c.settings({ creditLimitCents: 5000 });
  let k2 = await c.comanda(c.joao.id);
  const over = await c.post(`/api/comandas/${k2.id}/close`, { revision: k2.revision, payments: [{ method: 'account', amountCents: 4500 }] }, 'ana');
  assert.equal(over.status, 403);
  assert.equal(over.body.code, 'CREDIT_LIMIT');
  assert.equal((await c.call(`/api/comandas/${k2.id}`, { as: 'ana' })).body.status, 'open', 'nada foi gravado');
  const wrongPass = await c.post(`/api/comandas/${k2.id}/close`, { revision: k2.revision, payments: [{ method: 'account', amountCents: 4500 }], adminAuth: { username: 'dono', password: 'errada-errada' } }, 'ana');
  assert.equal(wrongPass.status, 403);
  k2 = (await c.post(`/api/comandas/${k2.id}/close`, { revision: k2.revision, payments: [{ method: 'account', amountCents: 4500 }], adminAuth: { username: 'dono', password: PASS }, creditDueDate: '2026-12-15' }, 'ana')).body;
  assert.equal(k2.credit.dueDate, '2026-12-15');

  // Lista do fiado: um cliente, dois fiados, o mais antigo vence dia 15.
  let list = (await c.call('/api/credit', { as: 'ana' })).body;
  assert.equal(list.items.length, 1);
  assert.deepEqual([list.items[0].openCents, list.items[0].bills, list.items[0].oldestDue], [7000, 2, '2026-12-15']);
  assert.match(decodeURIComponent(list.items[0].whatsapp), /João! .*R\$ 70,00/);

  // Recebe R$ 50,00 em dinheiro (com troco): quita o de dia 15 (45) e 5 do outro.
  const got = (await c.post(`/api/credit/${c.joao.id}/receive`, { amountCents: 5000, method: 'cash', receivedCents: 10000 }, 'ana')).body;
  assert.deepEqual([got.openCents, got.received.changeCents, got.received.bills], [2000, 5000, 2]);
  assert.equal(got.bills.find(b => b.comandaId === k2.id).status, 'paid');
  assert.equal(got.bills.find(b => b.comandaId === k1.id).paidCents, 500);
  assert.equal((await c.post(`/api/credit/${c.joao.id}/receive`, { amountCents: 2001, method: 'pix' }, 'ana')).body.code, 'CREDIT_OVERPAID');
  cash = (await c.call('/api/cash', { as: 'ana' })).body.current;
  assert.equal(cash.expected.cash, 15000, 'o recebimento do fiado entra no caixa');
  assert.ok(cash.movements.some(m => m.kind === 'receipt' && m.amountCents === 500));

  // Estorno da comanda 1: devolve o Pix da venda e os R$ 5,00 já pagos do fiado, e cancela o resto.
  const ref = (await c.post(`/api/comandas/${k1.id}/refund`, { revision: k1.revision, reason: 'Cliente reclamou', adminAuth: { username: 'dono', password: PASS } }, 'ana')).body;
  assert.equal(ref.status, 'refunded');
  assert.equal(ref.credit.status, 'cancelled');
  cash = (await c.call('/api/cash', { as: 'ana' })).body.current;
  assert.equal(cash.expected.pix, 0);
  assert.equal(cash.expected.cash, 14500);
  list = (await c.call('/api/credit', { as: 'ana' })).body;
  assert.equal(list.items.length, 0, 'não deve mais nada');

  // Fiado desligado.
  await c.settings({ creditEnabled: false });
  const k3 = await c.comanda(c.joao.id, 'dono');
  assert.equal((await c.post(`/api/comandas/${k3.id}/close`, { revision: k3.revision, payments: [{ method: 'account', amountCents: 4500 }] }, 'dono')).body.code, 'CREDIT_DISABLED');
});

test('contas a pagar e a receber: repetição mensal, pagamento parcial, caixa, vencidas e permissões', async t => {
  const c = await boot(); t.after(() => c.app.close());
  const rent = (await c.post('/api/bills', { kind: 'payable', description: 'Aluguel do salão', category: 'Aluguel', counterparty: 'Imobiliária Centro', amountCents: 180000, dueDate: '2026-12-10', repeatMonths: 3 })).body;
  assert.deepEqual(rent.items.map(b => [b.description, b.dueDate]), [['Aluguel do salão (1/3)', '2026-12-10'], ['Aluguel do salão (2/3)', '2027-01-10'], ['Aluguel do salão (3/3)', '2027-02-10']]);
  const energy = (await c.post('/api/bills', { kind: 'payable', description: 'Energia', category: 'Energia', amountCents: 32050, dueDate: '2026-12-02' })).body.items[0];
  assert.equal(energy.situation, 'overdue');
  assert.equal((await c.post('/api/bills', { kind: 'payable', description: 'X', amountCents: 100, dueDate: '2026-02-30' })).status, 400);

  let sum = (await c.call('/api/bills?kind=payable')).body.summary.payable;
  assert.deepEqual([sum.overdue.n, sum.overdue.cents, sum.week.n, sum.open.n], [1, 32050, 1, 4]);

  // Pagar com o dinheiro do caixa: só dinheiro, e só o que tem na gaveta.
  assert.equal((await c.post(`/api/bills/${energy.id}/pay`, { revision: energy.revision, method: 'cash' })).body.code, 'CASH_CLOSED');
  await c.post('/api/cash/open', { openingCents: 20000 });
  assert.equal((await c.post(`/api/bills/${energy.id}/pay`, { revision: energy.revision, method: 'pix' })).body.code, 'CASH_ONLY');
  assert.equal((await c.post(`/api/bills/${energy.id}/pay`, { revision: energy.revision, method: 'cash' })).body.code, 'NOT_ENOUGH_CASH');
  let e2 = (await c.post(`/api/bills/${energy.id}/pay`, { revision: energy.revision, method: 'cash', amountCents: 12050 })).body;
  assert.deepEqual([e2.status, e2.paidCents, e2.openCents], ['open', 12050, 20000]);
  e2 = (await c.post(`/api/bills/${energy.id}/pay`, { revision: e2.revision, method: 'pix', viaCash: false, paidOn: '2026-12-04' })).body;
  assert.equal(e2.status, 'paid');
  assert.deepEqual(e2.payments.map(p => [p.amountCents, p.viaCash]), [[12050, true], [20000, false]]);
  const cash = (await c.call('/api/cash')).body.current;
  assert.equal(cash.expected.cash, 20000 - 12050);
  assert.equal(cash.sales.billsCents, 12050);
  assert.equal((await c.post(`/api/bills/${energy.id}/pay`, { revision: e2.revision, method: 'pix', viaCash: false })).body.code, 'BILL_NOT_OPEN');

  // A receber fora do caixa e cancelamento com motivo.
  const chair = (await c.post('/api/bills', { kind: 'receivable', description: 'Aluguel da cadeira', category: 'Aluguel de cadeira', amountCents: 50000, dueDate: '2026-12-05' })).body.items[0];
  assert.equal((await c.post(`/api/bills/${chair.id}/cancel`, { revision: chair.revision, reason: '' })).status, 400);
  assert.equal((await c.post(`/api/bills/${chair.id}/cancel`, { revision: chair.revision, reason: 'Combinado de outro jeito' })).body.status, 'cancelled');
  assert.equal((await c.call('/api/bills?kind=receivable&status=cancelled')).body.items.length, 1);

  // O tempo passa: o aluguel de dezembro vence.
  c.clock.now = new Date(2026, 11, 11, 9, 0);
  sum = (await c.call('/api/bills?kind=payable')).body.summary.payable;
  assert.deepEqual([sum.overdue.n, sum.overdue.cents], [1, 180000]);
  assert.equal((await c.call('/api/dashboard')).body.bills.payable.overdue.n, 1);

  // Recepção não vê as contas da barbearia (só o fiado).
  assert.equal((await c.call('/api/bills', { as: 'ana' })).status, 403);
  assert.equal((await c.post('/api/bills', { kind: 'payable', description: 'X', amountCents: 100, dueDate: '2026-12-20' }, 'ana')).status, 403);
  assert.equal((await c.call('/api/credit', { as: 'ana' })).status, 200);
  assert.equal((await c.call('/api/dashboard', { as: 'ana' })).body.bills, undefined);
  const audit = (await c.call('/api/audit?limit=100')).body.items.map(i => i.action);
  for (const a of ['BILL_CREATED', 'BILL_PAID', 'BILL_CANCELLED']) assert.ok(audit.includes(a), a);
});

test('aniversariantes: hoje, próximos dias e mês, com WhatsApp e mensagem das Configurações', async t => {
  const c = await boot(); t.after(() => c.app.close());
  await c.post('/api/clients', { name: 'Marcos Lima', phone: '(31) 97777-2222', birthdate: '07/12/1988' });
  await c.post('/api/clients', { name: 'Sem Celular', birthdate: '1995-12-20' });
  const old = (await c.post('/api/clients', { name: 'Inativo', phone: '(31) 96666-3333', birthdate: '1970-12-04' })).body;
  await c.call(`/api/clients/${old.id}`, { method: 'PATCH', body: { commandId: cid(), revision: old.revision, active: false } });
  await c.settings({ birthdayMessage: 'Parabéns, {nome}! Ganhe 10% no corte esta semana na {barbearia}.' });

  const today = (await c.call('/api/clients/birthdays?days=0', { as: 'ana' })).body;
  assert.deepEqual(today.items.map(b => [b.name, b.age, b.isToday]), [['João Pedro', 36, true]]);
  assert.match(decodeURIComponent(today.items[0].whatsapp), /^https:\/\/wa\.me\/5531988881111\?text=Parabéns, João! Ganhe 10% no corte esta semana na Minha barbearia\.$/);
  const week = (await c.call('/api/clients/birthdays?days=7', { as: 'ana' })).body.items;
  assert.deepEqual(week.map(b => [b.name, b.inDays]), [['João Pedro', 0], ['Marcos Lima', 3]]);
  const month = (await c.call('/api/clients/birthdays?month=12', { as: 'ana' })).body.items;
  assert.deepEqual(month.map(b => b.name), ['João Pedro', 'Marcos Lima', 'Sem Celular']);
  assert.equal(month[2].whatsapp, null);
  assert.equal((await c.call('/api/clients/birthdays?month=13')).status, 400);
  assert.equal((await c.call('/api/dashboard', { as: 'ana' })).body.birthdays.length, 1);
});

/** Lê um .xlsx (zip) e devolve { nome: texto } de cada arquivo de dentro. */
function unzip(buf) {
  const out = {};
  let p = buf.readUInt32LE(buf.length - 6);  // início do diretório central
  while (buf.readUInt32LE(p) === 0x02014b50) {
    const size = buf.readUInt32LE(p + 20), nameLen = buf.readUInt16LE(p + 28), extra = buf.readUInt16LE(p + 30), comment = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString();
    const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const data = zlib.inflateRawSync(buf.subarray(start, start + size));
    assert.equal(zlib.crc32(data), buf.readUInt32LE(p + 16), `CRC de ${name}`);
    out[name] = data.toString();
    p += 46 + nameLen + extra + comment;
  }
  return out;
}

test('exportação: Excel e CSV dos clientes, comandas, caixa, comissões e contas; só o dono, com auditoria', async t => {
  const c = await boot(); t.after(() => c.app.close());
  await c.post('/api/cash/open', { openingCents: 5000 }, 'ana');
  const k = await c.comanda(c.joao.id);
  await c.post(`/api/comandas/${k.id}/close`, { revision: k.revision, payments: [{ method: 'cash', amountCents: 2500 }, { method: 'account', amountCents: 2000 }] }, 'ana');
  await c.post('/api/clients', { name: '=HYPERLINK("http://x")', phone: '(31) 95555-4444' });

  const csvRes = await c.raw('/api/export/clientes?format=csv');
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.headers.get('content-disposition'), /attachment; filename="nexus-barber-clientes-2026-12-04\.csv"/);
  const bytes = Buffer.from(await csvRes.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'BOM para o Excel abrir com acento');
  const lines = bytes.subarray(3).toString('utf8').trim().split('\r\n');
  assert.equal(lines[0], 'Nome;Celular;E-mail;Nascimento;Observações;Visitas;Última visita;Fiado em aberto;Cadastrado em;Ativo');
  assert.ok(lines.some(l => l.startsWith('João Pedro;(31) 98888-1111;;04/12/1990;;1;04/12/2026 10:40;20,00;')));
  assert.ok(lines.some(l => l.startsWith(`"'=HYPERLINK(""http://x"")"`)), 'texto que parece fórmula não vira fórmula');

  const xRes = await c.raw('/api/export/comandas?format=xlsx&from=2026-12-01&to=2026-12-31');
  assert.equal(xRes.headers.get('content-type'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const files = unzip(Buffer.from(await xRes.arrayBuffer()));
  assert.ok(files['[Content_Types].xml'] && files['xl/workbook.xml'] && files['xl/styles.xml']);
  const sheet = files['xl/worksheets/sheet1.xml'];
  assert.match(files['xl/workbook.xml'], /<sheet name="Comandas"/);
  assert.match(sheet, /<c r="H2" s="2"><v>45<\/v><\/c>/, 'total como número em reais, com formato de moeda');
  assert.match(sheet, /Dinheiro 25,00 \+ Fiado 20,00/);
  assert.match(sheet, /<c r="B2" s="4"><v>46360\.\d+<\/v>/, 'data e hora como data do Excel');

  for (const ds of ['caixa', 'comissoes', 'contas']) {
    const r = await c.raw(`/api/export/${ds}?format=csv&from=2026-12-01&to=2027-01-31`);
    assert.equal(r.status, 200, ds);
    const text = await r.text();
    if (ds === 'caixa') assert.match(text, /Troco inicial;Dinheiro;50,00/);
    if (ds === 'comissoes') assert.match(text, /Rafael;Serviço;Corte degradê;1;45,00;barbeiro · 40%;18,00;/);
    if (ds === 'contas') assert.match(text, /A receber;03\/01\/2027;Fiado da comanda nº 1;Fiado;João Pedro;20,00;0,00;20,00;Em aberto/);
  }
  assert.equal((await c.call('/api/export/comandas?format=csv')).status, 400, 'comandas precisam do período');
  assert.equal((await c.call('/api/export/senhas?format=csv')).status, 400);
  assert.equal((await c.call('/api/export/clientes?format=pdf')).status, 400);
  assert.equal((await c.call('/api/export/clientes?format=csv', { as: 'ana' })).status, 403, 'a recepção não exporta (LGPD)');
  const audit = (await c.call('/api/audit?limit=100')).body.items.filter(i => i.action === 'DATA_EXPORTED');
  assert.ok(audit.length >= 5);
  assert.deepEqual(audit.at(-1).payload, { dataset: 'clientes', format: 'csv', from: null, to: null, rows: 2 });
});

test('configurações da V2: impressora, fiado e mensagem de aniversário', async t => {
  const c = await boot(); t.after(() => c.app.close());
  const s = (await c.call('/api/settings')).body;
  assert.deepEqual([s.paperMm, s.printOnClose, s.creditEnabled, s.creditLimitCents, s.creditDays, s.printerName], [80, false, true, 0, 30, '']);
  const saved = (await c.settings({ printerName: 'ELGIN i9', paperMm: 58, printOnClose: true, receiptHeader: 'Rua das Flores, 120', creditDays: 15 })).body;
  assert.deepEqual([saved.printerName, saved.paperMm, saved.printOnClose, saved.receiptHeader, saved.creditDays], ['ELGIN i9', 58, true, 'Rua das Flores, 120', 15]);
  assert.equal((await c.settings({ paperMm: 76 })).status, 400);
  assert.equal((await c.settings({ creditDays: 0 })).status, 400);
  assert.equal((await c.settings({ birthdayMessage: '' })).status, 400);
  const k = await c.comanda(c.joao.id);
  const r = (await c.call(`/api/comandas/${k.id}/receipt?copy=1`, { as: 'ana' })).body;
  assert.equal(r.printerName, 'ELGIN i9');
  assert.ok(r.lines.every(l => l.length <= 32), '58 mm = 32 colunas');
  assert.ok(r.lines.includes('     CONFERÊNCIA DA COMANDA') || r.lines.some(l => l.trim() === 'CONFERÊNCIA DA COMANDA'));
  assert.ok(r.lines.some(l => l.trim() === 'Rua das Flores, 120'));
  assert.equal((await c.call(`/api/comandas/${k.id}/receipt`, { as: 'ana' })).status, 200);
});

test('migração 8 preserva pagamentos e movimentos de caixa de um banco antigo', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-v2m-'));
  const file = path.join(dir, 'barbearia.db');
  const old = new DatabaseSync(file);
  const dirM = path.join(import.meta.dirname, '..', 'migrations');
  for (const m of migrationFiles().filter(m => m.version <= 7)) old.exec(fs.readFileSync(path.join(dirM, m.file), 'utf8'));
  old.exec(`INSERT INTO cash_session(id,status,opening_cents,opened_by,opened_at) VALUES('s1','open',1000,'op','2026-11-01T12:00:00Z');
    INSERT INTO cash_movement(id,session_id,kind,method,amount_cents,reason,comanda_id,created_by,created_at) VALUES('m1','s1','opening','cash',1000,'Troco inicial',NULL,'op','2026-11-01T12:00:00Z');
    INSERT INTO comanda(id,number,status,client_name,total_cents,subtotal_cents,cash_session_id,opened_by,opened_at,closed_at) VALUES('k1',1,'closed','Ana',4500,4500,'s1','op','2026-11-01T12:10:00Z','2026-11-01T12:30:00Z');
    INSERT INTO comanda_payment VALUES('k1',0,'pix',4500,4500,0);
    INSERT INTO cash_movement(id,session_id,kind,method,amount_cents,reason,comanda_id,created_by,created_at) VALUES('m2','s1','sale','pix',4500,NULL,'k1','op','2026-11-01T12:30:00Z');`);
  old.close();
  const db = openDatabase(file);
  try {
    assert.equal(db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get().v, 8);
    assert.deepEqual(db.prepare('SELECT id, kind, amount_cents FROM cash_movement ORDER BY id').all().map(r => ({ ...r })), [{ id: 'm1', kind: 'opening', amount_cents: 1000 }, { id: 'm2', kind: 'sale', amount_cents: 4500 }]);
    assert.equal(db.prepare('SELECT method FROM comanda_payment').get().method, 'pix');
    assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
    assert.ok(fs.readdirSync(path.join(dir, 'backups')).some(f => f.startsWith('antes-da-v8-de-v7')), 'cópia antes de migrar');
  } finally { db.close(); }
});
