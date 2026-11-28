#!/usr/bin/env node
/**
 * Gera o instalador da edição comercial (ArtiSys).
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
const pubFile = arg('public-key');
if (!pubFile) { console.error('Informe --public-key <publica.pem>'); process.exit(2); }
const key = createPublicKey(fs.readFileSync(pubFile));
if (key.asymmetricKeyType !== 'ed25519') { console.error('A chave precisa ser Ed25519 (npm run license -- keygen)'); process.exit(2); }
const pem = fs.readFileSync(pubFile, 'utf8');
if (/PRIVATE KEY/.test(pem)) { console.error('Recusado: isto é uma chave PRIVADA.'); process.exit(2); }

const manifest = fileURLToPath(new URL('../apps/desktop/edition-manifest.json', import.meta.url));
const updateUrl = arg('update-url');
if (updateUrl && !/^https:\/\//.test(updateUrl)) { console.error('--update-url precisa ser https'); process.exit(2); }
fs.writeFileSync(manifest, JSON.stringify({ edition: 'commercial', vendor: 'ArtiSys', publicKey: key.export({ type: 'spki', format: 'pem' }), support: arg('support') ?? null, updateUrl: updateUrl ?? null, updates: !!updateUrl }, null, 2));
try {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const r = spawnSync(npm, ['run', process.platform === 'win32' ? 'build:win' : 'build:linux', '--', '-c.productName=Nexus Barber ArtiSys', '-c.nsis.artifactName=Nexus-Barber-ArtiSys-Setup-${version}.${ext}'], { stdio: 'inherit', shell: process.platform === 'win32' });
  process.exitCode = r.status ?? 1;
} finally { fs.rmSync(manifest, { force: true }); }
