// Сервер кабинета: хранит данные, держит сессии входа и выполняет
// правила кабинета (src/api/local.ts, auth.ts) от имени вошедшего
// пользователя. Браузер вызывает функции через POST /api/rpc/<имя>.
//
// Хранилище — файл data/state.json. Переход на PostgreSQL — шаг С1 плана.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomBytes, scryptSync, timingSafeEqual, randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import * as Api from '../src/api/local';
import { ApiError, setApiSimConfig } from '../src/api/client';
import { eventLog } from '../src/api/events';
import { createEmptyDbState, getDb, replaceDb, type MockDbState } from '../src/api/mockDb';
import { configureRuntime } from '../src/api/runtime';
import { RPC_NAMES } from '../src/api/rpcNames';
import type { AuditEvent, UserProfile } from '../src/types/domain';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.resolve(process.env.LK_DATA_DIR ?? path.join(ROOT, 'data'));
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const OUTBOX_FILE = path.join(DATA_DIR, 'почта.txt');
const FIRST_LOGIN_FILE = path.join(DATA_DIR, 'первый-вход.txt');
const DIST_DIR = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.LK_HOST ?? '127.0.0.1';
const COOKIE = 'lk_session';
const SESSION_DAYS = 30;
const MAX_BODY = 5 * 1024 * 1024;

interface StoredSession {
  userId: string;
  createdAt: string;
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

function verifyPassword(stored: string | undefined, password: string): boolean {
  if (!stored?.startsWith('scrypt$')) return false;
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

configureRuntime({
  trustActorArgument: false,
  hashPassword,
  verifyPassword,
  makeCode: () => String(randomInt(0, 1_000_000)).padStart(6, '0'),
  makeToken: () => randomBytes(12).toString('hex'),
  sendMail,
});
setApiSimConfig({ latencyMs: 0, errorRate: 0 });

// ---------- хранилище ----------

function bootstrapState(): MockDbState {
  const state = createEmptyDbState();
  const now = new Date().toISOString();
  state.organizations.push({ id: 'org-veza', name: 'ООО «ВЕЗА»', city: 'Москва', isVeza: true });
  const email = (process.env.LK_ADMIN_EMAIL ?? 'admin@veza.local').toLowerCase();
  const password = randomBytes(6).toString('base64url');
  const admin: UserProfile = {
    id: 'u-admin',
    name: 'Администратор',
    initials: 'АД',
    email,
    role: 'admin',
    roleLabel: 'Администратор · ВЕЗА',
    orgId: 'org-veza',
    orgName: 'ООО «ВЕЗА»',
    emailVerified: true,
    accessGrantedAt: now,
  };
  state.users.push(admin);
  state.passwordsByEmail[email] = hashPassword(password);
  const note =
    `Первый вход в кабинет\n\nПочта: ${email}\nПароль: ${password}\n\n` +
    `После входа смените пароль в профиле, затем пригласите сотрудников и проектировщиков ` +
    `в разделе «Приглашения». Этот файл можно удалить.\n`;
  fs.writeFileSync(FIRST_LOGIN_FILE, note, 'utf8');
  console.log(`\nСоздан администратор.\n  Почта:  ${email}\n  Пароль: ${password}\n  (записано в ${FIRST_LOGIN_FILE})\n`);
  return state;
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
}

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

function readCookie(req: IncomingMessage, name: string): string | null {
  const header = req.headers.cookie ?? '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

function sessionUser(req: IncomingMessage): { token: string; userId: string } | null {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const s = sessions[token];
  if (!s) return null;
  const ageMs = Date.now() - Date.parse(s.createdAt);
  if (ageMs > SESSION_DAYS * 86_400_000 || !getDb().users.some((u) => u.id === s.userId)) {
    delete sessions[token];
    return null;
  }
  return { token, userId: s.userId };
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

  // Правила кабинета не ждут ни таймеров, ни ввода-вывода: вызов вместе
  // с цепочками .then() завершается в микрозадачах, до обработки любого
  // другого запроса. Поэтому общий db.currentUserId не перепутается.
  let outcome: { ok: true; value: unknown } | { ok: false; error: unknown };
  try {
    outcome = { ok: true, value: await (fn as (...a: unknown[]) => unknown)(...args) };
  } catch (error) {
    outcome = { ok: false, error };
  }
  const userAfter = db.currentUserId;
  db.currentUserId = null;

  const headers: Record<string, string> = {};
  if ((session?.userId ?? null) !== userAfter) {
    if (session) delete sessions[session.token];
    if (userAfter) {
      const token = randomBytes(32).toString('base64url');
      sessions[token] = { userId: userAfter, createdAt: new Date().toISOString() };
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

function serveStatic(req: IncomingMessage, res: ServerResponse, urlPath: string): void {
  if (!fs.existsSync(DIST_DIR)) {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Интерфейс не собран: выполните npm run build.');
    return;
  }
  const rel = decodeURIComponent(urlPath).replace(/^\/+/, '');
  let file = path.resolve(DIST_DIR, rel);
  if (!file.startsWith(DIST_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    file = path.join(DIST_DIR, 'index.html');
  }
  const type = TYPES[path.extname(file)] ?? 'application/octet-stream';
  const cache = file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache';
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache });
  fs.createReadStream(file).pipe(res);
}

// ---------- запуск ----------

loadState();

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const match = url.pathname.match(/^\/api\/rpc\/([A-Za-z]+)$/);
  if (match) {
    void handleRpc(req, res, match[1]);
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
