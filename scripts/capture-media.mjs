/**
 * Grava o material de uma etapa para vídeos: prints numerados + vídeo do fluxo, sempre com dados fictícios.
 * Uso: node scripts/capture-media.mjs <pasta-de-saida>
 * Requer Playwright instalado (npx playwright install chromium) e a interface compilada (npm run ui:build).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createApp } from '../apps/server/src/server.mjs';

const out = path.resolve(process.argv[2] ?? 'midia/capturas');
fs.mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { console.error('Instale o Playwright: npm i -D playwright && npx playwright install chromium'); process.exit(1); }

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-media-'));
const app = createApp({ dataPath: path.join(dir, 'barbearia.db') });
const origin = await app.listen({ port: 0 });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1366, height: 800 }, deviceScaleFactor: 2, recordVideo: { dir: out, size: { width: 1366, height: 800 } }, locale: 'pt-BR' });
const page = await ctx.newPage();
const captions = [];
let n = 0;
const shot = async (name, caption) => {
  await page.waitForTimeout(450);
  const file = `${String(++n).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: path.join(out, file) });
  captions.push(`| ${file} | ${caption} |`);
};
const type = async (sel, text) => { await page.locator(sel).click(); await page.locator(sel).pressSequentially(text, { delay: 35 }); };

await page.goto(origin + '/ui/');
await page.getByText('Primeiro acesso').waitFor();
await shot('primeiro-acesso', 'Primeiro acesso: não existe usuário ou senha padrão; o dono cria a conta de administrador.');
await type('#setup-shop', 'Barbearia Navalha de Ouro');
await type('#setup-name', 'Carlos Mendes');
await type('#setup-user', 'carlos');
await type('#setup-pass', 'curta');
await shot('senha-curta', 'A senha precisa de 12 caracteres; o aviso aparece enquanto digita.');
await page.locator('#setup-pass').fill('');
await type('#setup-pass', 'navalha-de-ouro-2026');
await type('#setup-confirm', 'navalha-de-ouro-2026');
await shot('primeiro-acesso-preenchido', 'Formulário de primeiro acesso preenchido (dados fictícios).');
await page.getByRole('button', { name: 'Criar conta e entrar' }).click();
await page.getByText('Olá, Carlos').waitFor();
await shot('inicio', 'Tela inicial: o que já funciona, o que vem a seguir e os primeiros passos.');
await page.getByRole('link', { name: 'Configurações' }).or(page.getByText('Configurações', { exact: true }).first()).first().click();
await page.getByRole('heading', { name: 'Configurações' }).waitFor();
await shot('configuracoes', 'Configurações da barbearia: grade da agenda, intervalo de limpeza, desconto máximo e backups.');
await page.locator('#cfg-phone').fill('');
await type('#cfg-phone', '(31) 98888-0000');
await page.getByRole('button', { name: 'Salvar' }).click();
await page.getByText('Configurações salvas').waitFor();
await shot('configuracoes-salvas', 'Salvar mostra confirmação só depois de gravado no banco.');
await page.getByText('Usuários', { exact: true }).first().click();
await page.getByRole('button', { name: 'Novo usuário' }).click();
await type('#u-name', 'Ana Souza');
await type('#u-user', 'ana');
await type('#u-pass', 'recepcao-segura-01');
await shot('novo-usuario', 'Criando o usuário da recepção. O perfil define o que ela pode fazer, e o servidor confere.');
await page.getByRole('button', { name: 'Criar' }).click();
await page.getByText('Usuário criado').waitFor();
await shot('usuarios', 'Lista de usuários com perfil e chave para desativar sem apagar o histórico.');
await page.getByText('Backup', { exact: true }).first().click();
await page.getByRole('button', { name: 'Fazer backup agora' }).click();
await page.getByText('Backup feito').waitFor();
await shot('backup', 'Backup: o diário é automático; o manual é conferido (integridade) antes de ser guardado.');
await page.getByText('Auditoria', { exact: true }).first().click();
await page.getByText('Usuário criado').first().waitFor();
await shot('auditoria', 'Auditoria: quem fez o quê e quando, sem poder editar ou apagar.');
await page.getByRole('button', { name: 'Carlos Mendes' }).click();
await page.getByText('Sair').click();
await page.getByRole('heading', { name: 'Entrar' }).waitFor();
await type('#login-user', 'ana');
await type('#login-pass', 'recepcao-segura-01');
await page.getByRole('button', { name: 'Entrar' }).click();
await page.getByText('Olá, Ana').waitFor();
await shot('menu-recepcao', 'Entrando como recepção: o menu mostra só o que o perfil pode usar.');

const video = await page.video().path();
await ctx.close();
fs.renameSync(video, path.join(out, 'fluxo-completo.webm'));
await browser.close();
await app.close();
fs.writeFileSync(path.join(out, 'capturas.md'), ['| Arquivo | O que mostra |', '|---|---|', ...captions, '| fluxo-completo.webm | Vídeo de todo o fluxo acima, em tempo real. |', ''].join('\n'));
console.log('Material salvo em', out);
