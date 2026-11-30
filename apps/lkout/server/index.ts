import { handleProjectFilesRpc, handleProjectFileStream, isProjectFilesRpc, type StorageProxyDeps } from './storageProxy';
import { CatalogSyncService, reconcilePositionWithCatalog, type ReconcilePositionRecord } from './catalogSync';
import type { HvacProject } from '../src/types/hvac';
// Сервер кабинета: хранит данные, держит сессии входа и выполняет
// правила кабинета (src/api/local.ts, auth.ts) от имени вошедшего
// пользователя. Браузер вызывает функции через POST /api/rpc/<имя>.
//
// Хранилище — файл data/state.json. Переход на PostgreSQL — шаг С1 плана.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual, randomInt } from 'node:crypto';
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
import type { EventEnvelope } from '@veza/core';
import { createServiceKeyStore, IdempotencyCache, requireService } from './service/keys';
import { createServiceClient, PeerHealthMonitor } from './service/client';
import { ServiceOutbox } from './service/outbox';
import { ServiceInbox } from './service/inbox';
import { createJsonStorage } from './storage/json';
import { createPostgresStorage } from './storage/postgres';
import type { LkoutStorage, PersistedSnapshot, StoredSession } from './storage/types';
import { createMailTransport } from './mail/transport';
import { MailOutbox, type MailPreferences } from './mail/outbox';
import { loadMailSigningSecret, verifyUnsubscribeToken } from './mail/templates';
import { MessageDigestCollector } from './mail/digest';
import { EmailCodeGuard, LoginRateLimiter, PasswordResetTokenStore } from './authGuard';
import { RepLinkStore } from './repLinks';
import { publicTestProfiles, seedTestProfiles, testProfilesEnabled } from './testProfiles';
import { PortalSettingsStore } from './staff/settings';
import { handleStaffRoutes } from './staff/routes';
import {
  checkSubmissionLimits,
  isSubmittedLikeStatus,
  normalizeRequestStatus,
  onDesignerRepliedToThread,
  onDesignerRequestSubmitted,
  type StaffRequestRecord,
} from './staff/requests';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.resolve(process.env.LK_DATA_DIR ?? path.join(ROOT, 'data'));
const OUTBOX_FILE = path.join(DATA_DIR, 'почта.txt');
const STAFF_KEY_FILE = path.join(DATA_DIR, 'staff.key');
const DB_KIND = (process.env.LKOUT_DB ?? 'json').trim().toLowerCase();
const SAVE_RETRY_DELAY_MS = Number(process.env.LKOUT_SAVE_RETRY_MS ?? 1000);
const SAVE_MAX_RETRIES = 5;
const SYSTEM_USER_ID = 'u-system';
const DIST_DIR = path.join(ROOT, 'dist');
const PORT = Number(process.env.LKOUT_PORT ?? process.env.PORT ?? 3000);
const HOST = process.env.LK_HOST ?? '127.0.0.1';
const INTERNAL_PORT_ENV = process.env.LKOUT_INTERNAL_PORT;
const INTERNAL_PORT = INTERNAL_PORT_ENV !== undefined ? Number(INTERNAL_PORT_ENV) : 0;
const INTERNAL_HOST = process.env.LKOUT_INTERNAL_HOST ?? '127.0.0.1';
const COOKIE = 'lk_session';
const SESSION_DAYS = 30;
const MAX_BODY = 5 * 1024 * 1024;
const MAX_PASSWORD_LENGTH = 200;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;

let sessions: Record<string, StoredSession> = {};
let storage: LkoutStorage;
let storageDegraded = false;
let saveInFlight = false;
let savePending = false;
let recoveryTimer: NodeJS.Timeout | null = null;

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
    // Неизвестная почта отвечает так же долго, как известная: по времени ответа нельзя узнать, кто зарегистрирован.
    scryptSync(password, DUMMY_SALT, 64);
    return false;
  }
  const [, saltHex, hashHex] = stored.split('$');
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(expected, actual);
}

const TEST_PROFILES_ON = testProfilesEnabled();
const loginLimiter = new LoginRateLimiter();
const resetTokens = new PasswordResetTokenStore();
const repCodeGuard = new EmailCodeGuard();
const repLinkStore = new RepLinkStore(DATA_DIR);
const settingsStore = new PortalSettingsStore(DATA_DIR);
const mailTransport = createMailTransport(DATA_DIR);
const mailOutbox = new MailOutbox({ dataDir: DATA_DIR, transport: mailTransport });
const mailSigningSecret = loadMailSigningSecret(DATA_DIR);
const mailDigest = new MessageDigestCollector({
  outbox: mailOutbox,
  publicUrl: process.env.LK_PUBLIC_URL ?? `http://localhost:${PORT}`,
  signingSecret: mailSigningSecret,
});
mailOutbox.start();
mailDigest.start();

function sendMail(mail: { to: string; subject: string; text: string }): void {
  const kind = /сброс|парол/i.test(mail.subject)
    ? 'reset'
    : /приглаш/i.test(mail.subject)
      ? 'invite'
      : 'code';
  mailOutbox.enqueue({ kind, mail });
  if (mailTransport.mode === 'file') {
    // Без SMTP пишем сразу в почта.txt, чтобы код был доступен мгновенно.
    void mailOutbox.flush();
  }
}

let activeSessionId: string | null = null;

/** Код подтверждения в хранилище лежит только в виде HMAC с секретом сервера. */
function hashCode(code: string): string {
  return createHmac('sha256', mailSigningSecret).update(code.trim()).digest('hex');
}

configureRuntime({
  trustActorArgument: false,
  currentSessionId: () => activeSessionId,
  hashCode,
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

function buildStorage(): LkoutStorage {
  if (DB_KIND === 'postgres') {
    const url = process.env.DATABASE_URL?.trim();
    if (!url) {
      throw new Error('Для LKOUT_DB=postgres требуется переменная окружения DATABASE_URL.');
    }
    return createPostgresStorage({ connectionString: url });
  }
  if (DB_KIND !== 'json') {
    throw new Error(`Неизвестное значение LKOUT_DB: ${DB_KIND}. Допустимо: json или postgres.`);
  }
  return createJsonStorage(DATA_DIR);
}

function captureSnapshot(): PersistedSnapshot {
  const db = getDb();
  return {
    db: { ...db, currentUserId: null },
    events: eventLog.snapshot(),
    sessions: { ...sessions },
  };
}

async function loadState(): Promise<void> {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  storage = buildStorage();
  await storage.init();
  const stored = await storage.load();
  if (stored) {
    replaceDb(stored.db);
    eventLog.seed(stored.events ?? []);
    // Сессии прежних версий лежали под самим токеном; теперь ключ — SHA-256 (64 hex-знака). Старые гасим.
    sessions = Object.fromEntries(Object.entries(stored.sessions ?? {}).filter(([k]) => /^[0-9a-f]{64}$/.test(k)));
  } else {
    replaceDb(bootstrapState());
    eventLog.seed([]);
    sessions = {};
    await storage.save(captureSnapshot());
  }
  getDb().currentUserId = null;
  if (TEST_PROFILES_ON) {
    seedTestProfiles(getDb(), hashPassword, verifyPassword);
    await storage.save(captureSnapshot());
    console.log('Тестовый режим: встроенные профили включены (docs/test-profiles.md). На боевом сервере выключить: LKOUT_TEST_PROFILES=0.');
  }
  staffKey = ensureStaffKey();
}

let staffKey = '';

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function persistWithRetries(): Promise<void> {
  if (saveInFlight) {
    savePending = true;
    return;
  }
  saveInFlight = true;
  try {
    do {
      savePending = false;
      let lastErr: unknown = null;
      let saved = false;
      for (let attempt = 1; attempt <= SAVE_MAX_RETRIES; attempt++) {
        try {
          await storage.save(captureSnapshot());
          saved = true;
          break;
        } catch (err) {
          lastErr = err;
          if (attempt < SAVE_MAX_RETRIES) {
            await sleepMs(SAVE_RETRY_DELAY_MS);
          }
        }
      }
      if (saved) {
        if (storageDegraded) {
          storageDegraded = false;
          console.log('[Хранилище] Связь с базой восстановлена, запись возобновлена.');
        }
      } else {
        storageDegraded = true;
        console.error('[Хранилище] Сбой сохранения после 5 попыток, изменяющие RPC приостановлены:', lastErr);
        scheduleRecovery();
        break;
      }
    } while (savePending);
  } finally {
    saveInFlight = false;
  }
}

function scheduleRecovery(): void {
  if (recoveryTimer) return;
  recoveryTimer = setTimeout(() => {
    recoveryTimer = null;
    if (!storageDegraded) return;
    void persistWithRetries();
  }, Math.max(SAVE_RETRY_DELAY_MS * 2, 200));
  recoveryTimer.unref();
}

let saveTimer: NodeJS.Timeout | null = null;
function scheduleSave(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void persistWithRetries();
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

/** В хранилище сессия лежит под SHA-256 от токена из cookie: утечка копии данных не даёт войти. */
function sessionKey(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function sessionUser(req: IncomingMessage): { token: string; userId: string; sessionId?: string } | null {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const key = sessionKey(token);
  const s = sessions[key];
  if (!s) return null;
  const ageMs = Date.now() - Date.parse(s.createdAt);
  const db = getDb();
  const user = db.users.find((u) => u.id === s.userId);
  // Устройство убрали из списка («Завершить остальные», смена пароля) — cookie перестаёт работать.
  const revoked = s.sessionId !== undefined && !db.sessions.some((x) => x.id === s.sessionId);
  if (ageMs > SESSION_DAYS * 86_400_000 || !user || isVezaStaff(user) || revoked) {
    delete sessions[key];
    return null;
  }
  return { token: key, userId: s.userId, sessionId: s.sessionId };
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

// ---------- ограничение частоты и чужие сайты ----------

const TRUST_PROXY = process.env.LK_TRUST_PROXY === '1';

function clientIp(req: IncomingMessage): string {
  if (TRUST_PROXY) {
    const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim();
    if (forwarded) return forwarded;
  }
  return req.socket.remoteAddress ?? 'unknown';
}

// Вход по паролю ограничивает LoginRateLimiter; здесь — остальные операции с кодами и ссылками.
const RATE_RULES: Record<string, { limit: number; windowMs: number }> = {
  verifyInviteEmailCode: { limit: 10, windowMs: 10 * 60_000 },
  completeInviteRegistration: { limit: 10, windowMs: 10 * 60_000 },
  confirmPasswordReset: { limit: 10, windowMs: 10 * 60_000 },
  sendInviteVerificationCode: { limit: 5, windowMs: 10 * 60_000 },
  requestPasswordReset: { limit: 5, windowMs: 10 * 60_000 },
  requestNewInviteLink: { limit: 5, windowMs: 10 * 60_000 },
  validateInviteToken: { limit: 30, windowMs: 10 * 60_000 },
  'rep-links:view': { limit: 60, windowMs: 10 * 60_000 },
  'rep-links:send-code': { limit: 10, windowMs: 10 * 60_000 },
  'rep-links:register': { limit: 10, windowMs: 10 * 60_000 },
};
const rateHits = new Map<string, number[]>();

/** Через сколько секунд можно повторить, или 0, если запрос разрешён. */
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

/** Запрос с другого сайта (SameSite=Lax его и так не пропустит; это второй рубеж). */
function crossSiteOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return false;
  if (origin === 'null') return true;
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
// Читающие операции продолжают работать, даже если база временно недоступна (R02).
const READ_ONLY_RPCS = new Set<string>([
  'fetchAuthOverview',
  'fetchCabinetBootstrap',
  'fetchPortalCounts',
  'listVisibleEvents',
  'listOrganizations',
  'listInvites',
  'validateInviteToken',
  'listMySessions',
]);


type ProjectOutboxEventType = 'project.created' | 'project.updated' | 'project.archived';

function enqueueProjectEvent(
  type: ProjectOutboxEventType,
  project: HvacProject,
  actorUserId: string,
): void {
  const db = getDb();
  const org = db.organizations.find((o) => o.id === project.orgId);
  serviceOutbox.enqueue({
    type: type as import('@veza/core').DomainEvent['type'],
    actor: { id: actorUserId, role: 'designer' },
    at: new Date().toISOString(),
    projectId: project.id,
    subject: { kind: 'project', id: project.id },
    visibility: 'all',
    payload: {
      externalId: project.id,
      name: project.name,
      code: project.code ?? '',
      description: project.buildingType ?? '',
      externalOrgId: project.orgId,
      externalOrgName: org?.name ?? '',
      archived: Boolean(project.archived),
    },
  });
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
  if (storageDegraded && !READ_ONLY_RPCS.has(name)) {
    sendJson(res, 503, { ok: false, code: 'STORAGE', message: 'Хранилище временно недоступно.' });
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

  const remoteIp = req.socket.remoteAddress ?? '127.0.0.1';
  if (name === 'signInWithPassword') {
    const emailArg = typeof args[0] === 'string' ? args[0] : '';
    const check = loginLimiter.check(emailArg, remoteIp);
    if (check.blocked) {
      sendJson(res, 429, {
        ok: false,
        code: 'TOO_MANY',
        message: `Слишком много неудачных попыток входа. Повторите через ${check.retryAfterSec} с.`,
        retryAfterSec: check.retryAfterSec,
      });
      return;
    }
  }

  const session = sessionUser(req);
  const db = getDb();
  db.currentUserId = session?.userId ?? null;
  activeSessionId = session?.sessionId ?? null;
  if (session?.sessionId) touchSession(session.sessionId);
  // Отправка = переход из черновика в любой «отправленный» статус. Правка уже отправленной заявки
  // отправкой не считается: иначе каждая правка заново гоняла бы проверку позиций.
  let submitIds: string[] = [];
  if (name === 'updateRequest' && session?.userId) {
    const reqObj = args[0] as { id?: string; status?: string; items?: unknown[] } | undefined;
    const prev = reqObj?.id ? (db.requests as StaffRequestRecord[]).find((r) => r.id === reqObj.id) : undefined;
    if (reqObj && prev && normalizeRequestStatus(prev) === 'draft' && isSubmittedLikeStatus(reqObj.status)) {
      const limit = checkSubmissionLimits(prev, session.userId, staffCtx, Array.isArray(reqObj.items) ? reqObj.items.length : prev.items.length);
      if (!limit.ok) {
        db.currentUserId = null;
        sendJson(res, 400, { ok: false, code: 'LIMIT', message: limit.message });
        return;
      }
      submitIds = [prev.id];
    }
  }
  if (name === 'splitPartialRequestSubmission' && session?.userId) {
    const params = args[0] as { sourceRequestId?: string; selectedItemIds?: unknown[] } | undefined;
    const src = params?.sourceRequestId ? (db.requests as StaffRequestRecord[]).find((r) => r.id === params.sourceRequestId) : undefined;
    if (src && normalizeRequestStatus(src) === 'draft') {
      const count = Array.isArray(params?.selectedItemIds) ? params.selectedItemIds.length : 0;
      const limit = checkSubmissionLimits(src, session.userId, staffCtx, count);
      if (!limit.ok) {
        db.currentUserId = null;
        sendJson(res, 400, { ok: false, code: 'LIMIT', message: limit.message });
        return;
      }
    }
  }
  // Пока доступ пользователя в статусе pending, отправка заявки переводит её в pending_confirmation (R04).
  const pendingUser = session?.userId
    ? (db.users.find((item) => item.id === session.userId) as (UserProfile & { accessStatus?: string }) | undefined)
    : undefined;
  if (name === 'updateRequest' && pendingUser?.accessStatus === 'pending') {
    const reqObj = args[0] as { status?: string } | undefined;
    if (reqObj && submitIds.length > 0 && reqObj.status !== 'pending_confirmation') reqObj.status = 'pending_confirmation';
  }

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
      sessions[sessionKey(token)] = {
        userId: userAfter,
        createdAt: new Date().toISOString(),
        sessionId: deviceSession?.id,
      };
      headers['Set-Cookie'] = sessionCookie(token, SESSION_DAYS * 86_400, req);
    } else {
      headers['Set-Cookie'] = sessionCookie('', 0, req);
    }
  }

  if (name === 'signInWithPassword') {
    const emailArg = typeof args[0] === 'string' ? args[0] : '';
    if (outcome.ok) {
      loginLimiter.recordSuccess(emailArg, remoteIp);
    } else {
      loginLimiter.recordFailure(emailArg, remoteIp);
    }
  }
  if (outcome.ok && name === 'updateRequest' && session?.userId && submitIds.length > 0) {
    const liveReq = (getDb().requests as StaffRequestRecord[]).find((r) => r.id === submitIds[0]);
    if (liveReq && isSubmittedLikeStatus(liveReq.status as string)) {
      const subCheck = onDesignerRequestSubmitted(liveReq, session.userId, staffCtx);
      if (!subCheck.ok) {
        // Лимит проверен до записи; сюда попадаем только при гонке. Возвращаем черновик.
        liveReq.status = 'draft';
        liveReq.turn = 'designer';
        sendJson(res, 400, { ok: false, code: 'LIMIT', message: subCheck.message }, headers);
        return;
      }
      outcome = { ok: true, value: JSON.parse(JSON.stringify(liveReq)) };
    }
  }
  if (outcome.ok && name === 'splitPartialRequestSubmission' && session?.userId) {
    const result = outcome.value as { submitted?: { id: string }; remaining?: { id: string } | null } | undefined;
    const liveReq = result?.submitted ? (getDb().requests as StaffRequestRecord[]).find((r) => r.id === result.submitted!.id) : undefined;
    if (liveReq && isSubmittedLikeStatus(liveReq.status as string)) {
      if (pendingUser?.accessStatus === 'pending') liveReq.status = 'pending_confirmation' as never;
      const subCheck = onDesignerRequestSubmitted(liveReq, session.userId, staffCtx);
      if (subCheck.ok) {
        outcome = {
          ok: true,
          value: { ...result, submitted: JSON.parse(JSON.stringify(liveReq)) },
        };
      }
    }
  }
  if (outcome.ok && (name === 'sendMessage' || name === 'postChatMessage') && session?.userId) {
    const threadId = typeof args[0] === 'string' ? args[0] : '';
    const thr = getDb().threads.find((t) => t.id === threadId);
    if (thr?.projectId) {
      onDesignerRepliedToThread(thr.projectId, session.userId, staffCtx);
    }
  }
  if (outcome.ok && session?.userId) {
    if (name === 'createProject' || name === 'createProjectWithData') {
      const created = outcome.value as HvacProject | undefined;
      if (created?.id) enqueueProjectEvent('project.created', created, session.userId);
    } else if (name === 'updateProject') {
      const updated = outcome.value as { project?: HvacProject } | undefined;
      if (updated?.project?.id) enqueueProjectEvent('project.updated', updated.project, session.userId);
    } else if (name === 'archiveProject') {
      const archived = outcome.value as HvacProject | undefined;
      if (archived?.id) enqueueProjectEvent('project.archived', archived, session.userId);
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

// ---------- сброс пароля по ссылке и ссылки представителя (R04) ----------

function closeAllUserSessions(userId: string): void {
  for (const [tok, sess] of Object.entries(sessions)) {
    if (sess.userId === userId) delete sessions[tok];
  }
  const db = getDb();
  db.sessions = db.sessions.filter((s) => s.userId !== userId);
}

async function handleResetRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let body: { email?: string };
  try {
    body = JSON.parse(await readBody(req)) as { email?: string };
  } catch {
    sendJson(res, 400, { ok: false, code: 'VALIDATION', message: 'Неверный формат запроса.' });
    return;
  }
  const email = (body.email ?? '').trim().toLowerCase();
  const db = getDb();
  const user = db.users.find((u) => u.email.toLowerCase() === email && !isVezaStaff(u));
  if (user) {
    const rec = resetTokens.issue(user.id, email);
    const base = (process.env.LK_PUBLIC_URL ?? `http://localhost:${PORT}`).replace(/\/+$/, '');
    const resetUrl = `${base}/cabinet/reset?token=${encodeURIComponent(rec.token)}`;
    sendMail({
      to: email,
      subject: 'Сброс пароля кабинета ВЕЗА',
      text: `Ссылка для сброса пароля (действует 1 час, одноразовая): ${resetUrl}`,
    });
  }
  // Ответ для известной и неизвестной почты строго одинаковый (R04).
  sendJson(res, 200, {
    ok: true,
    message: 'Если учётная запись существует, ссылка для сброса пароля отправлена на почту.',
  });
}

async function handleResetConfirm(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let body: { token?: string; newPassword?: string };
  try {
    body = JSON.parse(await readBody(req)) as { token?: string; newPassword?: string };
  } catch {
    sendJson(res, 400, { ok: false, code: 'VALIDATION', message: 'Неверный формат запроса.' });
    return;
  }
  const newPass = body.newPassword ?? '';
  if (newPass.length < 8) {
    sendJson(res, 400, { ok: false, code: 'VALIDATION', message: 'Пароль должен содержать минимум 8 символов.' });
    return;
  }
  const rec = resetTokens.consume(body.token ?? '');
  if (!rec) {
    sendJson(res, 400, { ok: false, code: 'VALIDATION', message: 'Ссылка для сброса недействительна или истекла.' });
    return;
  }
  const db = getDb();
  db.passwordsByEmail[rec.email] = hashPassword(newPass);
  closeAllUserSessions(rec.userId);
  scheduleSave();
  sendMail({
    to: rec.email,
    subject: 'Пароль в кабинете ВЕЗА изменён',
    text: 'Пароль вашей учётной записи успешно изменён. Все прежние сессии завершены.',
  });
  sendJson(res, 200, { ok: true });
}

async function handlePublicRepLinks(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<void> {
  const parts = pathname.split('/').filter(Boolean); // ['api', 'rep-links', token, action?]
  const token = safeDecode(parts[2] ?? '') ?? '';
  const action = parts[3] ?? '';
  // Страницы по ссылке открыты всем: без ограничения по адресу через них можно рассылать письма и подбирать коды.
  const repRetry = rateLimited(`rep-links:${action || 'view'}`, clientIp(req));
  if (repRetry > 0) {
    sendJson(
      res,
      429,
      { ok: false, code: 'TOO_MANY', message: 'Слишком много попыток. Повторите позже.', retryAfterSec: repRetry },
      { 'Retry-After': String(repRetry) },
    );
    return;
  }
  const link = repLinkStore.findActiveByToken(token);
  if (!link) {
    sendJson(res, 410, {
      ok: false,
      code: 'LINK_EXPIRED',
      message: 'Ссылка больше не действует, обратитесь к представителю ВЕЗА.',
    });
    return;
  }
  if (!action && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      link: { region: link.region, staffName: link.staffName, orgHint: link.orgHint ?? '' },
    });
    return;
  }
  if (action === 'send-code' && req.method === 'POST') {
    let body: { email?: string };
    try {
      body = JSON.parse(await readBody(req)) as { email?: string };
    } catch {
      sendJson(res, 400, { ok: false, code: 'VALIDATION', message: 'Неверный формат запроса.' });
      return;
    }
    const email = (body.email ?? '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      sendJson(res, 400, { ok: false, code: 'VALIDATION', message: 'Укажите корректную почту.' });
      return;
    }
    const codeKey = `rep:${link.id}:${email}`;
    const canSend = repCodeGuard.canIssue(codeKey);
    if (!canSend.ok) {
      sendJson(res, 429, {
        ok: false,
        code: 'TOO_MANY',
        message: `Повторная отправка кода доступна через ${canSend.retryAfterSec} с.`,
        retryAfterSec: canSend.retryAfterSec,
      });
      return;
    }
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    repCodeGuard.issue(codeKey, code);
    sendMail({
      to: email,
      subject: 'Код подтверждения регистрации ВЕЗА',
      text: `Код подтверждения: ${code}. Действует 10 минут.`,
    });
    sendJson(res, 200, { ok: true, expiresInSec: 600 });
    return;
  }
  if (action === 'register' && req.method === 'POST') {
    let body: {
      fullName?: string;
      email?: string;
      phone?: string;
      orgName?: string;
      inn?: string;
      city?: string;
      password?: string;
      code?: string;
      consentAccepted?: boolean;
    };
    try {
      body = JSON.parse(await readBody(req)) as typeof body;
    } catch {
      sendJson(res, 400, { ok: false, code: 'VALIDATION', message: 'Неверный формат запроса.' });
      return;
    }
    const email = (body.email ?? '').trim().toLowerCase();
    const fullName = (body.fullName ?? '').trim();
    const orgName = (body.orgName ?? '').trim();
    const inn = (body.inn ?? '').trim();
    const city = (body.city ?? '').trim() || link.region;
    const phone = (body.phone ?? '').trim();
    const passwordLen = (body.password ?? '').length;
    if (fullName.length < 3 || !EMAIL_RE.test(email) || !orgName || passwordLen < 8 || passwordLen > MAX_PASSWORD_LENGTH || !body.consentAccepted) {
      sendJson(res, 400, { ok: false, code: 'VALIDATION', message: 'Заполните обязательные поля анкеты.' });
      return;
    }
    const check = repCodeGuard.verify(`rep:${link.id}:${email}`, body.code ?? '');
    if (!check.ok) {
      sendJson(res, 400, { ok: false, code: 'VALIDATION', message: check.reason });
      return;
    }
    const db = getDb();
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      sendJson(res, 409, { ok: false, code: 'CONFLICT', message: 'Пользователь с такой почтой уже зарегистрирован.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const orgId = `org-pending-${randomBytes(8).toString('hex')}`;
    db.organizations.push({ id: orgId, name: orgName, city, isVeza: false, ...(inn ? { inn } : {}) } as any);
    const userId = `u-${randomBytes(8).toString('hex')}`;
    const initials = fullName
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] ?? '')
      .join('')
      .toUpperCase();
    const user: UserProfile & { accessStatus: 'pending'; phone?: string; inn?: string } = {
      id: userId,
      name: fullName,
      initials: initials || 'ПЗ',
      email,
      role: 'designer_owner',
      roleLabel: `ГИП ОВиК · ${orgName}`,
      orgId,
      orgName,
      section: 'ОВиК',
      assignedManagerName: link.staffName,
      emailVerified: true,
      consentAcceptedAt: nowIso,
      accessGrantedAt: nowIso,
      accessStatus: 'pending',
      phone,
      inn,
    };
    db.users.push(user);
    db.passwordsByEmail[email] = hashPassword(body.password!);
    repLinkStore.incrementUses(link.id);
    repLinkStore.addApplication({
      userId,
      fullName,
      email,
      phone,
      orgName,
      inn,
      city,
      repLinkId: link.id,
      repStaffId: link.staffId,
      repStaffName: link.staffName,
      region: link.region,
      status: 'pending',
      createdAt: nowIso,
    });
    serviceOutbox.enqueue({
      type: 'access.requested',
      actor: { id: userId, role: 'designer' },
      at: nowIso,
      projectId: '',
      subject: { kind: 'project', id: userId },
      visibility: 'all',
      payload: { userId, fullName, orgName, inn, city, repStaffId: link.staffId },
    });
    const sessionToken = randomBytes(32).toString('base64url');
    sessions[sessionKey(sessionToken)] = { userId, createdAt: nowIso };
    scheduleSave();
    sendJson(
      res,
      200,
      { ok: true, user: { id: userId, email, name: fullName, accessStatus: 'pending' } },
      { 'Set-Cookie': sessionCookie(sessionToken, SESSION_DAYS * 86_400, req) },
    );
    return;
  }
  sendJson(res, 404, { ok: false, code: 'NOT_FOUND', message: 'Нет такого адреса.' });
}

// Одиночный порт (без LKOUT_INTERNAL_PORT): те же обработчики, что и на внутреннем порту.
// Раньше здесь жила вторая копия логики, и она расходилась с настоящей.
async function handleStaffViaSinglePort(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  await handleStaffRoutes(req, res, url, staffCtx);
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
    // Несуществующий файл ресурса — 404, а не страница кабинета: иначе устаревшая вкладка
    // получит HTML вместо скрипта и закеширует его.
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

const LKIN_URL = (process.env.LKIN_URL ?? 'http://127.0.0.1:3100').replace(/\/+$/, '');
const serviceKeyStore = createServiceKeyStore(DATA_DIR);
serviceKeyStore.reload();
const serviceClient = createServiceClient(LKIN_URL, 'lkout_to_lkin', serviceKeyStore);
const serviceIdempotency = new IdempotencyCache();
const serviceOutbox = new ServiceOutbox({
  source: 'lkout',
  dataDir: DATA_DIR,
  client: serviceClient,
});
const catalogSync = new CatalogSyncService({
  dataDir: DATA_DIR,
  client: serviceClient,
  onUpdated: (st) => {
    const db = getDb();
    let any = false;
    for (const pos of db.positions as ReconcilePositionRecord[]) {
      const req = pos.requestId ? db.requests.find((r) => r.id === pos.requestId) : undefined;
      if (reconcilePositionWithCatalog(pos, req, st.snapshot).changed) any = true;
    }
    if (any) scheduleSave();
  },
});
const serviceInbox = new ServiceInbox({ dataDir: DATA_DIR });
const peerMonitor = new PeerHealthMonitor(LKIN_URL, (st) => {
  console.log(`[Связь] LKIN (${st.peerUrl}): ${st.peerOnline ? 'доступен' : 'недоступен'}`);
});
serviceOutbox.start();
const storageProxyDeps: StorageProxyDeps = { lkinUrl: LKIN_URL, serviceClient, serviceKeyStore, getDb, getSessionUser: sessionUser, isVezaStaff, readBody, sendJson };
peerMonitor.start();
let servicePingCount = 0;

async function handleServiceEvents(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Ожидается POST.' });
    return;
  }
  const verified = requireService('lkin_to_lkout', serviceKeyStore, req, res);
  if (!verified) return;
  const cacheKey = verified.requestId ? `POST:/api/service/events:${verified.requestId}` : '';
  if (cacheKey) {
    const cached = serviceIdempotency.get(cacheKey);
    if (cached) {
      sendJson(res, cached.status, cached.body);
      return;
    }
  }
  let parsed: { events?: EventEnvelope[] };
  try {
    parsed = JSON.parse(await readBody(req)) as { events?: EventEnvelope[] };
  } catch {
    sendJson(res, 400, { ok: false, code: 'VALIDATION', message: 'Неверный формат JSON.' });
    return;
  }
  if (!Array.isArray(parsed.events)) {
    sendJson(res, 400, { ok: false, code: 'VALIDATION', message: 'Ожидается массив events.' });
    return;
  }
  const acceptedIds = await serviceInbox.receive(parsed.events, verified.actor);
  const body = { ok: true, acceptedIds };
  if (cacheKey) serviceIdempotency.set(cacheKey, 200, body);
  sendJson(res, 200, body);
}

function handleServicePing(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Ожидается POST.' });
    return;
  }
  const verified = requireService('lkin_to_lkout', serviceKeyStore, req, res);
  if (!verified) return;
  const cacheKey = verified.requestId ? `POST:/api/service/ping:${verified.requestId}` : '';
  if (cacheKey) {
    const cached = serviceIdempotency.get(cacheKey);
    if (cached) {
      sendJson(res, cached.status, cached.body);
      return;
    }
  }
  servicePingCount += 1;
  const body = { ok: true, count: servicePingCount, actor: verified.actor };
  if (cacheKey) serviceIdempotency.set(cacheKey, 200, body);
  sendJson(res, 200, body);
}

const staffCtx = {
  serviceKeyStore,
  serviceOutbox,
  repLinkStore,
  settingsStore,
  scheduleSave,
  sendMail,
  closeAllUserSessions,
};

function handleInternalRequest(req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname === '/api/service/health' && req.method === 'GET') {
    sendJson(res, 200, { ok: true, version: '0.1.0' });
    return;
  }
  if (url.pathname === '/api/service/events') {
    void handleServiceEvents(req, res);
    return;
  }
  if (url.pathname === '/api/service/ping') {
    handleServicePing(req, res);
    return;
  }
  if (url.pathname.startsWith('/api/staff/')) {
    void handleStaffRoutes(req, res, url, staffCtx);
    return;
  }
  sendJson(res, 404, { ok: false, code: 'NOT_FOUND', message: 'Нет такого адреса.' });
}

const internalServer = INTERNAL_PORT > 0 ? createServer(handleInternalRequest) : null;

const server = createServer((req, res) => {
  let url: URL;
  try {
    url = new URL(req.url ?? '/', 'http://localhost');
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Неверный адрес.');
    return;
  }
  // Когда поднят отдельный внутренний порт LKOUT_INTERNAL_PORT, /api/service/* и /api/staff/* на внешнем порту закрыты (404).
  if (!internalServer) {
    if (url.pathname === '/api/service/health' && req.method === 'GET') {
      sendJson(res, 200, { ok: true, version: '0.1.0' });
      return;
    }
    if (url.pathname === '/api/service/events') {
      void handleServiceEvents(req, res);
      return;
    }
    if (url.pathname === '/api/service/ping') {
      handleServicePing(req, res);
      return;
    }
  }
  if (url.pathname === '/api/mail/unsubscribe' && req.method === 'GET') {
    const token = url.searchParams.get('token') ?? '';
    const parsed = verifyUnsubscribeToken(token, mailSigningSecret);
    if (!parsed) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html lang="ru"><body><p>Ссылка отписки недействительна или относится к обязательным письмам.</p></body></html>');
      return;
    }
    mailOutbox.setPreference(parsed.userId, parsed.kind, false);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html lang="ru"><body><p>Готово: вы отписались от этого вида писем. Изменить настройку можно в профиле кабинета ВЕЗА.</p></body></html>');
    return;
  }
  if (url.pathname === '/api/mail/preferences') {
    const session = sessionUser(req);
    if (!session) {
      sendJson(res, 401, { ok: false, code: 'UNAUTHORIZED', message: 'Требуется вход в кабинет.' });
      return;
    }
    if (req.method === 'GET') {
      sendJson(res, 200, { ok: true, preferences: mailOutbox.getPreferences(session.userId) });
      return;
    }
    if (req.method === 'POST') {
      void readBody(req)
        .then((raw) => {
          const parsed = JSON.parse(raw || '{}') as Partial<MailPreferences>;
          const updated = mailOutbox.setPreferences(session.userId, parsed);
          sendJson(res, 200, { ok: true, preferences: updated });
        })
        .catch(() => sendJson(res, 400, { ok: false, code: 'VALIDATION', message: 'Неверный формат настроек.' }));
      return;
    }
    sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Нужен GET или POST.' });
    return;
  }
  const fileMatch = url.pathname.match(/^\/api\/files\/([^/]+)\/([^/]+)$/);
  if (fileMatch) { void handleProjectFileStream(req, res, safeDecode(fileMatch[1]) ?? '', fileMatch[2], url, storageProxyDeps); return; }
  const match = url.pathname.match(/^\/api\/rpc\/([A-Za-z]+)$/);
  if (match) {
    if (isProjectFilesRpc(match[1])) {
      if (crossSiteOrigin(req)) {
        sendJson(res, 403, { code: 'FORBIDDEN', message: 'Запрос с другого сайта отклонён.' });
        return;
      }
      void handleProjectFilesRpc(req, res, match[1], storageProxyDeps);
      return;
    }
    handleRpc(req, res, match[1]).catch((err) => {
      console.error('Необработанная ошибка запроса:', err);
      if (!res.headersSent) sendJson(res, 500, { code: 'NETWORK', message: 'Внутренняя ошибка сервера.' });
      else res.end();
    });
    return;
  }
  if (url.pathname === '/api/test-profiles' && req.method === 'GET') {
    sendJson(res, 200, TEST_PROFILES_ON ? { enabled: true, profiles: publicTestProfiles() } : { enabled: false, profiles: [] });
    return;
  }
  if (url.pathname === '/api/auth/reset-request' && req.method === 'POST') {
    void handleResetRequest(req, res);
    return;
  }
  if (url.pathname === '/api/auth/reset-confirm' && req.method === 'POST') {
    void handleResetConfirm(req, res);
    return;
  }
  if (url.pathname.startsWith('/api/rep-links/')) {
    void handlePublicRepLinks(req, res, url.pathname);
    return;
  }
  if (!internalServer) {
    if (url.pathname === '/api/staff/rep-links' || url.pathname.startsWith('/api/staff/rep-links/')) {
      void handleStaffViaSinglePort(req, res, url);
      return;
    }
    if (url.pathname === '/api/staff/access' || url.pathname.startsWith('/api/staff/access/')) {
      void handleStaffViaSinglePort(req, res, url);
      return;
    }
  }
  if (url.pathname === '/api/staff/invite') {
    void handleStaffInvite(req, res);
    return;
  }
  if (url.pathname.startsWith('/api/')) {
    sendJson(res, 404, { code: 'NOT_FOUND', message: 'Нет такого адреса.' });
    return;
  }
  serveStatic(req, res, url.pathname);
});

async function start(): Promise<void> {
  await loadState();
  if (internalServer) {
    internalServer.listen(INTERNAL_PORT, INTERNAL_HOST, () => {
      console.log(`Внутренний вход LKOUT: http://${INTERNAL_HOST}:${INTERNAL_PORT}`);
    });
  }
  server.listen(PORT, HOST, () => {
    console.log(`Кабинет ВЕЗА: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
    console.log(`Хранилище: ${storage.kind} (${DATA_DIR})`);
  });
}

let shuttingDown = false;
async function shutdown(): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  if (saveTimer) clearTimeout(saveTimer);
  if (recoveryTimer) clearTimeout(recoveryTimer);
  serviceOutbox.stop();
  serviceInbox.stop();
  peerMonitor.stop();
  mailOutbox.stop();
  mailDigest.stop();
  mailTransport.close();
  if (internalServer) internalServer.close();
  try {
    if (storage) {
      await storage.save(captureSnapshot());
      await storage.close();
    }
  } catch (err) {
    console.error('Ошибка при завершении работы хранилища:', err);
  } finally {
    process.exit(0);
  }
}
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

start().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
