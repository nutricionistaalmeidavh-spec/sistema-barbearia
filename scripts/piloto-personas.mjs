/**
 * Piloto simulado: personas usando a tela como uma pessoa usaria (pelos rótulos e textos visíveis,
 * não por ids internos), num dia fictício de barbearia. Registra o tempo de cada tarefa, o que deu
 * errado, erros do navegador e respostas 5xx, e tira prints nos momentos relevantes.
 * Uso: node scripts/piloto-personas.mjs <pasta-de-saida>   (requer Playwright e npm run ui:build)
 * Dados e senhas fictícios, gerados a cada execução.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { createApp } from '../apps/server/src/server.mjs';

const out = path.resolve(process.argv[2] ?? 'midia/piloto');
fs.mkdirSync(out, { recursive: true });
const PASS = { carlos: randomBytes(12).toString('base64url'), ana: randomBytes(12).toString('base64url'), julia: randomBytes(12).toString('base64url'), bruno: randomBytes(12).toString('base64url') };
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-piloto-'));
const DAY = '2026-12-04', NOW = new Date(2026, 11, 4, 8, 50);
let clock = NOW;
const app = createApp({ dataPath: path.join(dir, 'barbearia.db'), autoBackup: false, now: () => clock, edition: { edition: 'free' } });
const origin = await app.listen({ port: 0 });
const browser = await chromium.launch();

/* Rótulo como a pessoa lê; campos obrigatórios vêm com " *" no nome acessível. */
const L = label => new RegExp('^' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '( \\*)?$');

/* ---------- registro ---------- */
const log = [], shots = [], problems = [];
let n = 0;
const at = () => `${String(clock.getHours()).padStart(2, '0')}:${String(clock.getMinutes()).padStart(2, '0')}`;
const advance = min => { clock = new Date(clock.getTime() + min * 60000); };

async function persona(name, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport ?? { width: 1366, height: 768 }, deviceScaleFactor: 2, locale: 'pt-BR',
    timezoneId: Intl.DateTimeFormat().resolvedOptions().timeZone, recordVideo: { dir: path.join(out, 'video-' + name), size: opts.viewport ?? { width: 1366, height: 768 } } });
  await ctx.addInitScript(`{ const T = ${NOW.getTime()}; const D = Date; class F extends D { constructor(...a) { super(...(a.length ? a : [T])); } static now() { return T; } } globalThis.Date = F; }`);
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error') problems.push({ persona: name, kind: 'console', text: m.text().slice(0, 300) }); });
  page.on('pageerror', e => problems.push({ persona: name, kind: 'pageerror', text: String(e).slice(0, 300) }));
  page.on('response', r => { if (r.status() >= 500) problems.push({ persona: name, kind: 'http5xx', text: `${r.status()} ${r.url()}` }); });
  const P = {
    name, page, ctx,
    async step(task, fn) {
      const t0 = Date.now();
      try { const note = await fn(); log.push({ persona: name, at: at(), task, ok: true, ms: Date.now() - t0, note: note ?? '' }); }
      catch (e) {
        log.push({ persona: name, at: at(), task, ok: false, ms: Date.now() - t0, note: String(e.message).split('\n')[0].slice(0, 200) });
        console.error(`FALHA [${name}] ${task}: ${String(e.message).split('\n').slice(0, 3).join(' / ')}`);
        await P.shot(`falha-${task}`, `Falha: ${task}`).catch(() => {});
        for (let i = 0; i < 3; i++) await page.keyboard.press('Escape').catch(() => {});
      }
    },
    async shot(slug, caption) {
      await page.waitForTimeout(350);
      const file = `${String(++n).padStart(2, '0')}-${name}-${slug.normalize('NFD').replace(/[^\w]+/g, '-').toLowerCase().slice(0, 50)}.png`;
      await page.screenshot({ path: path.join(out, file) });
      shots.push(`| ${file} | ${caption} |`);
    },
    nav: label => page.getByRole('navigation').getByText(label, { exact: true }).click(),
    async select(label, option, { within = page } = {}) {
      const input = within.getByRole('combobox', { name: L(label) }).first();
      await input.click();
      if (await input.isEditable()) { await input.fill(''); await input.pressSequentially(option.slice(0, 6), { delay: 40 }); }
      await page.getByRole('option', { name: option }).first().click();
    },
    async money(label, value, { within = page } = {}) {
      const input = within.getByLabel(L(label)).first();
      await input.click(); await input.fill(''); await input.pressSequentially(String(value), { delay: 40 }); await input.blur();
    },
    async login(user) {
      await page.goto(origin + '/ui/');
      await page.getByLabel(L('Usuário')).fill(user);
      await page.locator('#login-pass').fill(PASS[user]);
      await page.getByRole('button', { name: 'Entrar' }).click();
      await page.getByText(/^Olá,/).waitFor();
    },
    api: (route, method = 'GET', body) => page.evaluate(async ([route, method, body]) => {
      const r = await fetch(route, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify({ commandId: crypto.randomUUID(), ...body }) : undefined });
      return { status: r.status, body: await r.json() };
    }, [route, method, body]),
  };
  return P;
}

/* ======================================================================
 * Persona 1: Carlos, dono. Instala e configura sozinho, pela tela.
 * ====================================================================== */
const carlos = await persona('carlos');
const cp = carlos.page;
await carlos.step('primeiro acesso pela tela', async () => {
  await cp.goto(origin + '/ui/');
  await cp.getByLabel('Nome da barbearia').fill('Barbearia Navalha de Ouro');
  await cp.getByLabel('Seu nome').fill('Carlos Mendes');
  await cp.getByLabel('Usuário').fill('carlos');
  await cp.locator('#setup-pass').fill(PASS.carlos); // senha: campo com botão de mostrar, o rótulo não basta
  await cp.locator('#setup-confirm').fill(PASS.carlos);
  await cp.getByRole('button', { name: 'Criar conta e entrar' }).click();
  await cp.getByText('Primeiros passos').waitFor();
});
await carlos.shot('primeiros-passos', 'Carlos (dono) entra pela primeira vez: a lista "Primeiros passos" guia a configuração.');

await carlos.step('cadastrar serviço pela tela', async () => {
  await carlos.nav('Serviços');
  await cp.getByRole('button', { name: /Novo serviço|Novo/ }).first().click();
  await cp.getByLabel(L('Nome')).fill('Corte degradê');
  await carlos.money('Preço', '45');
  await cp.getByRole('button', { name: /^Salvar|^Cadastrar/ }).first().click();
  await cp.getByText('Corte degradê').first().waitFor();
});
await carlos.step('cadastrar barbeiro com jornada pela tela', async () => {
  await carlos.nav('Barbeiros');
  await cp.getByRole('button', { name: /Novo barbeiro|Novo/ }).first().click();
  await cp.getByLabel(L('Nome')).fill('Rafael Lima');
  await cp.getByRole('tab', { name: 'Jornada' }).click();
  for (const d of [0, 1]) { const box = cp.locator(`#day-${d}`); if (await box.isChecked()) await box.uncheck(); }
  for (const d of [2, 3, 4, 5, 6]) { const box = cp.locator(`#day-${d}`); if (!(await box.isChecked())) await box.check(); }
  const extra = cp.getByRole('button', { name: '+ período' }).first();
  if (await cp.locator('#day-2-b-s').count() === 0 && await extra.count()) await cp.locator('#day-2').locator('xpath=ancestor::div[contains(@class,"mantine-Group-root")][1]').getByRole('button', { name: '+ período' }).click();
  const copy = cp.locator('#day-copy');
  if (await copy.count()) await copy.click();
  await carlos.shot('cadastro-barbeiro', (await copy.count()) ? 'Jornada: Carlos marca terça a sábado, acerta a terça (9h às 12h e 13h às 19h) e usa o mesmo horário nos outros dias.' : 'Cadastro de barbeiro: jornada por dia da semana. Carlos procura onde dizer "terça a sábado, 9h às 19h, almoço 12h às 13h".');
  await cp.getByRole('button', { name: /^Salvar|^Cadastrar/ }).first().click();
  await cp.getByText('Rafael Lima').first().waitFor();
});

// O resto do cadastro vem pela API (o foco do piloto é o dia a dia).
const svc = {}, bar = {}, prd = {};
const c = (r, m, b) => carlos.api(r, m, b).then(x => { if (x.status >= 400) throw new Error(`${m} ${r}: ${x.body.message}`); return x.body; });
const list = await c('/api/services');
svc.corte = list.find(s => s.name === 'Corte degradê').id;
svc.barba = (await c('/api/services', 'POST', { name: 'Barba completa', category: 'Barba', priceCents: 3500, durationMin: 25 })).id;
svc.sobr = (await c('/api/services', 'POST', { name: 'Sobrancelha', category: 'Rosto', priceCents: 1500, durationMin: 10 })).id;
svc.combo = (await c('/api/services', 'POST', { name: 'Corte + Barba', isCombo: true, priceCents: 7000, durationMin: 55, comboItems: [svc.corte, svc.barba] })).id;
const week = (days, a = [540, 720], b = [780, 1140]) => days.flatMap(weekday => [{ weekday, start: a[0], end: a[1] }, { weekday, start: b[0], end: b[1] }]);
const barbers = await c('/api/barbers');
const rafaRow = barbers.find(b => b.name === 'Rafael Lima');
bar.rafa = rafaRow?.id;
if (bar.rafa) await c(`/api/barbers/${bar.rafa}`, 'PATCH', { revision: rafaRow.revision, schedule: week([2, 3, 4, 5, 6]), commissionBp: 4500 });
else bar.rafa = (await c('/api/barbers', 'POST', { name: 'Rafael Lima', color: '#e8590c', commissionBp: 4500, schedule: week([2, 3, 4, 5, 6]) })).id;
bar.diego = (await c('/api/barbers', 'POST', { name: 'Diego Ramos', color: '#2f9e44', schedule: week([2, 3, 4, 5, 6], [600, 720], [780, 1200]) })).id;
bar.bruno = (await c('/api/barbers', 'POST', { name: 'Bruno Costa', color: '#7048e8', schedule: week([4, 5, 6]) })).id;
prd.pomada = (await c('/api/products', 'POST', { name: 'Pomada modeladora 120 g', costCents: 1800, priceCents: 3990, minStock: 5, barcode: '7890000000118' })).id;
prd.cerveja = (await c('/api/products', 'POST', { name: 'Cerveja long neck', costCents: 450, priceCents: 1200, minStock: 12 })).id;
await c('/api/stock/movements', 'POST', { productId: prd.pomada, kind: 'entry', qty: 6, unitCostCents: 1800, reason: 'Contagem inicial' });
const cli = {};
for (const [k, name, phone] of [['joao', 'João da Silva', '(31) 97777-1000'], ['pedro', 'Pedro Henrique Souza', '(31) 97777-1037'], ['lucas', 'Lucas Andrade', '(31) 97777-1074'],
  ['gabriel', 'Gabriel Martins', '(31) 97777-1111'], ['thiago', 'Thiago Rocha', '(31) 97777-1148'], ['felipe', 'Felipe Nogueira', '(31) 97777-1185'], ['andre', 'André Luiz Campos', '(31) 97777-1222'],
  ['mateus', 'Matheus Cardoso', '(31) 97777-1259'], ['vini', 'Vinícius Barros', '(31) 97777-1296'], ['edu', 'Eduardo Pires', '(31) 97777-1333']])
  cli[k] = (await c('/api/clients', 'POST', { name, phone })).id;
for (const [u, name, role] of [['ana', 'Ana Souza', 'reception'], ['julia', 'Júlia Prado', 'reception'], ['bruno', 'Bruno Costa', 'barber']])
  await c('/api/operators', 'POST', { username: u, password: PASS[u], displayName: name, role });
const ag = [['joao', 'rafa', '09:00', ['corte']], ['pedro', 'diego', '10:00', ['combo']], ['lucas', 'rafa', '10:00', ['corte', 'sobr']], ['gabriel', 'bruno', '10:30', ['barba']],
  ['thiago', 'rafa', '11:00', ['corte']], ['felipe', 'diego', '11:00', ['corte']], ['andre', 'bruno', '15:00', ['combo']], ['mateus', 'rafa', '13:00', ['barba']],
  ['vini', 'diego', '13:30', ['corte']], ['edu', 'bruno', '14:00', ['corte']]];
const appt = {};
for (const [k, b, start, s] of ag) appt[k] = (await c('/api/appointments', 'POST', { clientId: cli[k], barberId: bar[b], date: DAY, start, serviceIds: s.map(x => svc[x]) })).id;

/* ======================================================================
 * Persona 2: Ana, recepcionista nova e pouco técnica.
 * ====================================================================== */
const ana = await persona('ana');
const ap = ana.page;
await ana.step('entrar com o usuário dela', () => ana.login('ana'));
await ana.shot('inicio-recepcao', 'Ana (recepção, primeiro dia) entra: vê o painel do dia e o aviso de caixa fechado.');

// 09h05: João chega antes de ela abrir o caixa.
advance(15);
await ana.step('cliente chegou: marcar na agenda', async () => {
  await ana.nav('Agenda');
  await ap.getByText('João da Silva').first().click();
  await ap.getByRole('button', { name: 'Chegou' }).click();
  await ap.getByRole('button', { name: /Abrir comanda/ }).waitFor();
});
await ana.step('abrir comanda pela agenda', async () => {
  await ap.getByRole('button', { name: /Abrir comanda/ }).click();
  await ap.getByText(/Comanda nº/).first().waitFor();
});
await ana.step('acrescentar barba que o cliente pediu na hora', async () => {
  await ana.select('Serviço', 'Barba completa');
  await ap.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await ap.getByText('Barba completa').first().waitFor();
});
await ana.step('digitar gorjeta e ir direto em Receber (sem clicar Aplicar)', async () => {
  await ana.money('Gorjeta', '10');
  await ap.getByRole('button', { name: 'Receber' }).click();
  await ap.getByText(/Receber · comanda/).waitFor();
  const due = await ap.getByRole('dialog').getByText(/R\$/).first().innerText();
  return `valor a pagar na tela de receber: ${due}`;
});
await ana.shot('gorjeta-nao-aplicada', 'Ana digitou a gorjeta de R$ 10 e foi direto em Receber: a gorjeta não entrou no valor (faltou clicar em "Aplicar").');
await ana.step('receber em dinheiro com o caixa ainda fechado', async () => {
  await ap.getByRole('button', { name: 'Dinheiro' }).click();
  await ana.money('Recebido', '100', { within: ap.getByRole('dialog') });
  await ap.getByRole('button', { name: 'Fechar comanda' }).click();
  await ap.getByText('O caixa está fechado').first().waitFor();
});
await ana.shot('caixa-fechado-ao-receber', 'Só na hora de fechar a comanda ela descobre que o caixa não foi aberto.');
await ana.step('abrir o caixa e voltar para a comanda', async () => {
  await ap.getByRole('dialog').getByRole('button', { name: 'Abrir caixa' }).click();
  await ana.money('Troco inicial', '150');
  await ap.getByRole('button', { name: 'Abrir caixa' }).click();
  await ap.getByRole('button', { name: /Sangria/ }).waitFor();
  await ana.nav('Comandas');
  await ap.getByText(/João da Silva/).first().click();
  await ap.getByRole('button', { name: 'Receber' }).click();
  await ap.getByRole('button', { name: 'Dinheiro' }).click();
  await ana.money('Recebido', '100', { within: ap.getByRole('dialog') });
  await ap.getByRole('button', { name: 'Fechar comanda' }).click();
  await ap.getByText(/fechada/).first().waitFor();
});
const joaoK = (await ana.api('/api/comandas')).body.find(k => k.clientName === 'João da Silva');
log.push({ persona: 'ana', at: at(), task: 'conferir: gorjeta entrou?', ok: joaoK?.tipCents === 1000, ms: 0, note: `gorjeta gravada: ${(joaoK?.tipCents ?? 0) / 100}` });

// Telefone: cliente novo quer horário.
advance(20);
await ana.step('agendar cliente novo pelo telefone (sem cadastro)', async () => {
  await ana.nav('Agenda');
  await ap.getByRole('button', { name: 'Agendar' }).click();
  const dlg = ap.getByRole('dialog');
  const client = dlg.getByRole('combobox', { name: L('Cliente') });
  await client.click(); await client.pressSequentially('Marcos Vinícius', { delay: 40 });
  await ap.getByRole('option', { name: /Sem cadastro/ }).click();
  await ana.select('Barbeiro', 'Diego Ramos', { within: dlg });
  const svcIn = dlg.getByRole('textbox', { name: L('Serviços') }).or(dlg.getByLabel(L('Serviços'))).first(); await svcIn.click(); await svcIn.pressSequentially('Corte', { delay: 40 });
  await ap.getByRole('option', { name: 'Corte degradê' }).click();
  await ap.keyboard.press('Escape');
  await dlg.getByText('15:00', { exact: true }).click();
  const phone = dlg.getByLabel(/Celular do cliente novo/);
  if (await phone.count()) await phone.fill('(11) 98888-1234');
  await ana.shot('agendar-sem-cadastro', (await phone.count()) ? 'Cliente novo pelo telefone: agora dá para anotar o celular, e o cadastro é criado junto.' : 'Cliente novo pelo telefone: dá para agendar "sem cadastro", mas não há onde anotar o celular dele.');
  await dlg.getByRole('button', { name: 'Agendar' }).click();
  await ap.getByText(/Marcos Vinícius agendado/).waitFor();
});
await ana.step('desconto de 15% para cliente amigo (acima do limite)', async () => {
  await ap.getByText('Pedro Henrique Souza').first().click();
  await ap.getByRole('button', { name: 'Chegou' }).click();
  await ap.getByRole('button', { name: /Abrir comanda/ }).click();
  await ap.getByText(/Comanda nº/).first().waitFor();
  await ana.money('Desconto', '15');
  await ap.getByRole('button', { name: 'Aplicar' }).first().click();
  const reason = ap.locator('#appr-reason');
  await ap.getByText(/Precisa do administrador|Desconto acima do limite/).first().waitFor();
  if (!(await reason.count())) return 'só com a senha do administrador: sem o dono, a Ana fica travada';
  await reason.fill('Cliente amigo do Carlos');
  await ana.shot('desconto-com-motivo', 'Desconto acima do limite sem o dono: a Ana escreve o motivo e segue. O Carlos vê depois no Início.');
  await ap.locator('#appr-ok').click();
  await reason.waitFor({ state: 'detached' });
  return 'liberado com motivo';
});
await ana.ctx.close();

/* ======================================================================
 * Persona 3: Júlia, recepcionista experiente e apressada (pico do meio-dia).
 * ====================================================================== */
advance(80);
const julia = await persona('julia');
const jp = julia.page;
await julia.step('entrar', () => julia.login('julia'));
await julia.step('cliente sem hora marcada: nova comanda direto', async () => {
  await julia.nav('Comandas');
  await jp.getByRole('button', { name: 'Nova comanda' }).click();
  await jp.getByText(/Comanda nº/).first().waitFor();
  const header = await jp.getByText(/Cliente avulso/).first().innerText();
  await julia.select('Serviço', 'Corte degradê');
  await jp.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await jp.getByText('Corte degradê').first().waitFor();
  return `cabeçalho: "${header}" (sem campo para o nome do cliente)`;
});
await julia.shot('comanda-avulsa', 'Cliente sem hora marcada: a comanda abre como "Cliente avulso" e não há onde pôr o nome nem ligar a um cliente cadastrado.');
await julia.step('vender produto pelo código de barras', async () => {
  const prod = jp.getByRole('combobox', { name: L('Produto (nome ou código de barras)') });
  await prod.click(); await prod.pressSequentially('7890000000118', { delay: 20 });
  await jp.getByRole('option').first().click();
  await jp.getByText('Pomada modeladora 120 g').first().waitFor();
});
await julia.step('pagamento dividido: R$ 50 no Pix e o resto no cartão', async () => {
  await jp.getByRole('button', { name: 'Receber' }).click();
  const dlg = jp.getByRole('dialog');
  await dlg.getByRole('button', { name: 'Pix' }).click();
  await julia.money('Valor', '50', { within: dlg });
  await dlg.getByRole('button', { name: 'Débito' }).click();
  await dlg.getByText('Tudo certo').waitFor();
  await julia.shot('pagamento-dividido', 'Pagamento dividido: Pix de R$ 50 e o restante no débito, preenchido sozinho.');
  // Apressada: clique duplo em "Fechar comanda".
  await dlg.getByRole('button', { name: 'Fechar comanda' }).dblclick();
  await jp.getByText(/fechada/).first().waitFor();
});
const closedAvulsas = (await julia.api('/api/comandas')).body.filter(k => k.clientName === 'Cliente avulso' && k.status === 'closed').length;
log.push({ persona: 'julia', at: at(), task: 'conferir: clique duplo não fechou duas vezes', ok: closedAvulsas === 1, ms: 0, note: `${closedAvulsas} comanda(s) avulsa(s) fechada(s)` });

await julia.step('cliente atrasado: remarcar para mais tarde', async () => {
  await julia.nav('Agenda');
  await jp.getByText('Thiago Rocha').first().click();
  await jp.getByRole('button', { name: /Editar \/ remarcar/ }).click();
  const dlg = jp.getByRole('dialog');
  await dlg.getByText('16:00', { exact: true }).click();
  await dlg.getByRole('button', { name: 'Salvar' }).click();
  await jp.getByText(/Agendamento alterado/).waitFor();
});
await julia.step('marcar falta', async () => {
  await jp.getByText('Felipe Nogueira').first().click();
  await jp.getByRole('button', { name: 'Faltou' }).click();
  await jp.getByText(/1 faltas|faltas/).first().waitFor();
});
await julia.step('encaixe no horário ocupado (pede senha do dono)', async () => {
  await jp.keyboard.press('Escape'); await jp.waitForTimeout(400);
  await jp.getByRole('button', { name: 'Agendar' }).click();
  const dlg = jp.getByRole('dialog');
  const client = dlg.getByRole('combobox', { name: L('Cliente') });
  await client.click(); await client.pressSequentially('Eduardo', { delay: 40 });
  await jp.getByRole('option', { name: /Eduardo Pires/ }).click();
  await julia.select('Barbeiro', 'Rafael Lima', { within: dlg });
  const svcIn = dlg.getByRole('textbox', { name: L('Serviços') }).or(dlg.getByLabel(L('Serviços'))).first(); await svcIn.click(); await svcIn.pressSequentially('Sobr', { delay: 40 });
  await jp.getByRole('option', { name: 'Sobrancelha' }).click(); await jp.keyboard.press('Escape');
  const hora = dlg.getByLabel(L('Horário')).first();
  if (await hora.getAttribute('type') === 'time') await hora.fill('13:00'); else { await hora.click(); await hora.pressSequentially('1300', { delay: 60 }); }
  await dlg.getByRole('button', { name: 'Agendar' }).click();
  await jp.getByText('Horário ocupado').waitFor();
  await julia.shot('horario-ocupado', 'Horário ocupado: o sistema sugere os próximos livres ou o encaixe, agora com um motivo quando o dono não está.');
  const reason = jp.locator('#guard-reason');
  if (!(await reason.count())) { await jp.keyboard.press('Escape'); await jp.keyboard.press('Escape'); return 'encaixe só com a senha do administrador'; }
  await reason.fill('O Rafael aceitou atender os dois');
  await jp.locator('#guard-overbook').click();
  await jp.getByText(/agendado/).first().waitFor();
  return 'encaixe feito com motivo';
});

// Duas recepcionistas mexendo na mesma comanda (dois computadores ou duas abas).
await julia.step('mesma comanda aberta em duas abas', async () => {
  const k = (await julia.api('/api/comandas', 'POST', { appointmentId: appt.lucas })).body;
  const tab2 = await julia.ctx.newPage();
  await jp.goto(`${origin}/ui/#comandas/${k.id}`); await tab2.goto(`${origin}/ui/#comandas/${k.id}`);
  await jp.getByText(/Comanda nº/).first().waitFor(); await tab2.getByText(/Comanda nº/).first().waitFor();
  const p1 = jp.getByRole('combobox', { name: L('Produto (nome ou código de barras)') }); await p1.click(); await p1.pressSequentially('Cerveja', { delay: 20 }); await jp.getByRole('option').first().click();
  await jp.getByText('Cerveja long neck').first().waitFor();
  const p2 = tab2.getByRole('combobox', { name: L('Produto (nome ou código de barras)') }); await p2.click(); await p2.pressSequentially('Pomada', { delay: 20 }); await tab2.getByRole('option').first().click();
  await tab2.waitForTimeout(800);
  const msg = await tab2.getByRole('alert').allInnerTexts().catch(() => []);
  await tab2.screenshot({ path: path.join(out, `${String(++n).padStart(2, '0')}-julia-duas-abas.png`) });
  shots.push(`| ${String(n).padStart(2, '0')}-julia-duas-abas.png | A mesma comanda alterada em duas abas: a segunda recebe o aviso de que mudou e não sobrescreve a primeira. |`);
  await tab2.close();
  return `aviso na 2ª aba: ${msg.join(' | ').slice(0, 160) || '(nenhum)'}`;
});
await julia.ctx.close();

/* ======================================================================
 * Persona 4: Bruno, barbeiro iniciante, abre o sistema no intervalo.
 * ====================================================================== */
const bruno = await persona('bruno');
const bp = bruno.page;
await bruno.step('entrar', async () => {
  await bp.goto(origin + '/ui/');
  await bp.getByLabel('Usuário').fill('bruno'); await bp.locator('#login-pass').fill(PASS.bruno);
  await bp.getByRole('button', { name: 'Entrar' }).click();
  await bp.getByText(/^Olá,/).waitFor();
});
await bruno.shot('inicio-barbeiro', 'Bruno (barbeiro) entra: vê os atendimentos dele de hoje e quanto tem a receber.');
await bruno.step('ver só a minha agenda de hoje', async () => {
  await bruno.nav('Agenda');
  await bp.getByRole('button', { name: 'Fila de espera' }).waitFor();
  const only = bp.getByLabel('Só a minha agenda');
  if (!(await only.count())) return 'vê a agenda de todos os barbeiros, sem filtro "só a minha"';
  const others = await bp.getByText('Rafael Lima').count();
  return others ? 'o filtro existe, mas ainda mostra os outros' : 'abre só com a coluna dele (dá para ver todos no botão)';
});
await bruno.shot('agenda-barbeiro', 'Na agenda ele vê só a coluna dele; o botão "Só a minha agenda" mostra os outros.');
await bruno.step('ver quanto já ganhou de comissão', async () => {
  const nav = await bp.getByRole('navigation').innerText();
  if (!/comiss/i.test(nav)) throw new Error('não existe menu de comissões para o barbeiro');
  await bruno.nav('Minhas comissões');
  await bp.getByText(/A pagar|Fica devendo/).first().waitFor();
});
await bruno.shot('minhas-comissoes', 'Minhas comissões: o extrato do Bruno desde o último acerto.');
await bruno.ctx.close();

/* ======================================================================
 * Persona 5: Carlos no fim do dia (fecha caixa, confere números, faz backup).
 * Antes, um dia intenso: o restante da agenda é atendido pela API.
 * ====================================================================== */
advance(300);
const done = [];
for (const k of ['gabriel', 'andre', 'mateus', 'vini', 'edu']) {
  const r = await c('/api/comandas', 'POST', { appointmentId: appt[k] });
  const closedK = await c(`/api/comandas/${r.id}/close`, 'POST', { revision: r.revision, payments: [{ method: k === 'vini' ? 'cash' : 'pix', amountCents: r.dueCents }] });
  done.push(closedK.number);
}
const carlos2 = await persona('carlos-fim-do-dia');
const cp2 = carlos2.page;
await carlos2.step('entrar', () => carlos2.login('carlos'));
await carlos2.shot('painel-fim-do-dia', 'Carlos no fim do dia: faturamento, atendimentos e comissões pendentes no Início.');
await carlos2.step('fechar o caixa com diferença de R$ 5', async () => {
  await carlos2.nav('Caixa');
  const expected = (await carlos2.api('/api/cash')).body.current;
  await cp2.getByRole('button', { name: 'Fechar caixa' }).click();
  const dlg = cp2.getByRole('dialog');
  const cents = (expected?.expected?.cash ?? 0) - 500;
  await carlos2.money('Quanto você contou em dinheiro', (cents / 100).toFixed(2).replace('.', ','), { within: dlg });
  await carlos2.shot('fechar-caixa-diferenca', 'Fechamento do caixa com R$ 5 a menos: o sistema mostra a diferença e pede uma observação.');
  const note = dlg.getByLabel(/Observação/);
  if (await note.count()) await note.fill('Troco errado no almoço');
  const ignore = dlg.getByLabel('Fechar mesmo com comandas abertas');
  await dlg.getByRole('button', { name: 'Fechar caixa' }).click();
  await cp2.waitForTimeout(600);
  if (await ignore.count()) { await carlos2.shot('caixa-comandas-abertas', 'Ainda há comandas abertas (a do Pedro e a do Lucas): o sistema avisa antes de fechar.'); await ignore.check(); await dlg.getByRole('button', { name: 'Fechar caixa' }).click(); }
  await cp2.getByRole('button', { name: 'Abrir caixa' }).waitFor();
});
await carlos2.step('ver relatório do dia', async () => {
  await carlos2.nav('Relatórios');
  await cp2.getByText('Hoje', { exact: true }).click();
  await cp2.getByText('Faturamento por dia').waitFor();
});
await carlos2.shot('relatorio-do-dia', 'Relatório do dia para o dono.');
await carlos2.step('fazer backup antes de ir embora', async () => {
  await carlos2.nav('Backup');
  await cp2.getByRole('button', { name: 'Fazer backup agora' }).click();
  await cp2.getByText('Backup feito').waitFor();
});
await carlos2.ctx.close();

/* ======================================================================
 * Carga: um mês de movimento intenso (~40 comandas por dia) e tempo de resposta.
 * ====================================================================== */
const t0 = Date.now();
let made = 0;
const svcIds = [svc.corte, svc.barba, svc.combo, svc.sobr], barIds = [bar.rafa, bar.diego, bar.bruno];
for (let d = 1; d <= 30; d++) {
  clock = new Date(2026, 10, d, 9, 0);
  const cx = await carlos.api('/api/cash/open', 'POST', { openingCents: 15000 });
  for (let i = 0; i < 40; i++) {
    clock = new Date(2026, 10, d, 9, i * 15);
    const k = (await carlos.api('/api/comandas', 'POST', { clientName: 'Cliente ' + i })).body;
    const k2 = (await carlos.api(`/api/comandas/${k.id}`, 'PUT', { revision: k.revision, items: [{ kind: 'service', refId: svcIds[i % 4], barberId: barIds[i % 3], qty: 1 }], discount: { kind: 'pct', value: 0 }, tipCents: 0, tipBarberId: null })).body;
    const r = await carlos.api(`/api/comandas/${k2.id}/close`, 'POST', { revision: k2.revision, payments: [{ method: ['cash', 'pix', 'debit', 'credit'][i % 4], amountCents: k2.dueCents }] });
    if (r.status < 300) made++;
  }
  if (cx.status < 300) await carlos.api('/api/cash/close', 'POST', { countedCashCents: 0, note: 'carga', ignoreOpenComandas: true });
}
const seedSec = ((Date.now() - t0) / 1000).toFixed(1);
clock = new Date(2026, 11, 4, 18, 0);
const timing = {};
for (const [label, route] of [['agenda do dia', `/api/agenda?date=${DAY}`], ['painel do dia', '/api/dashboard'], ['relatório do mês', '/api/reports?from=2026-11-01&to=2026-11-30'],
  ['comissões pendentes', '/api/commissions'], ['lista de comandas', '/api/comandas']]) {
  const s = Date.now(); const r = await fetch(origin + route, { headers: { cookie: '' } }); timing[label] = { ms: Date.now() - s, status: r.status };
}
// As rotas pedem login: mede pela página logada.
const load = await persona('carga');
await load.login('carlos');
for (const label of Object.keys(timing)) {
  const route = { 'agenda do dia': `/api/agenda?date=${DAY}`, 'painel do dia': '/api/dashboard', 'relatório do mês': '/api/reports?from=2026-11-01&to=2026-11-30', 'comissões pendentes': '/api/commissions', 'lista de comandas': '/api/comandas' }[label];
  timing[label] = await load.page.evaluate(async r => { const s = performance.now(); const x = await fetch(r); await x.json(); return { ms: Math.round(performance.now() - s), status: x.status }; }, route);
}
const tRel = Date.now();
await load.nav('Relatórios'); await load.page.getByText('Mês passado').click(); await load.page.getByText('Faturamento por dia').waitFor(); await load.page.waitForTimeout(300);
timing['tela de relatórios (mês passado)'] = { ms: Date.now() - tRel, status: 200 };
await load.shot('relatorio-mes-cheio', `Relatório de um mês com ${made} comandas (carga simulada).`);
await load.ctx.close();

await carlos.ctx.close();
await browser.close(); await app.close();

/* ---------- saída ---------- */
for (const d of fs.readdirSync(out).filter(f => f.startsWith('video-'))) {
  const vids = fs.readdirSync(path.join(out, d)).filter(f => f.endsWith('.webm'));
  for (const [i, v] of vids.entries()) fs.renameSync(path.join(out, d, v), path.join(out, `${d}${i ? '-' + i : ''}.webm`));
  fs.rmSync(path.join(out, d), { recursive: true, force: true });
}
const result = { log, problems, timing, load: { comandas: made, seedSec } };
fs.writeFileSync(path.join(out, 'resultado.json'), JSON.stringify(result, null, 2));
fs.writeFileSync(path.join(out, 'capturas.md'), ['| Arquivo | O que mostra |', '|---|---|', ...shots].join('\n') + '\n');
fs.rmSync(dir, { recursive: true, force: true });
console.log(log.map(l => `${l.ok ? 'ok  ' : 'FALHA'} [${l.persona} ${l.at}] ${l.task} (${l.ms} ms) ${l.note}`).join('\n'));
console.log('problemas:', problems.length, JSON.stringify(problems.slice(0, 10), null, 1));
console.log('tempos:', JSON.stringify(timing), 'carga:', made, 'comandas em', seedSec, 's');
