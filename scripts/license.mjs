#!/usr/bin/env node
/**
 * Licenças da edição comercial (uso da ArtiSys, fora do app).
 *   npm run license -- keygen --out <pasta-fora-do-repo>
 *   npm run license -- issue --key <privada.pem> --customer "Barbearia X" --device ABCD-EF12-3456 [--expires 2027-12-31] [--id LIC-0001]
 *   npm run license -- verify --pub <publica.pem> --token <chave> [--device ABCD-EF12-3456]
 * A chave privada NUNCA entra no repositório nem no instalador: só a pública vai no manifesto da edição.
 */
import fs from 'node:fs';
import path from 'node:path';
import { generateKeyPairSync, randomUUID, createPrivateKey, createPublicKey } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { signLicense, verifyLicense } from '../apps/server/src/vendor/artisys-licensing.mjs';
import { PRODUCT } from '../apps/server/src/license.mjs';

const repo = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const [cmd, ...rest] = process.argv.slice(2);
const arg = name => { const i = rest.indexOf('--' + name); return i >= 0 ? rest[i + 1] : undefined; };
const fail = msg => { console.error(msg); process.exit(2); };

if (cmd === 'keygen') {
  const out = path.resolve(arg('out') ?? fail('Informe --out <pasta>'));
  if (out === repo || out.startsWith(repo + path.sep)) fail('Recusado: a chave privada não pode ficar dentro do repositório (ele é público).');
  fs.mkdirSync(out, { recursive: true, mode: 0o700 });
  const priv = path.join(out, 'nexus-barber-privada.pem'), pub = path.join(out, 'nexus-barber-publica.pem');
  if (fs.existsSync(priv)) fail('Já existe uma chave privada nessa pasta. Não sobrescrevo: as licenças emitidas dependem dela.');
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  fs.writeFileSync(priv, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
  fs.writeFileSync(pub, publicKey.export({ type: 'spki', format: 'pem' }), { mode: 0o644 });
  console.log(`Chaves criadas.\n  privada (guarde com backup, nunca compartilhe): ${priv}\n  pública (vai no instalador): ${pub}`);
} else if (cmd === 'issue') {
  const key = createPrivateKey(fs.readFileSync(arg('key') ?? fail('Informe --key <privada.pem>')));
  const device = (arg('device') ?? fail('Informe --device com o código da tela de licença')).toUpperCase();
  if (!/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(device)) fail('Código da instalação inválido (formato XXXX-XXXX-XXXX)');
  const expires = arg('expires');
  const token = signLicense({
    licenseId: arg('id') ?? randomUUID(), product: PRODUCT, customerId: arg('customer') ?? fail('Informe --customer'),
    issuedAt: new Date().toISOString(), expiresAt: expires ? new Date(expires + 'T23:59:59-03:00').toISOString() : null,
    deviceIds: [device], features: (arg('features') ?? '').split(',').filter(Boolean),
  }, key);
  console.log(token);
} else if (cmd === 'verify') {
  const pub = createPublicKey(fs.readFileSync(arg('pub') ?? fail('Informe --pub <publica.pem>')));
  console.log(JSON.stringify(verifyLicense(arg('token') ?? fail('Informe --token'), pub, { product: PRODUCT, deviceId: arg('device') }), null, 2));
} else {
  fail('Uso: keygen --out <pasta> | issue --key <privada.pem> --customer <nome> --device <código> [--expires AAAA-MM-DD] | verify --pub <publica.pem> --token <chave>');
}
