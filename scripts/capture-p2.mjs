/**
 * Material da etapa P2 (agenda): prints numerados + vídeo, sempre com dados fictícios.
 * Uso: node scripts/capture-p2.mjs <pasta-de-saida>   (requer Playwright e npm run ui:build)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { createApp } from '../apps/server/src/server.mjs';

// Senhas descartáveis geradas a cada execução: não aparecem nas telas nem ficam no repositório.
const ADMIN_PASS = randomBytes(12).toString('base64url'), RECEPTION_PASS = randomBytes(12).toString('base64url');
const out = path.resolve(process.argv[2] ?? 'midia/p2');
const only = process.argv[3]; // "preview" = só o print da agenda, para ajustar layout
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
const setTime = async hhmm => { await page.locator('#ap-start').click(); await page.keyboard.type(hhmm, { delay: 60 }); };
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

/* Recepção entra */
await page.evaluate(pass => fetch('/api/auth/logout', { method: 'POST' }), null);
await page.evaluate(pass => fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'ana', password: pass }) }), RECEPTION_PASS);
await page.goto(origin + '/ui/#agenda'); await page.reload();
await page.getByText('Pedro Henrique Souza').first().waitFor();
await shot('agenda-dia', 'Agenda do dia: uma linha por barbeiro com a jornada, cor de cada um, situação de cada atendimento e bloqueios (dentista do Bruno) ao fundo.');
if (only) { await browser.close(); await app.close(); process.exit(0); }
const slot = (barber, hhmm) => page.locator(`[aria-label^="Horário livre ${barber} ${DAY} ${hhmm}:00"]`);

/* 1. Novo agendamento clicando num horário vazio */
await slot('Rafael Lima', '13:00').scrollIntoViewIfNeeded();
await slot('Rafael Lima', '13:00').click();
await page.locator('#ap-client').click();
await page.locator('#ap-client').pressSequentially('joao', { delay: 40 });
await page.getByRole('option', { name: /João da Silva/ }).click();
await page.locator('#ap-services').click();
await page.getByRole('option', { name: 'Corte degradê' }).click();
await page.getByRole('option', { name: 'Sobrancelha' }).click();
await page.keyboard.press('Escape');
await shot('novo-agendamento', 'Clique num horário vazio: barbeiro e hora já vêm preenchidos. Busca o cliente sem acento, soma duração e preço e mostra os horários livres do barbeiro.');
await page.locator('#ap-save').click();
await page.getByText('João da Silva agendado às 13:00').waitFor();

/* 2. Horário ocupado: sugestões */
await page.locator('#ag-new').click();
await page.locator('#ap-client').click();
await page.locator('#ap-client').pressSequentially('Renato Alves', { delay: 30 });
await page.getByRole('option', { name: /Sem cadastro/ }).click();
await page.locator('#ap-barber').click(); await page.getByRole('option', { name: 'Rafael Lima' }).click();
await setTime('1410');
await page.locator('#ap-services').click(); await page.getByRole('option', { name: 'Corte degradê' }).click(); await page.keyboard.press('Escape');
await page.locator('#ap-save').click();
await page.getByText('Horário ocupado').waitFor();
await shot('horario-ocupado', 'Horário ocupado: o sistema não deixa marcar por cima. Sugere os próximos horários livres ou um encaixe, que só passa com a senha do administrador.');
await page.locator('.mantine-Chip-root').first().click();
await page.locator('#ap-save').click();
await page.getByText(/Renato Alves agendado/).waitFor();

/* 3. Fora da jornada */
await page.locator('#ag-new').click();
await page.locator('#ap-client').click(); await page.locator('#ap-client').pressSequentially('Igor', { delay: 30 });
await page.getByRole('option', { name: /Sem cadastro/ }).click();
await page.locator('#ap-barber').click(); await page.getByRole('option', { name: 'Bruno Costa' }).click();
await setTime('1530');
await page.locator('#ap-services').click(); await page.getByRole('option', { name: 'Barba completa' }).click(); await page.keyboard.press('Escape');
await page.locator('#ap-save').click();
await page.getByText('Fora do horário').waitFor();
await shot('fora-do-horario', 'Bloqueio do Bruno (dentista): pede confirmação antes de agendar mesmo assim.');
await page.getByRole('button', { name: 'Voltar' }).click();
await page.getByRole('button', { name: 'Cancelar' }).click();

/* 4. Arrastar para outro barbeiro */
const gab = page.locator('[title="Gabriel Martins"]');
await gab.scrollIntoViewIfNeeded();
await gab.dragTo(slot('Diego Ramos', '11:15'), { sourcePosition: { x: 8, y: 20 }, targetPosition: { x: 4, y: 20 } });
await page.getByText('Gabriel Martins passou para 11:15').waitFor();
await shot('arrastou', 'Arrastar e soltar: Gabriel passou do Rafael para o Diego às 11:15. O servidor confere conflito e jornada antes de gravar.');

/* 5. Detalhes, WhatsApp e situação */
await page.locator('[title="Thiago Rocha"]').click();
await page.locator('#st-arrived').waitFor();
await shot('atendimento', 'Detalhe do atendimento: serviços, valor previsto, botão de confirmar pelo WhatsApp com mensagem pronta e os próximos passos (chegou, iniciar, concluir).');
await page.locator('#st-arrived').click();
await page.waitForTimeout(400);
await page.locator('#st-cancel').click();
await page.locator('#cancel-reason').fill('Cliente pediu para desmarcar pelo WhatsApp');
await shot('cancelar', 'Cancelar exige motivo, que fica no histórico do cliente e na auditoria.');
await page.locator('#cancel-ok').click();
await page.keyboard.press('Escape');

/* 6. Fila de espera */
await page.locator('#ag-wait').click();
await page.getByText('Marcos Vinícius').waitFor();
await shot('fila-de-espera', 'Fila de espera: quem quer um horário que ainda não existe. "Agendar" abre o formulário já preenchido.');
await page.locator('.mantine-Drawer-content').getByRole('button', { name: 'Agendar' }).first().click();
await setTime('1730');
await page.waitForTimeout(400);
await page.locator('#ap-save').click();
await page.getByText(/Marcos Vinícius agendado/).waitFor();
await page.locator('[aria-label="Escolher dia"]').scrollIntoViewIfNeeded();
await page.locator('[title="Felipe Nogueira"]').scrollIntoViewIfNeeded();
await shot('agenda-tarde', 'Tarde do dia com o encaixe da fila de espera (Marcos às 17:30) e o bloqueio do Bruno ao fundo.');

const video = await page.video().path();
await ctx.close();
fs.renameSync(video, path.join(out, 'fluxo-agenda.webm'));
await browser.close(); await app.close();
fs.writeFileSync(path.join(out, 'capturas.md'), ['| Arquivo | O que mostra |', '|---|---|', ...captions, '| fluxo-agenda.webm | Vídeo de todo o fluxo acima, em tempo real. |', ''].join('\n'));
console.log('Material salvo em', out);
