/**
 * Login local (offline): scrypt com salt por conta, sessões em memória, perfis validados no host.
 * Origem: PDV-Nexus-2.0 apps/server/src/operator-auth.mjs (MIT), adaptado para os perfis da barbearia.
 */
import { randomUUID, randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { bad, conflict, forbidden, missing, requireString } from './http-errors.mjs';
import { audit } from './audit.mjs';

export const ROLES = { admin: 'Administrador', reception: 'Recepção', barber: 'Barbeiro' };
const SESSION_SECONDS = 10 * 60 * 60, LOCK_MS = 60_000, COOKIE = 'nb_sid';
const digest = s => createHash('sha256').update(s).digest('hex');
const validUsername = x => typeof x === 'string' && /^[a-zA-Z0-9._-]{3,40}$/.test(x);
const validPassword = x => typeof x === 'string' && x.length >= 12 && x.length <= 128;
const hashPassword = (password, salt) => scryptSync(password, Buffer.from(salt, 'hex'), 64).toString('hex');
const view = r => ({ id: r.id, username: r.username, displayName: r.display_name, role: r.role, enabled: r.enabled !== 0 });

/** Política única de permissões. A interface só esconde; quem decide é o host. */
const POLICY = {
  'settings:read': ['admin', 'reception', 'barber'],
  'settings:write': ['admin'],
  'operators:manage': ['admin'],
  'audit:read': ['admin'],
  'backup:manage': ['admin'],
  'catalog:read': ['admin', 'reception', 'barber'],
  'catalog:write': ['admin'],
  'timeoff:write': ['admin', 'reception'],
  'clients:read': ['admin', 'reception'],
  'clients:write': ['admin', 'reception'],
  'agenda:read': ['admin', 'reception', 'barber'],
  'agenda:write': ['admin', 'reception'],
  'comanda:write': ['admin', 'reception'],
  'cash:operate': ['admin', 'reception'],
  'cash:history': ['admin'],
  'stock:read': ['admin', 'reception'],
  'stock:write': ['admin'],
  'commission:manage': ['admin'],
  'commission:own': ['barber'],
  'reports:read': ['admin'],
  'dashboard:read': ['admin', 'reception'],
  'finance:manage': ['admin'],
  'credit:operate': ['admin', 'reception'],
  'export:run': ['admin'],
};
export function can(role, permission) { return (POLICY[permission] ?? []).includes(role); }
export function permissionsFor(role) { return Object.keys(POLICY).filter(p => can(role, p)); }

export function createAuth(db) {
  const sessions = new Map(), failures = new Map();
  const configured = () => db.prepare('SELECT COUNT(*) AS n FROM operator_account').get().n > 0;

  function insertOperator({ username, password, displayName, role }) {
    if (!validUsername(username)) bad('Usuário inválido: 3 a 40 caracteres, letras, números, ponto, traço ou sublinhado');
    if (!validPassword(password)) bad('Senha inválida: mínimo de 12 caracteres');
    if (!ROLES[role]) bad('Perfil inválido');
    const name = requireString(displayName ?? username, 'Nome', 80);
    if (db.prepare('SELECT 1 FROM operator_account WHERE username=? COLLATE NOCASE').get(username)) conflict('Usuário já existe', 'USERNAME_TAKEN');
    const salt = randomBytes(16).toString('hex');
    const row = { id: randomUUID(), username, display_name: name, role, enabled: 1 };
    db.prepare('INSERT INTO operator_account(id,username,display_name,role,password_salt,password_hash,created_at) VALUES(?,?,?,?,?,?,?)')
      .run(row.id, username, name, role, salt, hashPassword(password, salt), new Date().toISOString());
    return row;
  }

  function startSession(row) {
    const token = randomBytes(32).toString('base64url');
    sessions.set(digest(token), { id: row.id, expires: Date.now() + SESSION_SECONDS * 1000 });
    return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_SECONDS}`;
  }
  function tokenOf(req) { return (req.headers.cookie ?? '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{43})`))?.[1] ?? null; }

  function currentUser(req) {
    const token = tokenOf(req);
    if (!token) return null;
    const key = digest(token), entry = sessions.get(key);
    if (!entry) return null;
    if (entry.expires <= Date.now()) { sessions.delete(key); return null; }
    const row = db.prepare('SELECT * FROM operator_account WHERE id=?').get(entry.id);
    if (!row || row.enabled !== 1) { sessions.delete(key); return null; }
    return view(row);
  }

  function setup(body) {
    db.exec('BEGIN IMMEDIATE');
    try {
      if (configured()) conflict('O primeiro acesso já foi feito', 'ALREADY_CONFIGURED');
      const row = insertOperator({ ...body, role: 'admin' });
      if (typeof body?.shopName === 'string' && body.shopName.trim())
        db.prepare("UPDATE shop_settings SET display_name=?, updated_at=? WHERE id='local'").run(requireString(body.shopName, 'Nome da barbearia', 80), new Date().toISOString());
      audit(db, row.id, 'FIRST_ACCESS', { username: row.username }, row.id);
      db.exec('COMMIT');
      return { user: view(row), cookie: startSession(row) };
    } catch (e) { if (db.isTransaction) db.exec('ROLLBACK'); throw e; }
  }

  function login(body) {
    const { username, password } = body ?? {};
    const invalid = () => { const e = new Error('Usuário ou senha incorretos'); e.status = 401; e.code = 'INVALID_CREDENTIALS'; throw e; };
    if (!validUsername(username) || typeof password !== 'string') invalid();
    const id = username.toLowerCase(), now = Date.now(), f = failures.get(id);
    if (f?.until > now) { const e = new Error('Muitas tentativas. Aguarde um minuto.'); e.status = 429; e.code = 'TOO_MANY_ATTEMPTS'; throw e; }
    const row = db.prepare('SELECT * FROM operator_account WHERE username=? COLLATE NOCASE AND enabled=1').get(username);
    // Executa scrypt mesmo sem conta para não revelar usuários pelo tempo de resposta.
    const actual = hashPassword(password, row?.password_salt ?? '0'.repeat(32));
    const ok = timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(row?.password_hash ?? '0'.repeat(128), 'hex')) && !!row;
    if (!ok) { const count = (f?.count ?? 0) + 1; failures.set(id, { count, until: count >= 5 ? now + LOCK_MS : 0 }); invalid(); }
    failures.delete(id);
    return { user: view(row), cookie: startSession(row) };
  }

  /**
   * Autorização pontual de um administrador (encaixe, desconto acima do limite) sem trocar de sessão.
   * Usa o mesmo bloqueio por tentativas do login.
   */
  function verifyAdmin(cred) {
    const { username, password } = cred ?? {};
    const deny = () => { throw Object.assign(new Error('Usuário ou senha do administrador incorretos'), { status: 403, code: 'ADMIN_AUTH_FAILED' }); };
    if (!validUsername(username) || typeof password !== 'string') deny();
    const id = username.toLowerCase(), now = Date.now(), f = failures.get(id);
    if (f?.until > now) throw Object.assign(new Error('Muitas tentativas. Aguarde um minuto.'), { status: 429, code: 'TOO_MANY_ATTEMPTS' });
    const row = db.prepare("SELECT * FROM operator_account WHERE username=? COLLATE NOCASE AND enabled=1 AND role='admin'").get(username);
    const actual = hashPassword(password, row?.password_salt ?? '0'.repeat(32));
    const ok = timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(row?.password_hash ?? '0'.repeat(128), 'hex')) && !!row;
    if (!ok) { const count = (f?.count ?? 0) + 1; failures.set(id, { count, until: count >= 5 ? now + LOCK_MS : 0 }); deny(); }
    failures.delete(id);
    return view(row);
  }

  function logout(req) {
    const token = tokenOf(req);
    if (token) sessions.delete(digest(token));
    return `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;
  }

  function listOperators() { return db.prepare('SELECT * FROM operator_account ORDER BY display_name COLLATE NOCASE').all().map(view); }

  function createOperator(actor, body) {
    const row = insertOperator(body ?? {});
    audit(db, row.id, 'OPERATOR_CREATED', { username: row.username, role: row.role }, actor.id);
    return view(row);
  }

  function setEnabled(actor, id, enabled) {
    if (typeof enabled !== 'boolean') bad('Informe se a conta fica ativa');
    const row = db.prepare('SELECT * FROM operator_account WHERE id=?').get(id) ?? missing('Usuário');
    if (row.id === actor.id && !enabled) forbidden('Você não pode desativar a própria conta');
    if (!enabled && row.role === 'admin') {
      const admins = db.prepare("SELECT COUNT(*) AS n FROM operator_account WHERE role='admin' AND enabled=1").get().n;
      if (admins <= 1) conflict('É preciso manter ao menos um administrador ativo', 'LAST_ADMIN');
    }
    db.prepare('UPDATE operator_account SET enabled=? WHERE id=?').run(enabled ? 1 : 0, id);
    audit(db, id, enabled ? 'OPERATOR_ENABLED' : 'OPERATOR_DISABLED', { username: row.username }, actor.id);
    if (!enabled) for (const [k, s] of sessions) if (s.id === id) sessions.delete(k);
    return view({ ...row, enabled: enabled ? 1 : 0 });
  }

  return { configured, setup, login, logout, currentUser, listOperators, createOperator, setEnabled, verifyAdmin };
}
