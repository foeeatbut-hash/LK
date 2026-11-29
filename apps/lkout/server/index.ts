// Сервер кабинета: хранит данные, держит сессии входа и выполняет
// правила кабинета (src/api/local.ts, auth.ts) от имени вошедшего
// пользователя. Браузер вызывает функции через POST /api/rpc/<имя>.
//
// Хранилище — файл data/state.json. Переход на PostgreSQL — шаг С1 плана.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomBytes, scryptSync, timingSafeEqual, randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

import * as Api from '../src/api/local';
import { ApiError, setApiSimConfig } from '../src/api/client';
import { eventLog } from '../src/api/events';
import { createEmptyDbState, getDb, replaceDb, type MockDbState } from '../src/api/mockDb';
import { configureRuntime } from '../src/api/runtime';
import { isVezaStaff } from '../src/api/permissions';
import { RPC_NAMES } from '../src/api/rpcNames';
import type { AuditEvent, UserProfile } from '../src/types/domain';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.resolve(process.env.LK_DATA_DIR ?? path.join(ROOT, 'data'));
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const OUTBOX_FILE = path.join(DATA_DIR, 'почта.txt');
const STAFF_KEY_FILE = path.join(DATA_DIR, 'staff.key');
const SYSTEM_USER_ID = 'u-system';
const DIST_DIR = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.LK_HOST ?? '127.0.0.1';
const COOKIE = 'lk_session';
const SESSION_DAYS = 30;
const MAX_BODY = 5 * 1024 * 1024;
const MAX_PASSWORD_LENGTH = 200;

interface StoredSession {
  userId: string;
  createdAt: string;
  /** UserSession.id в списке устройств: завершили устройство — cookie перестаёт работать. */
  sessionId?: string;
}

interface StoredState {
  version: 1;
  db: MockDbState;
  events: AuditEvent[];
  sessions: Record<string, StoredSession>;
}

let sessions: Record<string, StoredSession> = {};

// ---------- пароли, коды, письма ----------

function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

const DUMMY_SALT = randomBytes(16);

function verifyPassword(stored: string | undefined, password: string): boolean {
  if (password.length > MAX_PASSWORD_LENGTH) return false;
  if (!stored?.startsWith('scrypt$')) {
    // Неизвестная почта должна отвечать так же долго, как известная: иначе по времени ответа
    // можно узнать, кто зарегистрирован.
    scryptSync(password, DUMMY_SALT, 64);
    return false;
  }
  const [, saltHex, hashHex] = stored.split('$');
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(expected, actual);
}

function sendMail(mail: { to: string; subject: string; text: string }): void {
  // Почтового сервера пока нет: письма складываются в data/почта.txt
  // и печатаются в окне сервера.
  const line = `[${new Date().toLocaleString('ru-RU')}] Кому: ${mail.to}\nТема: ${mail.subject}\n${mail.text}\n\n`;
  fs.appendFileSync(OUTBOX_FILE, line, 'utf8');
  console.log(`\nПисьмо для ${mail.to}: ${mail.subject}\n  ${mail.text}\n`);
}

let activeSessionId: string | null = null;

configureRuntime({
  trustActorArgument: false,
  currentSessionId: () => activeSessionId,
  hashPassword,
  verifyPassword,
  makeCode: () => String(randomInt(0, 1_000_000)).padStart(6, '0'),
  makeToken: () => randomBytes(12).toString('hex'),
  sendMail,
});
setApiSimConfig({ latencyMs: 0, errorRate: 0 });

// ---------- хранилище ----------

// Кабинет — только для проектировщиков. Приглашения выдаёт ВЕЗА; пока
// внутренней системы нет — командой «npm run invite» (ПРИГЛАСИТЬ.cmd)
// от имени служебной записи «ВЕЗА». Войти под ней нельзя: у неё нет пароля,
// а вход сотрудников ВЕЗА в этот кабинет закрыт.
function bootstrapState(): MockDbState {
  const state = createEmptyDbState();
  const now = new Date().toISOString();
  state.organizations.push({ id: 'org-veza', name: 'ООО «ВЕЗА»', city: 'Москва', isVeza: true });
  const system: UserProfile = {
    id: SYSTEM_USER_ID,
    name: 'ВЕЗА',
    initials: 'В',
    email: 'cabinet@veza.local',
    role: 'admin',
    roleLabel: 'ВЕЗА',
    orgId: 'org-veza',
    orgName: 'ООО «ВЕЗА»',
    emailVerified: true,
    accessGrantedAt: now,
  };
  state.users.push(system);
  return state;
}

function ensureStaffKey(): string {
  if (fs.existsSync(STAFF_KEY_FILE)) return fs.readFileSync(STAFF_KEY_FILE, 'utf8').trim();
  const key = randomBytes(24).toString('base64url');
  fs.writeFileSync(STAFF_KEY_FILE, key, 'utf8');
  return key;
}

function loadState(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(STATE_FILE)) {
    const stored = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) as StoredState;
    replaceDb(stored.db);
    eventLog.seed(stored.events ?? []);
    sessions = stored.sessions ?? {};
  } else {
    replaceDb(bootstrapState());
    eventLog.seed([]);
    sessions = {};
    saveNow();
  }
  getDb().currentUserId = null;
  staffKey = ensureStaffKey();
}

let staffKey = '';

function saveNow(): void {
  const db = getDb();
  const state: StoredState = {
    version: 1,
    db: { ...db, currentUserId: null },
    events: eventLog.snapshot(),
    sessions,
  };
  const tmp = `${STATE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state), 'utf8');
  fs.renameSync(tmp, STATE_FILE);
}

let saveTimer: NodeJS.Timeout | null = null;
function scheduleSave(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      saveNow();
    } catch (err) {
      console.error('Не удалось сохранить данные:', err);
    }
  }, 200);
}

// ---------- сессии ----------

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

function readCookie(req: IncomingMessage, name: string): string | null {
  const header = req.headers.cookie ?? '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return safeDecode(v.join('='));
  }
  return null;
}

function sessionUser(req: IncomingMessage): { token: string; userId: string; sessionId?: string } | null {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const s = sessions[token];
  if (!s) return null;
  const ageMs = Date.now() - Date.parse(s.createdAt);
  const db = getDb();
  const user = db.users.find((u) => u.id === s.userId);
  const revoked = s.sessionId !== undefined && !db.sessions.some((x) => x.id === s.sessionId);
  if (ageMs > SESSION_DAYS * 86_400_000 || !user || isVezaStaff(user) || revoked) {
    delete sessions[token];
    return null;
  }
  return { token, userId: s.userId, sessionId: s.sessionId };
}

function sessionCookie(token: string, maxAgeSec: number, req: IncomingMessage): string {
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}

// ---------- ответы ----------

function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(data);
}

/** Убирает из ответа то, что браузер видеть не должен: коды из писем и
 *  демонстрационные списки входа. */
function sanitize(name: string, result: unknown): unknown {
  if (result && typeof result === 'object') {
    const r = result as Record<string, unknown>;
    if ('demoCode' in r) r.demoCode = '';
    if (name === 'fetchAuthOverview') {
      r.users = [];
      r.sampleInvites = [];
    }
  }
  return result;
}

function statusFor(err: ApiError): number {
  switch (err.code) {
    case 'FORBIDDEN':
      return 403;
    case 'NOT_FOUND':
      return 404;
    case 'VALIDATION':
      return 400;
    default:
      return 503;
  }
}

/** Отмечает активность устройства (не чаще раза в минуту). */
function touchSession(sessionId: string): void {
  const entry = getDb().sessions.find((x) => x.id === sessionId);
  if (!entry) return;
  const now = Date.now();
  if (now - Date.parse(entry.lastActiveAt) > 60_000) entry.lastActiveAt = new Date(now).toISOString();
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new ApiError('VALIDATION', 'Слишком большой запрос.');
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const ALLOWED = new Set<string>(RPC_NAMES);

// ---------- защита входа ----------

const TRUST_PROXY = process.env.LK_TRUST_PROXY === '1';

function clientIp(req: IncomingMessage): string {
  if (TRUST_PROXY) {
    const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim();
    if (forwarded) return forwarded;
  }
  return req.socket.remoteAddress ?? 'unknown';
}

/** Сколько раз за окно можно вызвать операцию входа и работы с кодами с одного адреса. */
const RATE_RULES: Record<string, { limit: number; windowMs: number }> = {
  signInWithPassword: { limit: 10, windowMs: 10 * 60_000 },
  verifyInviteEmailCode: { limit: 10, windowMs: 10 * 60_000 },
  completeInviteRegistration: { limit: 10, windowMs: 10 * 60_000 },
  confirmPasswordReset: { limit: 10, windowMs: 10 * 60_000 },
  sendInviteVerificationCode: { limit: 5, windowMs: 10 * 60_000 },
  requestPasswordReset: { limit: 5, windowMs: 10 * 60_000 },
  requestNewInviteLink: { limit: 5, windowMs: 10 * 60_000 },
  validateInviteToken: { limit: 30, windowMs: 10 * 60_000 },
};
const rateHits = new Map<string, number[]>();

/** Возвращает через сколько секунд можно повторить, или 0, если запрос разрешён. */
function rateLimited(name: string, ip: string, now = Date.now()): number {
  const rule = RATE_RULES[name];
  if (!rule) return 0;
  const key = `${name}|${ip}`;
  const hits = (rateHits.get(key) ?? []).filter((t) => now - t < rule.windowMs);
  if (hits.length >= rule.limit) {
    rateHits.set(key, hits);
    return Math.ceil((rule.windowMs - (now - hits[0])) / 1000);
  }
  hits.push(now);
  rateHits.set(key, hits);
  return 0;
}

setInterval(() => {
  const now = Date.now();
  for (const [key, hits] of rateHits) {
    const rule = RATE_RULES[key.split('|')[0]];
    if (!rule || hits.every((t) => now - t >= rule.windowMs)) rateHits.delete(key);
  }
}, 5 * 60_000).unref();

/** Запрос с другого сайта (cookie SameSite=Lax его и так не пропустит, это второй рубеж). */
function crossSiteOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin || origin === 'null') return origin === 'null';
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return true;
  }
  const allowed = new Set<string>([String(req.headers.host ?? '')]);
  const forwardedHost = String(req.headers['x-forwarded-host'] ?? '').split(',')[0].trim();
  if (TRUST_PROXY && forwardedHost) allowed.add(forwardedHost);
  if (process.env.LK_PUBLIC_URL) {
    try {
      allowed.add(new URL(process.env.LK_PUBLIC_URL).host);
    } catch {
      // неверный адрес в настройках не должен ронять сервер
    }
  }
  return !allowed.has(originHost);
}

async function handleRpc(req: IncomingMessage, res: ServerResponse, name: string): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { code: 'VALIDATION', message: 'Нужен POST.' });
    return;
  }
  const fn = (Api as Record<string, unknown>)[name];
  if (!ALLOWED.has(name) || typeof fn !== 'function') {
    sendJson(res, 404, { code: 'NOT_FOUND', message: 'Нет такой операции.' });
    return;
  }
  if (crossSiteOrigin(req)) {
    sendJson(res, 403, { code: 'FORBIDDEN', message: 'Запрос с другого сайта отклонён.' });
    return;
  }
  const retryAfter = rateLimited(name, clientIp(req));
  if (retryAfter > 0) {
    const minutes = Math.max(1, Math.ceil(retryAfter / 60));
    sendJson(
      res,
      429,
      { code: 'VALIDATION', message: `Слишком много попыток. Повторите примерно через ${minutes} мин.` },
      { 'Retry-After': String(retryAfter) },
    );
    return;
  }

  let args: unknown[] = [];
  try {
    const raw = await readBody(req);
    const parsed = raw ? (JSON.parse(raw) as { args?: unknown }) : {};
    args = Array.isArray(parsed.args) ? parsed.args : [];
  } catch {
    sendJson(res, 400, { code: 'VALIDATION', message: 'Неверный формат запроса.' });
    return;
  }

  const session = sessionUser(req);
  const db = getDb();
  db.currentUserId = session?.userId ?? null;
  activeSessionId = session?.sessionId ?? null;
  if (session?.sessionId) touchSession(session.sessionId);

  // Правила кабинета не ждут ни таймеров, ни ввода-вывода: вызов вместе
  // с цепочками .then() завершается в микрозадачах, до обработки любого
  // другого запроса. Поэтому общий db.currentUserId не перепутается.
  let outcome: { ok: true; value: unknown } | { ok: false; error: unknown };
  try {
    outcome = { ok: true, value: await (fn as (...a: unknown[]) => unknown)(...args) };
  } catch (error) {
    outcome = { ok: false, error };
  }
  let userAfter = db.currentUserId;
  db.currentUserId = null;
  activeSessionId = null;
  const afterUser = userAfter ? db.users.find((u) => u.id === userAfter) : undefined;
  if (afterUser && isVezaStaff(afterUser)) {
    userAfter = null;
    outcome = {
      ok: false,
      error: new ApiError('FORBIDDEN', 'Кабинет — для проектировщиков. Сотрудники ВЕЗА работают во внутренней системе.'),
    };
  }

  const headers: Record<string, string> = {};
  if ((session?.userId ?? null) !== userAfter) {
    if (session) delete sessions[session.token];
    if (userAfter) {
      const token = randomBytes(32).toString('base64url');
      const deviceSession = db.sessions.find((x) => x.userId === userAfter && x.current);
      sessions[token] = {
        userId: userAfter,
        createdAt: new Date().toISOString(),
        sessionId: deviceSession?.id,
      };
      headers['Set-Cookie'] = sessionCookie(token, SESSION_DAYS * 86_400, req);
    } else {
      headers['Set-Cookie'] = sessionCookie('', 0, req);
    }
  }

  scheduleSave();
  if (outcome.ok) {
    sendJson(res, 200, { result: sanitize(name, outcome.value) ?? null }, headers);
  } else {
    const err = outcome.error;
    if (err instanceof ApiError) {
      sendJson(res, statusFor(err), { code: err.code, message: err.message }, headers);
    } else {
      console.error(`Ошибка в ${name}:`, err);
      sendJson(res, 500, { code: 'NETWORK', message: 'Внутренняя ошибка сервера.' }, headers);
    }
  }
}

// ---------- приглашения от ВЕЗА ----------

function isLoopback(req: IncomingMessage): boolean {
  const a = req.socket.remoteAddress ?? '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}

const DESIGNER_ROLES = new Set(['designer_owner', 'designer_member', 'designer_viewer']);

/** Выдача личной ссылки проектировщику. Только с этого компьютера и
 *  только с ключом из data/staff.key — это временная замена внутренней
 *  системы ВЕЗА. */
async function handleStaffInvite(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST' || !isLoopback(req) || req.headers['x-staff-key'] !== staffKey) {
    sendJson(res, 404, { code: 'NOT_FOUND', message: 'Нет такого адреса.' });
    return;
  }
  let input: { email?: string; name?: string; org?: string; city?: string; role?: string; days?: number };
  try {
    input = JSON.parse(await readBody(req));
  } catch {
    sendJson(res, 400, { code: 'VALIDATION', message: 'Неверный формат запроса.' });
    return;
  }
  const role = input.role ?? 'designer_owner';
  if (!input.email || !input.org || !DESIGNER_ROLES.has(role)) {
    sendJson(res, 400, { code: 'VALIDATION', message: 'Нужны почта и организация; роль — только проектировщика.' });
    return;
  }
  const db = getDb();
  const existing = db.organizations.find(
    (o) => !o.isVeza && o.name.trim().toLowerCase() === input.org!.trim().toLowerCase(),
  );
  db.currentUserId = SYSTEM_USER_ID;
  try {
    const invite = await Api.createInvite({
      email: input.email,
      recipientName: input.name,
      role: role as 'designer_owner',
      orgId: existing?.id ?? '',
      newOrgName: existing ? undefined : input.org,
      newOrgCity: existing ? undefined : input.city || '—',
      expiresInDays: input.days ?? 14,
    });
    db.currentUserId = null;
    scheduleSave();
    const base = process.env.LK_PUBLIC_URL ?? `http://localhost:${PORT}`;
    sendJson(res, 200, {
      link: `${base}/?invite=${encodeURIComponent(invite.token)}`,
      email: invite.email,
      orgName: invite.orgName,
      expiresAt: invite.expiresAt,
    });
  } catch (err) {
    db.currentUserId = null;
    const e = err instanceof ApiError ? err : new ApiError('VALIDATION', 'Не удалось создать приглашение.');
    sendJson(res, statusFor(e), { code: e.code, message: e.message });
  }
}

// ---------- статика ----------

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.svg', '.json']);
const compressed = new Map<string, { mtimeMs: number; body: Buffer }>();

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
};

function serveStatic(req: IncomingMessage, res: ServerResponse, urlPath: string): void {
  const decoded = safeDecode(urlPath);
  if (decoded === null || decoded.includes('\0')) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Неверный адрес.');
    return;
  }
  if (!fs.existsSync(DIST_DIR)) {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Интерфейс не собран: выполните npm run build.');
    return;
  }
  const rel = decoded.replace(/^\/+/, '');
  let file = path.resolve(DIST_DIR, rel);
  const inside = file === DIST_DIR || file.startsWith(DIST_DIR + path.sep);
  const exists = inside && fs.existsSync(file) && !fs.statSync(file).isDirectory();
  if (!exists) {
    // Несуществующий файл ресурса — это 404, а не страница кабинета: иначе устаревшая
    // вкладка получит HTML вместо скрипта и закеширует его.
    if (!inside || path.extname(rel) !== '') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('Не найдено.');
      return;
    }
    file = path.join(DIST_DIR, 'index.html');
  }
  const ext = path.extname(file);
  const type = TYPES[ext] ?? 'application/octet-stream';
  const hashedAsset = file.includes(`${path.sep}assets${path.sep}`);
  const headers: Record<string, string> = {
    'Content-Type': type,
    'Cache-Control': hashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
    ...SECURITY_HEADERS,
  };
  const acceptsGzip = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
  if (acceptsGzip && COMPRESSIBLE.has(ext)) {
    const mtimeMs = fs.statSync(file).mtimeMs;
    let entry = compressed.get(file);
    if (!entry || entry.mtimeMs !== mtimeMs) {
      entry = { mtimeMs, body: zlib.gzipSync(fs.readFileSync(file), { level: 9 }) };
      compressed.set(file, entry);
    }
    res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding', 'Content-Length': String(entry.body.length) });
    res.end(entry.body);
    return;
  }
  res.writeHead(200, headers);
  fs.createReadStream(file).pipe(res);
}

// ---------- запуск ----------

loadState();

const server = createServer((req, res) => {
  let url: URL;
  try {
    url = new URL(req.url ?? '/', 'http://localhost');
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Неверный адрес.');
    return;
  }
  const match = url.pathname.match(/^\/api\/rpc\/([A-Za-z]+)$/);
  const fail = (err: unknown): void => {
    console.error('Необработанная ошибка запроса:', err);
    if (!res.headersSent) sendJson(res, 500, { code: 'NETWORK', message: 'Внутренняя ошибка сервера.' });
    else res.end();
  };
  if (match) {
    handleRpc(req, res, match[1]).catch(fail);
    return;
  }
  if (url.pathname === '/api/staff/invite') {
    handleStaffInvite(req, res).catch(fail);
    return;
  }
  if (url.pathname.startsWith('/api/')) {
    sendJson(res, 404, { code: 'NOT_FOUND', message: 'Нет такого адреса.' });
    return;
  }
  serveStatic(req, res, url.pathname);
});

server.listen(PORT, HOST, () => {
  console.log(`Кабинет ВЕЗА: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(`Данные: ${DATA_DIR}`);
});

function shutdown(): void {
  if (saveTimer) clearTimeout(saveTimer);
  try {
    saveNow();
  } finally {
    process.exit(0);
  }
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
