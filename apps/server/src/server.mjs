/**
 * Host local do Nexus Barber: único escritor do SQLite, só em 127.0.0.1 por padrão.
 * Estrutura inspirada no PDV-Nexus-2.0 apps/server/src/server.mjs (MIT).
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase, defaultDataPath, schemaVersion } from './db.mjs';
import { createAuth, can, permissionsFor, ROLES } from './auth.mjs';
import { HttpError, forbidden, bad } from './http-errors.mjs';
import { transact } from './commands.mjs';
import { readSettings, updateSettings } from './settings.mjs';
import { createBackup, listBackups, lastBackupAt, ensureDailyBackup, rotateBackups } from './backup.mjs';
import { audit } from './audit.mjs';
import * as catalog from './catalog.mjs';
import * as clients from './clients.mjs';
import * as agenda from './agenda.mjs';
import * as comanda from './comanda.mjs';
import * as cash from './cash.mjs';
import { setClock } from './clock.mjs';
import * as stock from './stock.mjs';
import * as commissions from './commissions.mjs';
import * as reports from './reports.mjs';
import { applyPendingRestore, requestRestore, pendingRestore, cancelRestore } from './restore.mjs';
import { createLicensing, readEdition, allowedWithoutLicense } from './license.mjs';
import { isLocalAddress, LAN_ROUTES, lanUrls } from './lan.mjs';
import * as finance from './finance.mjs';
import { exportDataset } from './export.mjs';
import { receiptLines } from '../../../packages/domain/src/receipt.mjs';

const pkg = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../../package.json', import.meta.url)), 'utf8'));
const uiDir = fileURLToPath(new URL('../../ui/dist/', import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.ico': 'image/x-icon' };
const SECURITY = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' };
const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'";

function send(res, status, body, extra = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SECURITY, ...extra });
  res.end(JSON.stringify(body));
}

async function readJson(req, max = 256_000) {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const type = req.headers['content-type'] ?? '';
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > max) throw new HttpError(413, 'TOO_LARGE', 'Requisição grande demais'); }
  if (!raw) return {};
  if (!type.startsWith('application/json')) throw new HttpError(415, 'JSON_REQUIRED', 'Envie JSON');
  try { return JSON.parse(raw); } catch { bad('JSON inválido'); }
}

function serveUi(res, route) {
  let rel = route.replace(/^\/ui\/?/, '') || 'index.html';
  const file = path.resolve(uiDir, rel);
  if (!file.startsWith(uiDir)) return send(res, 404, { code: 'NOT_FOUND' });
  const target = fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(uiDir, 'index.html');
  if (!fs.existsSync(target)) {
    res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8', ...SECURITY });
    return res.end('Interface não compilada. Rode: npm run ui:build');
  }
  const immutable = /\/assets\//.test(target);
  res.writeHead(200, { 'content-type': MIME[path.extname(target)] ?? 'application/octet-stream', 'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache', 'content-security-policy': CSP, ...SECURITY });
  fs.createReadStream(target).pipe(res);
}

export function createApp({ dataPath = defaultDataPath(), now = () => new Date(), autoBackup = true, edition = readEdition(), vault, fetchImpl } = {}) {
  setClock(now);
  // Restauração pedida pela tela: troca o arquivo antes de abrir o banco.
  const restored = applyPendingRestore(dataPath, now());
  const db = openDatabase(dataPath);
  if (restored) audit(db, 'backup', restored.ok ? 'BACKUP_RESTORED' : 'BACKUP_RESTORE_FAILED', restored, restored.requestedBy ?? 'system');
  const auth = createAuth(db);
  const licensing = createLicensing({ dataPath, now, edition, vault, fetchImpl });
  let stopLicenseWatch;
  let server, origin, timer, lan = { server: null, port: null, error: null };

  const runDaily = () => { try { if (auth.configured()) ensureDailyBackup(db, now()); } catch (e) { console.error('Backup diário falhou:', e.message); } };

  async function handle(req, res, viaLan = false) {
    const url = new URL(req.url, 'http://local');
    const route = url.pathname;
    // Celular: só aparelhos da rede da barbearia e só as rotas de consulta.
    if (viaLan && !isLocalAddress(req.socket.remoteAddress)) forbidden('Acesso só pela rede da barbearia');
    if (route === '/' ) { res.writeHead(302, { location: '/ui/' }); return res.end(); }
    if (route === '/ui' || route.startsWith('/ui/')) return serveUi(res, route);
    if (!route.startsWith('/api/')) return send(res, 404, { code: 'NOT_FOUND', message: 'Rota inexistente' });
    if (viaLan && !LAN_ROUTES.has(`${req.method} ${route}`)) throw new HttpError(403, 'LAN_READ_ONLY', 'Pelo celular dá só para consultar a agenda e as comissões.');

    // Bloqueia chamadas de outros sites (CSRF): só aceita a própria origem.
    const self = viaLan ? `http://${req.headers.host}` : origin;
    if (req.method !== 'GET' && req.headers.origin && req.headers.origin !== self) forbidden('Origem não permitida');
    const body = await readJson(req, route === '/api/clients/import' ? 3_000_000 : 256_000);
    const m = req.method;

    if (m === 'GET' && route === '/api/health') return send(res, 200, { ok: true, version: pkg.version, schema: schemaVersion(db), edition: edition.edition });
    if (m === 'GET' && route === '/api/license') return send(res, 200, { ...licensing.status(), version: pkg.version });

    if (m === 'GET' && route === '/api/auth/status') {
      const user = auth.currentUser(req);
      return send(res, 200, { needsSetup: !auth.configured(), user: user && { ...user, barberId: catalog.barberForOperator(db, user)?.id ?? null }, permissions: user ? permissionsFor(user.role) : [], roles: ROLES,
        ...(viaLan ? { lan: true, shopName: readSettings(db).displayName } : {}) });
    }
    if (m === 'POST' && route === '/api/auth/setup') {
      const r = auth.setup(body);
      runDaily();
      return send(res, 201, { user: r.user, permissions: permissionsFor(r.user.role) }, { 'set-cookie': r.cookie });
    }
    if (m === 'POST' && route === '/api/auth/login') {
      const r = auth.login(body);
      if (viaLan && r.user.role !== 'barber') {
        auth.logout({ headers: { cookie: r.cookie.split(';')[0] } });
        throw new HttpError(403, 'LAN_BARBER_ONLY', 'Pelo celular só entram barbeiros. Use o computador da barbearia.');
      }
      return send(res, 200, { user: r.user, permissions: permissionsFor(r.user.role) }, { 'set-cookie': r.cookie });
    }
    if (m === 'POST' && route === '/api/auth/logout') return send(res, 200, { ok: true }, { 'set-cookie': auth.logout(req) });

    const user = auth.currentUser(req);
    if (!user) throw new HttpError(401, 'AUTH_REQUIRED', 'Entre com seu usuário');
    const need = p => { if (!can(user.role, p)) forbidden(); };
    if (viaLan && user.role !== 'barber') forbidden('Pelo celular só entram barbeiros');
    if (viaLan && route === '/api/agenda') {
      // No celular o barbeiro vê só a coluna dele (sem os clientes dos outros).
      need('agenda:read');
      const mine = catalog.barberForOperator(db, user);
      if (!mine) throw new HttpError(404, 'BARBER_NOT_LINKED', 'Seu usuário ainda não está ligado a um barbeiro. Peça ao dono para fazer a ligação em Barbeiros.');
      const day = agenda.agendaDay(db, url.searchParams.get('date') ?? agenda.localDate(now()));
      return send(res, 200, { ...day, barbers: day.barbers.filter(b => b.id === mine.id), appointments: day.appointments.filter(a => a.barberId === mine.id), waiting: 0 });
    }

    // Edição comercial sem licença: tudo continua visível, mas nada novo é lançado.
    if (!allowedWithoutLicense(m, route) && !licensing.status().licensed)
      throw new HttpError(402, 'LICENSE_REQUIRED', 'Licença necessária para lançar. Peça ao administrador para ativar em Sobre e licença.');
    if (m === 'POST' && route === '/api/license') {
      need('settings:write');
      const r = await licensing.activate(edition.licensing === 'central' ? body : body?.token);
      audit(db, 'license', 'LICENSE_ACTIVATED', { licenseId: r.licenseId, customer: r.customer, expiresAt: r.expiresAt }, user.id);
      return send(res, 200, r);
    }

    if (m === 'GET' && route === '/api/settings') { need('settings:read'); return send(res, 200, readSettings(db)); }
    if (m === 'PUT' && route === '/api/settings') {
      need('settings:write');
      const r = transact(db, route, body, () => updateSettings(db, user, body));
      await syncLan();
      return send(res, r.status, r.body);
    }
    if (m === 'GET' && route === '/api/lan') { need('settings:write'); return send(res, 200, lanStatus()); }

    if (m === 'GET' && route === '/api/operators') { need('operators:manage'); return send(res, 200, auth.listOperators()); }
    if (m === 'POST' && route === '/api/operators') {
      need('operators:manage');
      const r = transact(db, route, body, () => auth.createOperator(user, body), 201);
      return send(res, r.status, r.body);
    }
    const op = route.match(/^\/api\/operators\/([0-9a-f-]{36})$/);
    if (m === 'PATCH' && op) {
      need('operators:manage');
      const r = transact(db, route, body, () => auth.setEnabled(user, op[1], body?.enabled));
      return send(res, r.status, r.body);
    }

    if (m === 'GET' && route === '/api/audit') {
      need('audit:read');
      const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 50, 1), 200);
      const before = url.searchParams.get('before') ?? '9999';
      const rows = db.prepare(`SELECT a.id,a.action,a.aggregate_id AS aggregateId,a.payload_json AS payload,a.created_at AS createdAt,
        COALESCE(o.display_name,a.actor_id) AS actor FROM audit_log a LEFT JOIN operator_account o ON o.id=a.actor_id
        WHERE a.created_at < ? ORDER BY a.created_at DESC LIMIT ?`).all(before, limit)
        .map(r => ({ ...r, payload: JSON.parse(r.payload) }));
      return send(res, 200, { items: rows, next: rows.length === limit ? rows.at(-1).createdAt : null });
    }

    if (m === 'GET' && route === '/api/backups') { need('backup:manage'); return send(res, 200, { lastBackupAt: lastBackupAt(db), items: listBackups(db), pendingRestore: pendingRestore(dataPath), lastRestore: restored }); }
    if (m === 'POST' && route === '/api/backups/restore') {
      need('backup:manage');
      // Troca todos os dados: pede a senha de novo, mesmo já estando logado.
      auth.verifyAdmin({ username: user.username, password: body?.password });
      const r = requestRestore(dataPath, body?.fileName, user, now());
      audit(db, 'backup', 'BACKUP_RESTORE_REQUESTED', { fileName: r.fileName, schemaVersion: r.schemaVersion }, user.id);
      return send(res, 202, { ...r, restartRequired: true });
    }
    if (m === 'DELETE' && route === '/api/backups/restore') {
      need('backup:manage');
      if (cancelRestore(dataPath)) audit(db, 'backup', 'BACKUP_RESTORE_CANCELLED', {}, user.id);
      return send(res, 200, { pendingRestore: null });
    }
    if (m === 'POST' && route === '/api/backups') {
      need('backup:manage');
      // VACUUM INTO não roda dentro de transação; o nome com data e hora evita duplicar.
      const made = createBackup(db, 'manual', now());
      rotateBackups(db);
      audit(db, 'backup', 'BACKUP_CREATED', { fileName: made.fileName }, user.id);
      return send(res, 201, made);
    }

    /* ---------- Cadastros ---------- */
    const inactive = url.searchParams.get('inactive') === '1';
    const ID = '([0-9a-f-]{36})';
    const write = (perm, fn, status = 200) => { need(perm); const r = transact(db, route, body, fn, status); return send(res, r.status, r.body); };
    let hit;

    if (m === 'GET' && route === '/api/barbers') { need('catalog:read'); return send(res, 200, catalog.listBarbers(db, { includeInactive: inactive })); }
    if (m === 'POST' && route === '/api/barbers') return write('catalog:write', () => catalog.createBarber(db, user, body), 201);
    if (m === 'PATCH' && (hit = route.match(new RegExp(`^/api/barbers/${ID}$`)))) return write('catalog:write', () => catalog.updateBarber(db, user, hit[1], body));

    if (m === 'GET' && route === '/api/time-off') {
      need('catalog:read');
      return send(res, 200, catalog.listTimeOff(db, { from: url.searchParams.get('from') ?? undefined, to: url.searchParams.get('to') ?? undefined }));
    }
    if (m === 'POST' && route === '/api/time-off') return write('timeoff:write', () => catalog.createTimeOff(db, user, body), 201);
    if (m === 'DELETE' && (hit = route.match(new RegExp(`^/api/time-off/${ID}$`)))) {
      need('timeoff:write');
      const r = transact(db, route, { commandId: url.searchParams.get('commandId') }, () => catalog.deleteTimeOff(db, user, hit[1]));
      return send(res, r.status, r.body);
    }

    if (m === 'GET' && route === '/api/services') { need('catalog:read'); return send(res, 200, catalog.listServices(db, { includeInactive: inactive })); }
    if (m === 'POST' && route === '/api/services') return write('catalog:write', () => catalog.createService(db, user, body), 201);
    if (m === 'PATCH' && (hit = route.match(new RegExp(`^/api/services/${ID}$`)))) return write('catalog:write', () => catalog.updateService(db, user, hit[1], body));

    if (m === 'GET' && route === '/api/products') { need('catalog:read'); return send(res, 200, catalog.listProducts(db, { includeInactive: inactive })); }
    if (m === 'POST' && route === '/api/products') return write('catalog:write', () => catalog.createProduct(db, user, body), 201);
    if (m === 'PATCH' && (hit = route.match(new RegExp(`^/api/products/${ID}$`)))) return write('catalog:write', () => catalog.updateProduct(db, user, hit[1], body));

    if (m === 'GET' && route === '/api/clients') {
      need('clients:read');
      const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 30, 1), 100);
      const offset = Math.max(Number(url.searchParams.get('offset')) || 0, 0);
      return send(res, 200, clients.searchClients(db, { q: url.searchParams.get('q') ?? '', limit, offset, includeInactive: inactive }));
    }
    if (m === 'GET' && (hit = route.match(new RegExp(`^/api/clients/${ID}$`)))) { need('clients:read'); return send(res, 200, clients.getClient(db, hit[1])); }
    if (m === 'GET' && route === '/api/clients/birthdays') {
      need('clients:read');
      const month = url.searchParams.get('month');
      return send(res, 200, clients.birthdays(db, month ? { month: Number(month) } : { days: Number(url.searchParams.get('days') ?? 0) }));
    }
    if (m === 'POST' && route === '/api/clients') return write('clients:write', () => clients.createClient(db, user, body), 201);
    if (m === 'PATCH' && (hit = route.match(new RegExp(`^/api/clients/${ID}$`)))) return write('clients:write', () => clients.updateClient(db, user, hit[1], body));
    if (m === 'POST' && route === '/api/clients/import') {
      need('clients:write');
      // A prévia só lê; a importação de verdade é um comando atômico e idempotente.
      if (body?.dryRun !== false) return send(res, 200, clients.importClients(db, user, { ...body, dryRun: true }));
      return write('clients:write', () => clients.importClients(db, user, body), 201);
    }

    /* ---------- Agenda ---------- */
    const adminGate = { authorizeAdmin: cred => auth.verifyAdmin(cred) };
    if (m === 'GET' && route === '/api/agenda') {
      need('agenda:read');
      return send(res, 200, agenda.agendaDay(db, url.searchParams.get('date') ?? agenda.localDate(now())));
    }
    if (m === 'GET' && route === '/api/agenda/free') {
      need('agenda:read');
      const duration = Number(url.searchParams.get('duration'));
      if (!Number.isInteger(duration) || duration < 5 || duration > 600) bad('Duração inválida');
      return send(res, 200, agenda.nextFree(db, { barberId: url.searchParams.get('barberId'), date: url.searchParams.get('date'), duration }));
    }
    if (m === 'POST' && route === '/api/appointments') return write('agenda:write', () => agenda.createAppointment(db, user, body, adminGate), 201);
    if (m === 'GET' && (hit = route.match(new RegExp(`^/api/appointments/${ID}$`)))) { need('agenda:read'); return send(res, 200, agenda.getAppointment(db, hit[1])); }
    if (m === 'PATCH' && (hit = route.match(new RegExp(`^/api/appointments/${ID}$`)))) return write('agenda:write', () => agenda.updateAppointment(db, user, hit[1], body, adminGate));
    if (m === 'POST' && (hit = route.match(new RegExp(`^/api/appointments/${ID}/status$`)))) return write('agenda:write', () => agenda.setStatus(db, user, hit[1], body, now()));
    if (m === 'GET' && (hit = route.match(new RegExp(`^/api/clients/${ID}/appointments$`)))) { need('clients:read'); return send(res, 200, agenda.clientHistory(db, hit[1])); }
    if (m === 'GET' && route === '/api/waitlist') { need('agenda:read'); return send(res, 200, agenda.listWaitlist(db)); }
    if (m === 'POST' && route === '/api/waitlist') return write('agenda:write', () => agenda.addWaitlist(db, user, body), 201);
    if (m === 'POST' && (hit = route.match(new RegExp(`^/api/waitlist/${ID}/status$`)))) return write('agenda:write', () => agenda.markWaitlist(db, user, hit[1], body?.status));

    /* ---------- Comanda e caixa ---------- */
    if (m === 'GET' && route === '/api/comandas') { need('comanda:write'); return send(res, 200, comanda.listComandas(db, { day: url.searchParams.get('day') ?? agenda.localDate(now()) })); }
    if (m === 'POST' && route === '/api/comandas') return write('comanda:write', () => comanda.openComanda(db, user, body), 201);
    if (m === 'GET' && (hit = route.match(new RegExp(`^/api/comandas/${ID}$`)))) { need('comanda:write'); return send(res, 200, comanda.getComanda(db, hit[1])); }
    if (m === 'PUT' && (hit = route.match(new RegExp(`^/api/comandas/${ID}$`)))) return write('comanda:write', () => comanda.updateComanda(db, user, hit[1], body, adminGate));
    if (m === 'POST' && (hit = route.match(new RegExp(`^/api/comandas/${ID}/close$`)))) return write('comanda:write', () => comanda.closeComanda(db, user, hit[1], body, adminGate));
    if (m === 'POST' && (hit = route.match(new RegExp(`^/api/comandas/${ID}/cancel$`)))) return write('comanda:write', () => comanda.cancelComanda(db, user, hit[1], body));
    if (m === 'POST' && (hit = route.match(new RegExp(`^/api/comandas/${ID}/refund$`)))) return write('comanda:write', () => comanda.refundComanda(db, user, hit[1], body, adminGate));
    if (m === 'GET' && (hit = route.match(new RegExp(`^/api/comandas/${ID}/receipt$`)))) {
      need('comanda:write');
      const st = readSettings(db), k = comanda.getComanda(db, hit[1]);
      const lines = receiptLines(k, { name: st.displayName, phone: st.phone, header: st.receiptHeader, footer: st.receiptFooter }, { paperMm: st.paperMm, copy: url.searchParams.get('copy') === '1' });
      return send(res, 200, { number: k.number, status: k.status, paperMm: st.paperMm, printerName: st.printerName, lines });
    }
    if (m === 'GET' && route === '/api/cash') { need('cash:operate'); return send(res, 200, { current: cash.currentCash(db) }); }
    if (m === 'GET' && route === '/api/cash/sessions') { need('cash:history'); return send(res, 200, cash.listSessions(db)); }
    if (m === 'GET' && (hit = route.match(new RegExp(`^/api/cash/sessions/${ID}$`)))) { need('cash:history'); return send(res, 200, cash.getSession(db, hit[1])); }
    if (m === 'POST' && route === '/api/cash/open') return write('cash:operate', () => cash.openCash(db, user, body), 201);
    if (m === 'POST' && route === '/api/cash/movements') return write('cash:operate', () => cash.addMovement(db, user, body), 201);
    if (m === 'POST' && route === '/api/cash/close') return write('cash:operate', () => cash.closeCash(db, user, body));

    /* ---------- Estoque, comissões e relatórios ---------- */
    const q = k => url.searchParams.get(k) ?? undefined;
    if (m === 'GET' && route === '/api/stock') { need('stock:read'); return send(res, 200, stock.listStock(db, { includeInactive: inactive })); }
    if (m === 'GET' && (hit = route.match(new RegExp(`^/api/stock/${ID}$`)))) { need('stock:read'); return send(res, 200, stock.productHistory(db, hit[1])); }
    if (m === 'POST' && route === '/api/stock/movements') return write('stock:write', () => stock.addStockMovement(db, user, body), 201);
    if (m === 'GET' && route === '/api/me/commissions') {
      need('commission:own');
      const mine = catalog.barberForOperator(db, user);
      if (!mine) throw new HttpError(404, 'BARBER_NOT_LINKED', 'Seu usuário ainda não está ligado a um barbeiro. Peça ao dono para fazer a ligação em Barbeiros.');
      return send(res, 200, { ...commissions.statement(db, mine.id), payouts: commissions.listPayouts(db, { barberId: mine.id }).slice(0, 6) });
    }
    if (m === 'GET' && route === '/api/commissions') { need('commission:manage'); return send(res, 200, commissions.pendingSummary(db, { to: q('to') })); }
    if (m === 'GET' && (hit = route.match(new RegExp(`^/api/commissions/${ID}$`)))) { need('commission:manage'); return send(res, 200, commissions.statement(db, hit[1], { to: q('to') })); }
    if (m === 'POST' && route === '/api/advances') return write('commission:manage', () => commissions.addAdvance(db, user, body), 201);
    if (m === 'DELETE' && (hit = route.match(new RegExp(`^/api/advances/${ID}$`)))) {
      need('commission:manage');
      const r = transact(db, route, { commandId: url.searchParams.get('commandId') }, () => commissions.removeAdvance(db, user, hit[1]));
      return send(res, r.status, r.body);
    }
    if (m === 'GET' && route === '/api/payouts') { need('commission:manage'); return send(res, 200, commissions.listPayouts(db, { barberId: q('barberId') })); }
    if (m === 'POST' && route === '/api/payouts') return write('commission:manage', () => commissions.closePayout(db, user, body), 201);
    if (m === 'GET' && (hit = route.match(new RegExp(`^/api/payouts/${ID}$`)))) { need('commission:manage'); return send(res, 200, commissions.getPayout(db, hit[1])); }
    /* ---------- Contas a pagar e a receber, fiado e exportação (V2) ---------- */
    if (m === 'GET' && route === '/api/bills') { need('finance:manage'); return send(res, 200, finance.listBills(db, { kind: q('kind'), status: q('status'), from: q('from'), to: q('to') })); }
    if (m === 'GET' && route === '/api/bills/categories') { need('finance:manage'); return send(res, 200, finance.CATEGORIES); }
    if (m === 'POST' && route === '/api/bills') return write('finance:manage', () => finance.createBill(db, user, body), 201);
    if (m === 'GET' && (hit = route.match(new RegExp(`^/api/bills/${ID}$`)))) { need('finance:manage'); return send(res, 200, finance.getBill(db, hit[1])); }
    if (m === 'PATCH' && (hit = route.match(new RegExp(`^/api/bills/${ID}$`)))) return write('finance:manage', () => finance.updateBill(db, user, hit[1], body));
    if (m === 'POST' && (hit = route.match(new RegExp(`^/api/bills/${ID}/pay$`)))) return write('finance:manage', () => finance.payBill(db, user, hit[1], body));
    if (m === 'POST' && (hit = route.match(new RegExp(`^/api/bills/${ID}/cancel$`)))) return write('finance:manage', () => finance.cancelBill(db, user, hit[1], body));
    if (m === 'GET' && route === '/api/credit') { need('credit:operate'); return send(res, 200, finance.creditList(db)); }
    if (m === 'GET' && (hit = route.match(new RegExp(`^/api/credit/${ID}$`)))) { need('credit:operate'); return send(res, 200, finance.clientCredit(db, hit[1])); }
    if (m === 'POST' && (hit = route.match(new RegExp(`^/api/credit/${ID}/receive$`)))) return write('credit:operate', () => finance.receiveCredit(db, user, hit[1], body), 201);
    if (m === 'GET' && (hit = route.match(/^\/api\/export\/([a-z]+)$/))) {
      need('export:run');
      const file = exportDataset(db, hit[1], { format: q('format'), from: q('from'), to: q('to'), stamp: agenda.localDate(now()) });
      audit(db, 'export', 'DATA_EXPORTED', { dataset: hit[1], format: q('format') ?? 'xlsx', from: q('from') ?? null, to: q('to') ?? null, rows: file.rows }, user.id);
      res.writeHead(200, { 'content-type': file.contentType, 'content-length': file.body.length, 'cache-control': 'no-store', ...SECURITY,
        'content-disposition': `attachment; filename="${file.fileName}"` });
      return res.end(file.body);
    }
    if (m === 'GET' && route === '/api/dashboard') { need('dashboard:read'); return send(res, 200, reports.dashboard(db, { day: q('day'), role: user.role })); }
    if (m === 'GET' && route === '/api/reports') { need('reports:read'); return send(res, 200, reports.report(db, { from: q('from'), to: q('to') })); }

    return send(res, 404, { code: 'NOT_FOUND', message: 'Rota inexistente' });
  }

  const handler = viaLan => (req, res) => {
    handle(req, res, viaLan).catch(e => {
      const status = e.status ?? 500;
      if (status === 500) console.error(e);
      if (!res.headersSent) send(res, status, { code: e.code ?? 'INTERNAL', message: status === 500 ? 'Erro interno. Nada foi gravado.' : e.message, ...(e.details !== undefined && status !== 500 ? { details: e.details } : {}) });
    });
  };

  /* ---------- Celular pelo Wi-Fi: segunda porta, ligada pela configuração ---------- */
  let lanOpts = { port: 3535, host: '0.0.0.0' };
  function lanStatus() {
    const on = readSettings(db).lanAccess;
    return { enabled: on, running: !!lan.server?.listening, port: lan.port, error: lan.error, urls: lan.server?.listening ? (lanOpts.urls ?? lanUrls(lan.port)) : [] };
  }
  async function startLan() {
    if (lan.server?.listening) return;
    const srv = http.createServer(handler(true));
    lan.error = null;
    await new Promise(resolve => {
      srv.once('error', e => { lan.error = e.code === 'EADDRINUSE' ? `A porta ${lanOpts.port} já está em uso neste computador.` : e.message; resolve(); });
      srv.listen(lanOpts.port, lanOpts.host, () => { lan = { server: srv, port: srv.address().port, error: null }; resolve(); });
    });
  }
  async function stopLan() {
    if (lan.server?.listening) await new Promise(r => { lan.server.close(r); lan.server.closeAllConnections(); });
    lan = { server: null, port: null, error: lan.error && readSettings(db).lanAccess ? lan.error : null };
  }
  const syncLan = () => readSettings(db).lanAccess ? startLan() : stopLan();

  return {
    db,
    /** Porta e endereço da conexão do celular (testes e app). */
    async configureLan(opts = {}) { lanOpts = { ...lanOpts, ...opts }; await stopLan(); await syncLan(); return lanStatus(); },
    listen({ port = 3535, host = '127.0.0.1' } = {}) {
      server = http.createServer(handler(false));
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          origin = `http://${host}:${server.address().port}`;
          stopLicenseWatch = licensing.watch?.();
          if (autoBackup) { runDaily(); timer = setInterval(runDaily, 60 * 60 * 1000); timer.unref(); }
          syncLan().finally(() => resolve(origin));
        });
      });
    },
    async close() {
      clearInterval(timer);
      stopLicenseWatch?.();
      // Fecha também conexões presas (keep-alive da tela) para o app nunca travar ao sair ou reiniciar.
      await stopLan();
      if (server?.listening) await new Promise(r => { server.close(r); server.closeAllConnections(); });
      db.close();
    },
  };
}
