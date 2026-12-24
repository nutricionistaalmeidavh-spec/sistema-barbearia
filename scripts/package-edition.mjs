#!/usr/bin/env node
/**
 * Gera o instalador da edição comercial (ArtiSys).
 *   npm run build:edition -- --central [--support "WhatsApp (00) 0000-0000"]   (instalador vendido, ativado na Central)
 *   npm run build:edition -- --public-key <publica.pem> [--support "WhatsApp (00) 0000-0000"] [--update-url https://...]
 * Escreve apps/desktop/edition-manifest.json só durante o build e apaga em seguida.
 * O manifesto leva apenas a chave PÚBLICA. Origem da ideia: PDV-Nexus-2.0 scripts/package-edition.mjs (MIT).
 */
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createPublicKey } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const arg = name => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : undefined; };
const central = args.includes('--central');
const pubFile = arg('public-key');
if (!central && !pubFile) { console.error('Informe --central ou --public-key <publica.pem>'); process.exit(2); }
let key;
if (!central) {
  key = createPublicKey(fs.readFileSync(pubFile));
  if (key.asymmetricKeyType !== 'ed25519') { console.error('A chave precisa ser Ed25519 (npm run license -- keygen)'); process.exit(2); }
  if (/PRIVATE KEY/.test(fs.readFileSync(pubFile, 'utf8'))) { console.error('Recusado: isto é uma chave PRIVADA.'); process.exit(2); }
}

const manifest = fileURLToPath(new URL('../apps/desktop/edition-manifest.json', import.meta.url));
const config = fileURLToPath(new URL('../electron-builder.edition.json', import.meta.url));
const updateUrl = arg('update-url');
if (updateUrl && !/^https:\/\//.test(updateUrl)) { console.error('--update-url precisa ser https'); process.exit(2); }
fs.writeFileSync(manifest, JSON.stringify({ edition: 'commercial', vendor: 'ArtiSys', ...(central ? { licensing: 'central' } : { publicKey: key.export({ type: 'spki', format: 'pem' }) }), support: arg('support') ?? null, updateUrl: updateUrl ?? null, updates: central || !!updateUrl }, null, 2));
try {
  // Configuração em arquivo: o nome tem espaços e o npm no Windows quebraria os argumentos.
  const { build } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  fs.writeFileSync(config, JSON.stringify({ ...build, productName: 'Nexus Barber ArtiSys', nsis: { ...build.nsis, artifactName: 'Nexus-Barber-ArtiSys-Setup-${version}.${ext}' } }));
  const run = (cmd, params) => spawnSync(cmd, params, { stdio: 'inherit', shell: process.platform === 'win32', cwd: fileURLToPath(new URL('..', import.meta.url)) }).status ?? 1;
  process.exitCode = run('npm', ['run', 'ui:build']) || run('npx', ['electron-builder', process.platform === 'win32' ? '--win' : '--linux', '--publish', 'never', '--config', 'electron-builder.edition.json']);
} finally { fs.rmSync(manifest, { force: true }); fs.rmSync(config, { force: true }); }
