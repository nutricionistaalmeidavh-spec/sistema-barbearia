/**
 * Material da etapa P3 (comanda e caixa): prints numerados + vídeo, sempre com dados fictícios.
 * Uso: node scripts/capture-p3.mjs <pasta-de-saida>   (requer Playwright e npm run ui:build)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { createApp } from '../apps/server/src/server.mjs';

// Senhas descartáveis geradas a cada execução: não aparecem nas telas nem ficam no repositório.
const ADMIN_PASS = randomBytes(12).toString('base64url'), RECEPTION_PASS = randomBytes(12).toString('base64url');
const out = path.resolve(process.argv[2] ?? 'midia/p3');
const only = null;
fs.mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-media-'));
// Relógio fixo numa sexta às 10h40, para a agenda do "hoje" sempre ter o mesmo aspecto.
const NOW = new Date(2026, 11, 4, 10, 40);
const DAY = '2026-12-04';
const app = createApp({ dataPath: path.join(dir, 'barbearia.db'), autoBackup: false, now: () => NOW });
const origin = await app.listen({ port: 0 });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 2, locale: 'pt-BR', timezoneId: Intl.DateTimeFormat().resolvedOptions().timeZone,
  ...(only ? {} : { recordVideo: { dir: out, size: { width: 1440, height: 860 } } }) });
await ctx.addInitScript(`{ const T = ${NOW.getTime()}; const D = Date; class F extends D { constructor(...a) { super(...(a.length ? a : [T])); } static now() { return T; } } globalThis.Date = F; }`);
const page = await ctx.newPage();
const captions = []; let n = 0;
const shot = async (name, caption) => {
  await page.waitForTimeout(500);
  const file = `${String(++n).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: path.join(out, file) });
  captions.push(`| ${file} | ${caption} |`);
};
const type = async (sel, text) => { const l = page.locator(sel); await l.click(); await l.pressSequentially(String(text), { delay: 30 }); };
const call = (route, method, body) => page.evaluate(async ([route, method, body]) => {
  const r = await fetch(route, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ commandId: crypto.randomUUID(), ...body }) });
  return r.json();
}, [route, method, body]);

await page.goto(origin + '/ui/');
await page.getByText('Primeiro acesso').waitFor();
await page.evaluate(pass => fetch('/api/auth/setup', { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'carlos', password: pass, displayName: 'Carlos Mendes', shopName: 'Barbearia Navalha de Ouro' }) }), ADMIN_PASS);
await call('/api/operators', 'POST', { username: 'ana', password: RECEPTION_PASS, displayName: 'Ana Souza', role: 'reception' });

/* Cadastros base */
const svc = {};
for (const [k, name, cat, price, dur] of [['corte', 'Corte degradê', 'Cabelo', 4500, 30], ['barba', 'Barba completa', 'Barba', 3500, 25], ['sobr', 'Sobrancelha', 'Rosto', 1500, 10],
  ['pig', 'Pigmentação', 'Cabelo', 3000, 20], ['infantil', 'Corte infantil', 'Cabelo', 3500, 25]])
  svc[k] = (await call('/api/services', 'POST', { name, category: cat, priceCents: price, durationMin: dur })).id;
svc.combo = (await call('/api/services', 'POST', { name: 'Corte + Barba', isCombo: true, priceCents: 7000, durationMin: 55, comboItems: [svc.corte, svc.barba] })).id;
const week = (days, a = [540, 720], b = [780, 1140]) => days.flatMap(weekday => [{ weekday, start: a[0], end: a[1] }, { weekday, start: b[0], end: b[1] }]);
const rafa = await call('/api/barbers', 'POST', { name: 'Rafael Lima', color: '#e8590c', commissionBp: 4500, schedule: week([2, 3, 4, 5, 6]) });
const diego = await call('/api/barbers', 'POST', { name: 'Diego Ramos', color: '#2f9e44', schedule: week([2, 3, 4, 5, 6], [600, 720], [780, 1200]) });
const bruno = await call('/api/barbers', 'POST', { name: 'Bruno Costa', color: '#7048e8', schedule: week([4, 5, 6]) });
await call('/api/time-off', 'POST', { barberId: bruno.id, startsAt: `${DAY}T15:00`, endsAt: `${DAY}T17:00`, reason: 'Dentista' });
const cli = {};
for (const [i, name] of ['João da Silva', 'Pedro Henrique Souza', 'Lucas Andrade', 'Gabriel Martins', 'Thiago Rocha', 'Felipe Nogueira', 'André Luiz Campos', 'Matheus Cardoso', 'Vinícius Barros', 'Eduardo Pires', 'Gustavo Moreira', 'Leonardo Dias'].entries())
  cli[name.split(' ')[0]] = await call('/api/clients', 'POST', { name, phone: `(31) 97777-${String(1000 + i * 37).padStart(4, '0')}` });
const book = (b, c, start, services, extra = {}) => call('/api/appointments', 'POST', { barberId: b.id, clientId: c.id, date: DAY, start, serviceIds: services.map(s => svc[s]), ...extra });
const mk = [
  await book(rafa, cli.Pedro, '09:00', ['combo']), await book(rafa, cli.Lucas, '10:00', ['corte']), await book(rafa, cli.Gabriel, '11:00', ['corte', 'sobr']),
  await book(rafa, cli.Thiago, '14:00', ['barba']), await book(rafa, cli.Felipe, '16:30', ['combo']),
  await book(diego, cli.André, '10:00', ['corte']), await book(diego, cli.Matheus, '10:40', ['pig']), await book(diego, cli.Vinícius, '13:30', ['combo']),
  await book(diego, cli.Eduardo, '17:00', ['corte']), await book(bruno, cli.Gustavo, '09:30', ['infantil']), await book(bruno, cli.Leonardo, '11:00', ['barba']),
];
const st = async (a, ...steps) => { let rev = a.revision; for (const s of steps) { const r = await call(`/api/appointments/${a.id}/status`, 'POST', { revision: rev, status: s.status ?? s, reason: s.reason }); rev = r.revision; } };
await st(mk[0], 'arrived', 'in_service', 'done');
await st(mk[1], 'arrived', 'in_service');
await st(mk[5], 'arrived', 'in_service', 'done');
await st(mk[6], 'arrived');
await st(mk[9], 'no_show');
await st(mk[3], 'confirmed');
await call('/api/waitlist', 'POST', { clientName: 'Marcos Vinícius', phone: '(31) 96666-0101', barberId: rafa.id, serviceIds: [svc.corte], date: DAY, preference: 'Depois das 17h' });
await call('/api/waitlist', 'POST', { clientName: 'Samuel Freitas', phone: '(31) 96666-0202', serviceIds: [svc.barba], preference: 'Qualquer horário amanhã' });

await call('/api/products', 'POST', { name: 'Pomada modeladora 120 g', category: 'Finalizadores', barcode: '7890000000118', costCents: 1800, priceCents: 3990, commissionBp: 1000, minStock: 5 });
await call('/api/products', 'POST', { name: 'Óleo para barba 30 ml', category: 'Barba', barcode: '7890000000101', costCents: 1900, priceCents: 4500, minStock: 4 });
await call('/api/products', 'POST', { name: 'Cerveja long neck', category: 'Bebidas', costCents: 450, priceCents: 1200, minStock: 12 });
/* Recepção entra */
await page.evaluate(pass => fetch('/api/auth/logout', { method: 'POST' }), null);
await page.evaluate(pass => fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'ana', password: pass }) }), RECEPTION_PASS);
await page.goto(origin + '/ui/#agenda'); await page.reload();
await page.getByText('Pedro Henrique Souza').first().waitFor();
const nav = async label => { await page.locator('.mantine-AppShell-navbar').getByText(label, { exact: true }).click(); await page.waitForTimeout(400); };

/* 1. Abrir o caixa */
await nav('Caixa');
await page.getByText('O caixa está fechado').waitFor();
await type('#cx-opening', '150');
await shot('caixa-fechado', 'Começo do dia: o caixa está fechado e a recepção informa o troco que está na gaveta.');
await page.locator('#cx-open').click();
await page.getByText('Caixa aberto').first().waitFor();

/* 2. Da agenda para a comanda */
await nav('Agenda');
await page.locator('[title="Lucas Andrade"]').click();
await page.locator('#ag-comanda').click();
await page.getByText('Comanda nº 1').waitFor();
await shot('comanda-da-agenda', 'Na agenda, "Fechar a conta" abre a comanda já com os serviços e o barbeiro do atendimento.');

/* 3. Produto, gorjeta e desconto */
await page.locator('#cmd-prd').click();
await page.locator('#cmd-prd').pressSequentially('7890000000118', { delay: 25 });
await page.getByRole('option', { name: /Pomada/ }).click();
await page.getByText('Pomada modeladora 120 g').first().waitFor();
await type('#cmd-tip', '10');
await page.locator('#cmd-tip-ok').click();
await page.waitForTimeout(500);
await type('#cmd-disc', '25');
await page.locator('#cmd-disc-ok').click();
await page.getByText(/Precisa do administrador|Desconto acima do limite/).first().waitFor();
await shot('desconto-precisa-admin', 'Desconto de 25% passa do limite de 10%: a recepção precisa do usuário e senha do administrador, que fica registrado na auditoria.');
await page.locator('#cmd-disc').fill(''); await type('#cmd-disc', '10');
await page.locator('#cmd-disc-ok').click();
await page.waitForTimeout(800);
await shot('comanda-pronta', 'Comanda com serviço, produto pelo código de barras, desconto de 10% rateado entre os itens e gorjeta para o Rafael (fora do faturamento).');

/* 4. Receber: pagamento dividido com troco */
await page.locator('#cmd-pay').click();
await page.locator('#pay-pix').click();
await page.locator('#pay-amount-0').fill(''); await type('#pay-amount-0', '50');
await page.locator('#pay-cash').click();
await type('#pay-received-1', '50');
await shot('receber', 'Pagamento dividido: parte no Pix e o resto em dinheiro, com o troco calculado. Só fecha quando a soma bate com o total.');
await page.locator('#pay-close').click();
await page.getByText('Comanda nº 1 fechada').waitFor();
await page.waitForTimeout(600);
await shot('comanda-fechada', 'Comanda fechada: preço congelado, pagamentos e comissão de cada item calculada sobre o valor com desconto.');

/* 5. Mais vendas do dia (rápido) */
for (const [client, services, method] of [['Gabriel Martins', ['corte', 'sobr'], 'credit'], ['Matheus Cardoso', ['pig'], 'pix'], ['Leonardo Dias', ['barba'], 'cash']]) {
  const ap = mk.find(a => a.clientName === client);
  const k = await call('/api/comandas', 'POST', { appointmentId: ap.id });
  await call(`/api/comandas/${k.id}/close`, 'POST', { revision: k.revision, payments: [{ method, amountCents: k.dueCents }] });
}
const avulsa = await call('/api/comandas', 'POST', { clientName: 'Cliente avulso' });
const beer = (await page.evaluate(() => fetch('/api/products').then(r => r.json()))).find(p => p.name.startsWith('Cerveja'));
const av2 = await call(`/api/comandas/${avulsa.id}`, 'PUT', { revision: avulsa.revision, items: [{ kind: 'product', refId: beer.id, qty: 2 }] });
await call(`/api/comandas/${avulsa.id}/close`, 'POST', { revision: av2.revision, payments: [{ method: 'cash', amountCents: 2400 }] });

/* 6. Sangria */
await nav('Caixa');
await page.locator('#cx-withdraw').click();
await type('#mov-amount', '100');
await type('#mov-reason', 'Compra de lâminas e toalhas');
await shot('sangria', 'Sangria: tirar dinheiro do caixa exige valor e motivo, e o sistema não deixa tirar mais do que tem na gaveta.');
await page.locator('#mov-save').click();
await page.waitForTimeout(600);
await shot('caixa-aberto', 'Caixa do dia: quanto deve ter em cada forma de pagamento, faturamento, gorjetas, descontos e todos os movimentos.');

/* 7. Estorno */
await nav('Comandas');
await page.getByText('nº 4 · Leonardo Dias').click();
await page.locator('#cmd-refund').click();
await page.locator('#refund-reason').fill('Cliente cobrado duas vezes');
await shot('estorno', 'Estorno: comanda fechada não se edita. O estorno devolve pelo mesmo meio, anula a comissão e pede a senha do administrador.');
await type('#adm-user', 'carlos');
await page.locator('#adm-pass').fill(ADMIN_PASS);
await page.locator('#adm-ok').click();
await page.getByText('Comanda nº 4 estornada').waitFor();

/* 8. Fechamento com diferença */
await nav('Caixa');
await page.locator('#cx-close').click();
const expectedCash = (await page.evaluate(() => fetch('/api/cash').then(r => r.json()))).current.expected.cash;
await type('#close-counted', String((expectedCash - 200) / 100).replace('.', ','));
await page.locator('#close-note').fill('Faltaram R$ 2,00; provável troco errado');
await shot('fechar-caixa', 'Fechamento: a recepção conta o dinheiro; se não bater, a diferença fica registrada com observação. Caixa fechado não reabre.');
await page.locator('#close-ok').click();
await page.getByText('Caixa fechado com diferença registrada').waitFor();

/* 9. Histórico (administrador) */
await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));
await page.evaluate(pass => fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'carlos', password: pass }) }), ADMIN_PASS);
await page.goto(origin + '/ui/#caixa'); await page.reload();
await page.getByText('Caixas anteriores').waitFor();
await shot('caixas-anteriores', 'O administrador vê os caixas anteriores com o esperado, o contado e a diferença de cada dia.');

const video = await page.video().path();
await ctx.close();
fs.renameSync(video, path.join(out, 'fluxo-comanda-caixa.webm'));
await browser.close(); await app.close();
fs.writeFileSync(path.join(out, 'capturas.md'), ['| Arquivo | O que mostra |', '|---|---|', ...captions, '| fluxo-comanda-caixa.webm | Vídeo de todo o fluxo acima, em tempo real. |', ''].join('\n'));
console.log('Material salvo em', out);
