/**
 * Celular dos barbeiros pelo Wi-Fi da barbearia. Uma segunda porta, só para consulta:
 * aceita apenas aparelhos da rede local, apenas usuários com perfil Barbeiro e apenas
 * as rotas de leitura da agenda e das comissões dele. Todo o resto continua só no computador.
 */
import os from 'node:os';

/** Endereços de rede local (e o próprio computador). Nada vindo da internet passa. */
export function isLocalAddress(addr = '') {
  const a = addr.replace(/^::ffff:/i, '').toLowerCase();
  if (a === '::1') return true;
  const v4 = a.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [p, q] = [Number(v4[1]), Number(v4[2])];
    return p === 10 || p === 127 || (p === 192 && q === 168) || (p === 172 && q >= 16 && q <= 31) || (p === 169 && q === 254);
  }
  return /^(fe8|fe9|fea|feb|fc|fd)/.test(a);
}

/** O que o celular pode chamar. */
export const LAN_ROUTES = new Set([
  'GET /api/health', 'GET /api/auth/status', 'POST /api/auth/login', 'POST /api/auth/logout',
  'GET /api/agenda', 'GET /api/me/commissions',
]);

/** Endereços que o barbeiro digita no celular (IPv4 da rede local deste computador). */
export function lanUrls(port) {
  return Object.values(os.networkInterfaces()).flat()
    .filter(i => i && i.family === 'IPv4' && !i.internal && isLocalAddress(i.address))
    .map(i => `http://${i.address}:${port}/`);
}
