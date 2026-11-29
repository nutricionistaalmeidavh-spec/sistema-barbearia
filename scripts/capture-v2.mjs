/**
 * Material da V2: impressora térmica, fiado, contas a pagar e a receber, aniversariantes e exportação.
 * Dados fictícios (Barbearia Navalha de Ouro), gerados a cada execução. Relógio fixo em 04/12/2026 10:40.
 * Uso: node scripts/capture-v2.mjs <pasta-de-saida>   (requer Playwright e npm run ui:build)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { createApp } from '../apps/server/src/server.mjs';

const PASS = randomBytes(12).toString('base64url');
const out = path.resolve(process.argv[2] ?? 'midia/v2');
fs.mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-v2-media-'));
const NOW = new Date(2026, 11, 4, 10, 40);
let clock = new Date(2026, 10, 10, 9, 0);
const app = createApp({ dataPath: path.join(dir, 'barbearia.db'), autoBackup: false, now: () => clock });
const origin = await app.listen({ port: 0 });
const browser = await chromium.launch();
const fakeDate = `{ const T = ${NOW.getTime()}; const D = Date; class F extends D { constructor(...a) { super(...(a.length ? a : [T])); } static now() { return T; } } globalThis.Date = F; }`;
const newCtx = async video => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 2, locale: 'pt-BR', timezoneId: Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(video ? { recordVideo: { dir: out, size: { width: 1440, height: 860 } } } : {}) });
  await ctx.addInitScript(fakeDate);
  return ctx;
};
const ctx = await newCtx(true);
const page = await ctx.newPage();
const captions = []; let n = 0;
const shot = async (name, caption, p = page) => {
  await p.waitForTimeout(1000);
  const file = `${String(++n).padStart(2, '0')}-${name}.png`;
  await p.screenshot({ path: path.join(out, file) });
  captions.push(`| ${file} | ${caption} |`);
};
const call = async (route, method = 'POST', body = {}, p = page) => {
  const r = await p.evaluate(async ([route, method, body]) => (await fetch(route, { method, headers: { 'content-type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify({ commandId: crypto.randomUUID(), ...body }) })).json(), [route, method, body]);
  if (r?.code) throw new Error(`${method} ${route}: ${r.code} ${r.message}`);
  return r;
};
const get = (route, p = page) => p.evaluate(async r => (await fetch(r)).json(), route);
const nav = async (label, p = page) => { await p.getByRole('navigation').getByText(label, { exact: true }).click(); await p.waitForTimeout(500); };
const type = async (sel, text, p = page) => { const l = p.locator(sel); await l.click(); await l.press('Control+a'); await l.pressSequentially(String(text), { delay: 30 }); };

/* ---------- Dados fictícios ---------- */
await page.goto(origin + '/ui/');
await page.getByText('Primeiro acesso').waitFor();
await page.evaluate(pass => fetch('/api/auth/setup', { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'carlos', password: pass, displayName: 'Carlos Mendes', shopName: 'Barbearia Navalha de Ouro' }) }), PASS);
let st = await get('/api/settings');
await call('/api/settings', 'PUT', { revision: st.revision, phone: '(31) 3333-0101', receiptHeader: 'Rua das Acácias, 250 · Centro', creditLimitCents: 15000 });
const svc = {};
for (const [name, price, dur] of [['Corte degradê', 4500, 30], ['Barba completa', 3500, 25], ['Corte + barba', 7000, 50], ['Sobrancelha', 1500, 10]])
  svc[name] = await call('/api/services', 'POST', { name, category: 'Cabelo', priceCents: price, durationMin: dur });
const pomada = await call('/api/products', 'POST', { name: 'Pomada modeladora', category: 'Finalizadores', priceCents: 3990, costCents: 1800, minStock: 3 });
await call('/api/stock/movements', 'POST', { productId: pomada.id, kind: 'entry', qty: 12, unitCostCents: 1800, reason: 'Compra inicial' });
const rafa = await call('/api/barbers', 'POST', { name: 'Rafael', color: '#e8590c', commissionBp: 4000 });
const bruno = await call('/api/barbers', 'POST', { name: 'Bruno', color: '#1c7ed6', commissionBp: 4000 });
await call('/api/operators', 'POST', { username: 'ana', password: PASS, displayName: 'Ana Souza', role: 'reception' });
const cli = {};
for (const [name, phone, birthdate] of [['João Pedro Alves', '(31) 98811-2201', '1990-12-04'], ['Pedro Henrique Costa', '(31) 99702-3302', '2001-12-04'], ['Marcos Lima', '(31) 98455-4403', '1988-12-07'],
  ['Lucas Ferreira', '(31) 99123-5504', '1995-12-09'], ['Gabriel Rocha', '(31) 98234-6605', '1992-12-21'], ['Felipe Martins', '(31) 99345-7706', '1985-03-15'], ['Thiago Souza', '(31) 98456-8807', '1998-07-02'],
  ['Rodrigo Nunes', '(31) 99567-9908', '1979-12-28']])
  cli[name.split(' ')[0]] = await call('/api/clients', 'POST', { name, phone, birthdate });
const comanda = async (clientId, items) => {
  const k = await call('/api/comandas', 'POST', { clientId });
  return call(`/api/comandas/${k.id}`, 'PUT', { revision: k.revision, items });
};
const S = (name, barber = rafa) => ({ kind: 'service', refId: svc[name].id, barberId: barber.id, qty: 1 });
const close = (k, payments, extra = {}) => call(`/api/comandas/${k.id}/close`, 'POST', { revision: k.revision, payments, ...extra });

// Novembro: dois fiados antigos (um já vencido).
await call('/api/cash/open', 'POST', { openingCents: 15000 });
await close(await comanda(cli.Felipe.id, [S('Corte + barba', bruno)]), [{ method: 'account', amountCents: 7000 }], { creditDueDate: '2026-11-25' });
clock = new Date(2026, 10, 28, 17, 0);
await close(await comanda(cli.Thiago.id, [S('Corte degradê')]), [{ method: 'account', amountCents: 4500 }], { creditDueDate: '2026-12-12' });
await call('/api/cash/close', 'POST', { countedCashCents: 15000 });

// Hoje: caixa aberto e algumas comandas já fechadas.
clock = new Date(2026, 11, 4, 8, 30);
await call('/api/cash/open', 'POST', { openingCents: 20000 });
clock = new Date(2026, 11, 4, 9, 40);
await close(await comanda(cli.Marcos.id, [S('Corte + barba')]), [{ method: 'pix', amountCents: 7000 }]);
await close(await comanda(cli.Lucas.id, [S('Corte degradê', bruno), S('Sobrancelha', bruno)]), [{ method: 'debit', amountCents: 6000 }]);
clock = NOW;

// Contas da barbearia.
const bill = b => call('/api/bills', 'POST', b);
await bill({ kind: 'payable', description: 'Aluguel do salão', category: 'Aluguel', counterparty: 'Imobiliária Centro', amountCents: 180000, dueDate: '2026-12-05', repeatMonths: 12 });
await (bill({ kind: 'payable', description: 'Energia (Cemig)', category: 'Energia', amountCents: 32050, dueDate: '2026-12-02' }));
await bill({ kind: 'payable', description: 'Internet', category: 'Internet e telefone', counterparty: 'Fibra BH', amountCents: 12990, dueDate: '2026-12-04' });
await bill({ kind: 'payable', description: 'Pomadas e lâminas', category: 'Fornecedor', counterparty: 'Distribuidora Barber Pro', amountCents: 86000, dueDate: '2026-12-09' });
await bill({ kind: 'payable', description: 'Água (Copasa)', category: 'Água', amountCents: 9870, dueDate: '2026-12-15' });
await bill({ kind: 'payable', description: 'Contador', category: 'Impostos', counterparty: 'Escritório Contábil Silva', amountCents: 45000, dueDate: '2026-12-20', repeatMonths: 12 });
await bill({ kind: 'receivable', description: 'Aluguel da cadeira', category: 'Aluguel de cadeira', counterparty: 'Diego (barbeiro parceiro)', amountCents: 60000, dueDate: '2026-12-10', repeatMonths: 6 });

/* ---------- 1. Início do dono ---------- */
await page.evaluate(() => fetch('/api/backups', { method: 'POST' }));
await page.goto(origin + '/ui/#home'); await page.reload();
await page.locator('#home-bills').waitFor();
await shot('inicio-do-dono', 'Início do dono na V2: contas a pagar (vencidas, hoje e próximos 7 dias), quanto está no fiado e os aniversariantes de hoje com o botão de parabéns.');

/* ---------- 2. Comanda: conferência, fiado e recibo ---------- */
const kJoao = await comanda(cli.João.id, [S('Corte degradê'), { kind: 'product', refId: pomada.id, barberId: rafa.id, qty: 1 }]);
await page.goto(origin + `/ui/#comandas/${kJoao.id}`);
await page.locator('#cmd-print').waitFor();
await page.locator('#cmd-print').click();
await page.locator('.receipt-paper').waitFor();
await shot('conferencia-da-comanda', 'Comanda aberta: "Imprimir conferência" tira a pré-conta na térmica para o cliente conferir. No sistema instalado sai direto na impressora; aqui aparece a prévia, igual ao papel de 80 mm.');
await page.keyboard.press('Escape');
await page.locator('#cmd-pay').click();
await page.locator('#pay-pix').click();
await type('#pay-amount-0', '40,00');
await page.locator('#pay-account').click();
await page.getByText('O fiado vira conta a receber').waitFor();
await shot('receber-com-fiado', 'Receber: parte no Pix e o resto no Fiado. O fiado só aparece para cliente cadastrado, mostra quanto ele já deve e o vencimento (30 dias, muda nas Configurações).');
await page.locator('#pay-close').click();
await page.getByText('Comanda nº', { exact: false }).first().waitFor();
await page.locator('#cmd-print').waitFor();
await page.waitForTimeout(500);
await page.locator('#cmd-print').click();
await page.locator('.receipt-paper').waitFor();
await shot('recibo-80mm', 'Recibo não fiscal da comanda fechada (2ª via): itens com barbeiro, desconto, total, formas de pagamento e o vencimento do fiado.');
await page.keyboard.press('Escape');

/* ---------- 3. Recepção: fiado acima do limite ---------- */
const ctxAna = await newCtx(false);
const ana = await ctxAna.newPage();
await ana.goto(origin + '/ui/');
await ana.evaluate(p => fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'ana', password: p }) }), PASS);
const kFelipe = await comanda(cli.Felipe.id, [S('Corte + barba', bruno), S('Sobrancelha', bruno)]);
await ana.goto(origin + `/ui/#comandas/${kFelipe.id}`); await ana.reload();
await ana.locator('#cmd-pay').click();
await ana.locator('#pay-account').click();
await ana.locator('#pay-close').click();
await ana.getByText('Passa do limite do fiado').waitFor();
await shot('fiado-acima-do-limite', 'Recepção (Ana): o Felipe já deve R$ 70,00 e o limite por cliente é R$ 150,00. Este fiado passaria do limite, então pede o usuário e a senha do dono.', ana);
await type('#adm-user', 'carlos', ana); await type('#adm-pass', PASS, ana);
await ana.locator('#adm-ok').click();
await ana.getByText('Fechada').first().waitFor();
await ctxAna.close();

/* ---------- 4. Tela do fiado ---------- */
await nav('Fiado');
await page.locator('.credit-row').first().waitFor();
await shot('fiado-quem-deve', 'Fiado: quem deve, quanto e desde quando. Vencido em vermelho; o WhatsApp abre com a mensagem de lembrete pronta (nada é enviado sozinho).');
await page.locator('.credit-row', { hasText: 'Felipe' }).click();
await page.locator('#credit-amount').waitFor();
await page.locator('#credit-method').click(); await page.getByRole('option', { name: 'Dinheiro' }).click();
await type('#credit-amount', '100,00');
await type('#credit-received', '100,00');
await shot('receber-fiado', 'Felipe veio pagar R$ 100,00 dos R$ 155,00. O valor entra no caixa e quita primeiro a comanda que vence antes (a de novembro, já vencida).');
await page.locator('#credit-ok').click();
await page.getByText('Recebido R$').waitFor();
await shot('fiado-pago-em-parte', 'Depois de receber: a comanda de novembro ficou paga e a de hoje com R$ 30,00 pagos. Falta R$ 55,00.');
await page.keyboard.press('Escape');

/* ---------- 5. Caixa ---------- */
await nav('Caixa');
await page.getByText('Vendido no fiado').waitFor();
await shot('caixa-com-fiado', 'Caixa: o fiado vendido hoje aparece à parte (não está na gaveta) e o recebimento do fiado entra como "Recebimento".');

/* ---------- 6. Contas a pagar e a receber ---------- */
await nav('Contas');
await page.locator('.bill-row').first().waitFor();
await shot('contas-a-pagar', 'Contas a pagar: energia vencida, internet vence hoje, aluguel e fornecedor nos próximos 7 dias. Cada uma com o botão Pagar.');
await page.locator('#bill-new').click();
await type('#bill-desc', 'Sistema de som e TV');
await page.locator('#bill-cat').fill('Outros');
await type('#bill-who', 'Loja Eletro BH');
await type('#bill-amount', '149,90');
await page.locator('#bill-repeat').fill('10');
await page.waitForTimeout(300);
await shot('nova-conta-repetida', 'Nova conta a pagar repetida: 10 parcelas mensais lançadas de uma vez, a partir do vencimento escolhido.');
await page.locator('#bill-save').click();
await page.getByText('10 contas lançadas').waitFor();
await page.locator('.bill-row', { hasText: 'Internet' }).locator('.bill-pay').click();
await page.locator('#pay-bill-method').waitFor();
await page.locator('#pay-bill-cash').check();
await page.waitForTimeout(300);
await shot('pagar-conta-com-o-caixa', 'Pagar a internet, que vence hoje, com o dinheiro da gaveta: sai do caixa aberto (só dinheiro, e só se tiver). Desligado, é um pagamento pelo banco e o caixa não muda.');
await page.locator('#pay-bill-ok').click();
await page.getByText('Internet: paga').waitFor();
await page.locator('#bill-kind').getByText('A receber').click({ force: true });
await page.locator('.bill-row').first().waitFor();
await shot('contas-a-receber', 'Contas a receber: os fiados entram aqui sozinhos, junto com outras receitas (aluguel da cadeira de um parceiro, por exemplo).');

/* ---------- 7. Aniversariantes ---------- */
await nav('Clientes');
await page.locator('#cli-tab').getByText('Aniversariantes').click({ force: true });
await page.locator('.bd-row').first().waitFor();
await shot('aniversariantes-da-semana', 'Clientes → Aniversariantes: hoje e os próximos 7 dias (ou o mês inteiro), com idade, última visita e o botão "Dar parabéns" no WhatsApp com a mensagem pronta.');
await page.locator('#bd-scope').getByText('Mês').click({ force: true });
await page.waitForTimeout(500);
await shot('aniversariantes-do-mes', 'Aniversariantes de dezembro, para planejar uma promoção do mês.');

/* ---------- 8. Configurações ---------- */
await nav('Configurações');
await page.locator('#cfg-credit').scrollIntoViewIfNeeded();
await shot('config-fiado-e-aniversario', 'Configurações: ligar o fiado, limite por cliente (acima só com a senha do dono), prazo padrão e a mensagem de aniversário com {nome} e {barbearia}.');
await page.locator('#cfg-printer').scrollIntoViewIfNeeded();
await shot('config-impressora', 'Impressora térmica: escolhe a impressora do Windows, papel de 58 ou 80 mm, cabeçalho, mensagem final e se imprime sozinho ao fechar a comanda.');
await page.locator('#cfg-paper').click(); await page.getByRole('option', { name: /58 mm/ }).click();
await page.locator('#cfg-print-test').click();
await page.locator('.receipt-paper').waitFor();
await shot('teste-58mm', 'Página de teste em 58 mm (32 colunas): o texto se ajusta sozinho à largura do papel.');
await page.keyboard.press('Escape');

/* ---------- 9. Exportação ---------- */
await nav('Relatórios');
await page.locator('#rp-exports').scrollIntoViewIfNeeded();
await shot('exportar-planilhas', 'Relatórios → Exportar planilhas do período: comandas, caixa, comissões e contas, em Excel ou CSV. Clientes exporta pela tela de Clientes. Só o dono exporta, e fica na auditoria.');
const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#exp-comandas-xlsx').click()]);
const xlsx = path.join(dir, 'comandas.xlsx');
await dl.saveAs(xlsx);
await nav('Auditoria');
await page.getByText('DATA_EXPORTED').first().waitFor({ timeout: 3000 }).catch(() => {});
await shot('auditoria-exportacao', 'Auditoria: cada exportação registra quem exportou, o quê e de qual período.');

await ctx.close();
fs.copyFileSync(xlsx, path.join(out, 'exemplo-comandas.xlsx'));
captions.push('| exemplo-comandas.xlsx | A planilha de comandas exportada no vídeo (dados fictícios), para abrir no Excel. |');

await browser.close(); await app.close();
const video = fs.readdirSync(out).filter(f => f.endsWith('.webm') && f.startsWith('page@')).map(f => [f, fs.statSync(path.join(out, f)).size]).sort((a, b) => b[1] - a[1]);
if (video[0]) fs.renameSync(path.join(out, video[0][0]), path.join(out, 'fluxo-v2.webm'));
for (const [f] of video.slice(1)) fs.rmSync(path.join(out, f), { force: true });
captions.push('| fluxo-v2.webm | Vídeo do fluxo da V2 em tempo real: conferência, fiado, recibo, contas, aniversariantes, impressora e exportação. |');
fs.writeFileSync(path.join(out, 'capturas.md'), ['| Arquivo | O que mostra |', '|---|---|', ...captions].join('\n') + '\n');
fs.rmSync(dir, { recursive: true, force: true });
console.log('Material salvo em ' + out);
