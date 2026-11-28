/**
 * Material da etapa P1 (cadastros): prints numerados + vídeo, sempre com dados fictícios.
 * Uso: node scripts/capture-p1.mjs <pasta-de-saida>   (requer Playwright e npm run ui:build)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { createApp } from '../apps/server/src/server.mjs';

// Senhas descartáveis geradas a cada execução: nunca aparecem nas telas e não ficam no repositório.
const ADMIN_PASS = randomBytes(12).toString('base64url'), RECEPTION_PASS = randomBytes(12).toString('base64url');
const out = path.resolve(process.argv[2] ?? 'midia/p1');
fs.mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-media-'));
const app = createApp({ dataPath: path.join(dir, 'barbearia.db'), autoBackup: false });
const origin = await app.listen({ port: 0 });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1366, height: 800 }, deviceScaleFactor: 2, recordVideo: { dir: out, size: { width: 1366, height: 800 } }, locale: 'pt-BR' });
const page = await ctx.newPage();
const captions = []; let n = 0;
const shot = async (name, caption) => {
  await page.waitForTimeout(500);
  const file = `${String(++n).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: path.join(out, file) });
  captions.push(`| ${file} | ${caption} |`);
};
const type = async (sel, text) => { const l = page.locator(sel); await l.click(); await l.pressSequentially(String(text), { delay: 30 }); };
const nav = async label => { await page.locator('.mantine-AppShell-navbar').getByText(label, { exact: true }).click(); await page.waitForTimeout(300); };
// Chamadas diretas à API, no mesmo navegador (mesmo cookie), para semear o que não precisa aparecer sendo digitado.
const call = (route, method, body) => page.evaluate(async ([route, method, body]) => {
  const r = await fetch(route, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ commandId: crypto.randomUUID(), ...body }) });
  return r.json();
}, [route, method, body]);

await page.goto(origin + '/ui/');
await page.getByText('Primeiro acesso').waitFor();
await page.evaluate(pass => fetch('/api/auth/setup', { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'carlos', password: pass, displayName: 'Carlos Mendes', shopName: 'Barbearia Navalha de Ouro' }) }), ADMIN_PASS);
await page.reload();
await page.getByText('Olá, Carlos').waitFor();
await shot('inicio-cadastros', 'Início: Cadastros marcado como pronto e novos primeiros passos (serviços, barbeiros, importar clientes).');

/* Serviços */
const barba = await call('/api/services', 'POST', { name: 'Barba completa', category: 'Barba', priceCents: 3500, durationMin: 25, commissionBp: 5000 });
await call('/api/services', 'POST', { name: 'Sobrancelha', category: 'Rosto', priceCents: 1500, durationMin: 10 });
await call('/api/services', 'POST', { name: 'Pigmentação', category: 'Cabelo', priceCents: 3000, durationMin: 20 });
await call('/api/services', 'POST', { name: 'Corte infantil', category: 'Cabelo', priceCents: 3500, durationMin: 25 });
await nav('Serviços');
await page.getByRole('button', { name: 'Novo serviço' }).click();
await type('#svc-name', 'Corte degradê');
await type('#svc-cat', 'Cabelo'); await page.keyboard.press('Escape');
await type('#svc-price', '45');
await page.locator('#svc-dur').fill(''); await type('#svc-dur', '30');
await shot('servico-novo', 'Novo serviço: preço, duração em múltiplos de 5 minutos e comissão. Comissão vazia herda a do barbeiro ou a da barbearia.');
await page.locator('#svc-save').click();
await page.getByText('Serviço salvo').waitFor();
await page.getByRole('button', { name: 'Novo serviço' }).click();
await page.locator('#svc-combo').click({ force: true });
await page.locator('#svc-items').click();
await page.getByRole('option', { name: /Corte degradê/ }).click();
await page.getByRole('option', { name: /Barba completa/ }).click();
await page.keyboard.press('Escape');
await type('#svc-name', 'Corte + Barba');
await page.locator('#svc-price').fill(''); await type('#svc-price', '70');
await page.locator('#svc-name').click();
await shot('combo-novo', 'Combo: escolhe os serviços, a duração soma sozinha e a tela mostra quanto o cliente economiza.');
await page.locator('#svc-save').click();
await page.getByText('Combo salvo').waitFor();
await shot('servicos-lista', 'Tabela de serviços e combos, com comissão própria ou "padrão".');

/* Barbeiros */
await nav('Barbeiros');
await page.getByRole('button', { name: 'Novo barbeiro' }).click();
await type('#brb-name', 'Rafael Lima');
await type('#brb-phone', '(31) 98888-0101');
await page.locator('#brb-color').fill('#e8590c');
await type('#brb-comm', '45');
await shot('barbeiro-dados', 'Novo barbeiro: celular, cor da coluna na agenda e comissão padrão dele.');
await page.locator('#brb-tab-week').click();
await page.locator('#day-1').click({ force: true });
await shot('barbeiro-jornada', 'Jornada semanal com manhã e tarde. O intervalo entre os períodos é o almoço; o total de horas aparece embaixo.');
await page.locator('#brb-tab-svc').click();
await type('[aria-label="Preço de Corte degradê"]', '55');
await type('[aria-label="Comissão de Corte degradê"]', '50');
await page.getByLabel('Faz Pigmentação').click({ force: true });
await shot('barbeiro-servicos', 'Exceções por barbeiro: o Rafael cobra R$ 55 no degradê com 50% de comissão e não faz pigmentação.');
await page.locator('#brb-save').click();
await page.getByText('Barbeiro salvo').waitFor();
const week = [2, 3, 4, 5, 6].flatMap(weekday => [{ weekday, start: 540, end: 720 }, { weekday, start: 780, end: 1140 }]);
await call('/api/barbers', 'POST', { name: 'Diego Ramos', phone: '(31) 98888-0202', color: '#2f9e44', schedule: week });
await call('/api/barbers', 'POST', { name: 'Bruno Costa', phone: '(31) 98888-0303', color: '#7048e8', commissionBp: 4000, schedule: week.filter(i => i.weekday >= 4) });
await page.reload(); await page.getByText('Bruno Costa').waitFor();
await page.getByRole('button', { name: 'Novo bloqueio' }).click();
await page.locator('#off-date').fill('2026-12-25');
await type('#off-reason', 'Natal');
await shot('bloqueio-novo', 'Bloqueio da barbearia toda no Natal. Também serve para folga, férias ou consulta de um barbeiro só.');
await page.locator('#off-save').click();
await page.getByText('Bloqueio criado').waitFor();
await shot('barbeiros-lista', 'Barbeiros com a cor da agenda, a jornada resumida e a lista de folgas e bloqueios.');

/* Produtos */
await call('/api/products', 'POST', { name: 'Óleo para barba 30 ml', category: 'Barba', barcode: '7890000000101', costCents: 1900, priceCents: 4500, minStock: 4 });
await call('/api/products', 'POST', { name: 'Shampoo anticaspa', category: 'Cabelo', costCents: 2100, priceCents: 3900, minStock: 3 });
await call('/api/products', 'POST', { name: 'Cerveja long neck', category: 'Bebidas', costCents: 450, priceCents: 1200, commissionBp: 0, minStock: 12 });
await nav('Produtos');
await page.getByRole('button', { name: 'Novo produto' }).click();
await type('#prd-name', 'Pomada modeladora 120 g');
await type('#prd-cat', 'Finalizadores'); await page.keyboard.press('Escape');
await type('#prd-barcode', '7890000000118');
await type('#prd-cost', '18');
await type('#prd-price', '39,90');
await type('#prd-min', '5');
await shot('produto-novo', 'Produto com código de barras, custo, preço e margem calculada na hora.');
await page.locator('#prd-save').click();
await page.getByText('Produto salvo').waitFor();
await shot('produtos-lista', 'Lista de produtos com margem, comissão e estoque mínimo.');

/* Clientes */
const names = ['João da Silva', 'José Antônio Pereira', 'Marcos Vinícius', 'Lucas Andrade', 'Pedro Henrique Souza', 'Gabriel Martins', 'Thiago Rocha',
  'Felipe Nogueira', 'André Luiz Campos', 'Rodrigo Teixeira', 'Matheus Cardoso', 'Vinícius Barros', 'Eduardo Pires', 'Gustavo Moreira', 'Leonardo Dias'];
for (const [i, name] of names.entries()) await call('/api/clients', 'POST', { name, phone: `(31) 97777-${String(1000 + i * 37).padStart(4, '0')}`, birthdate: i % 3 ? '' : `199${i % 10}-0${(i % 9) + 1}-1${i % 9}`, notes: i === 0 ? 'Prefere máquina 2 nas laterais' : '' });
await nav('Clientes');
await page.getByText('João da Silva').waitFor();
await shot('clientes-lista', 'Clientes com celular formatado, aniversário e botão do WhatsApp (abre o wa.me, sem envio automático).');
await type('#cli-search', 'jose antonio');
await page.getByText('1 cliente(s)').waitFor();
await shot('busca-sem-acento', 'Busca sem acento: "jose antonio" encontra José Antônio Pereira.');
await page.locator('#cli-search').fill(''); await type('#cli-search', '1037');
await page.waitForTimeout(400);
await shot('busca-celular', 'Busca por parte do celular.');
await page.locator('#cli-search').fill('');
await page.getByRole('button', { name: 'Novo cliente' }).click();
await type('#cli-name', 'joão pedro lima');
await type('#cli-phone', '31977771000');
await page.locator('#cli-save').click();
await page.getByText('Celular repetido').waitFor();
await shot('celular-repetido', 'Celular já cadastrado: o sistema avisa de quem é e só salva se confirmar que é outra pessoa.');
await page.locator('#cli-phone').fill(''); await type('#cli-phone', '(31) 97777-2222');
await page.locator('#cli-save').click();
await page.getByText('João Pedro Lima salvo').waitFor();
const csv = 'Nome;Celular;E-mail;Nascimento\n' +
  'Ricardo Alves;(31) 96666-0001;ricardo@exemplo.com;15/03/1990\n' + 'Samuel Freitas;31966660002;;\n' + 'Caio Henrique;31 96666-0003;;02/11/1985\n' +
  'Otávio Mendes;(31) 96666-0004;;\n' + 'João da Silva;(31) 97777-1000;;\n' + ';31966660005;;\n' + 'Renan Duarte;3196666;;\n' +
  'Wesley Prado;(31) 96666-0006;;31/02/1990\n' + 'Igor Batista;(31) 96666-0007;igor@exemplo.com;\n';
const csvPath = path.join(dir, 'clientes-planilha-antiga.csv');
fs.writeFileSync(csvPath, csv);
await page.locator('input[type=file]').setInputFiles(csvPath);
await page.getByText('Importar clientes').waitFor();
await shot('importacao-previa', 'Importar planilha: prévia linha a linha antes de gravar. Repetidos e linhas com erro ficam de fora, com o motivo.');
await page.locator('#cli-import-run').click();
await page.getByText('clientes importados').waitFor();
await shot('importacao-feita', 'Depois da importação: só as linhas válidas entraram.');

/* Configurações e perfil da recepção */
await nav('Configurações');
await page.locator('#cfg-commission').scrollIntoViewIfNeeded();
await shot('config-comissao', 'Comissão padrão da barbearia, usada quando o serviço e o barbeiro não têm uma própria.');
await call('/api/operators', 'POST', { username: 'ana', password: RECEPTION_PASS, displayName: 'Ana Souza', role: 'reception' });
await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));
await page.evaluate(pass => fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'ana', password: pass }) }), RECEPTION_PASS);
await page.goto(origin + '/ui/#services');
await page.getByRole('heading', { name: 'Serviços e combos' }).waitFor();
await shot('recepcao-servicos', 'Na recepção, serviços aparecem só para consulta (sem botão de novo serviço); clientes e bloqueios ela pode mexer.');

const video = await page.video().path();
await ctx.close();
fs.renameSync(video, path.join(out, 'fluxo-cadastros.webm'));
await browser.close(); await app.close();
fs.writeFileSync(path.join(out, 'capturas.md'), ['| Arquivo | O que mostra |', '|---|---|', ...captions, '| fluxo-cadastros.webm | Vídeo de todo o fluxo acima, em tempo real. |', ''].join('\n'));
console.log('Material salvo em', out);
