// Сквозная проверка сервера: настоящий процесс, пустое хранилище,
// путь «администратор → приглашение → проектировщик → проект → заявка»,
// сохранение после перезапуска и защита от подмены пользователя.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { INITIAL_PROJECTS } from '../src/data/seedData';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'lk-server-'));
const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
let proc: ChildProcess | null = null;

async function startServer(): Promise<void> {
  proc = spawn(process.execPath, ['--import', 'tsx', path.join(ROOT, 'server/index.ts')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), LK_DATA_DIR: DATA, LK_ADMIN_EMAIL: 'admin@test.local' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(`${BASE}/api/none`);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error('Сервер не запустился');
}

async function stopServer(): Promise<void> {
  if (!proc) return;
  const p = proc;
  proc = null;
  await new Promise<void>((resolve) => {
    p.once('exit', () => resolve());
    p.kill('SIGTERM');
  });
}

class Client {
  cookie = '';
  async call<T = any>(name: string, ...args: unknown[]): Promise<{ status: number; body: any; result: T }> {
    const res = await fetch(`${BASE}/api/rpc/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(this.cookie ? { Cookie: this.cookie } : {}) },
      body: JSON.stringify({ args }),
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0];
    const body = await res.json();
    return { status: res.status, body, result: body.result as T };
  }
}

function adminPassword(): string {
  const note = fs.readFileSync(path.join(DATA, 'первый-вход.txt'), 'utf8');
  return note.match(/Пароль: (\S+)/)![1];
}

function lastMailCode(): string {
  const mail = fs.readFileSync(path.join(DATA, 'почта.txt'), 'utf8');
  const codes = [...mail.matchAll(/код[^:]*: (\d{6})/gi)];
  return codes[codes.length - 1][1];
}

before(startServer);
after(async () => {
  await stopServer();
  fs.rmSync(DATA, { recursive: true, force: true });
});

const admin = new Client();
const designer = new Client();
let projectId = '';

test('пустое хранилище: без входа данных нет, демо-списков нет', async () => {
  const anon = new Client();
  const boot = await anon.call('fetchCabinetBootstrap');
  assert.equal(boot.status, 403);
  const overview = await anon.call('fetchAuthOverview');
  assert.equal(overview.status, 200);
  assert.deepEqual(overview.result.users, []);
  assert.deepEqual(overview.result.sampleInvites, []);
});

test('демо-переключение пользователя закрыто', async () => {
  const r = await new Client().call('switchCurrentUser', 'u-admin');
  assert.equal(r.status, 404);
});

test('администратор входит по паролю из первого-вход.txt; пароль хранится не открытым текстом', async () => {
  const bad = await admin.call('signInWithPassword', 'admin@test.local', 'неверный');
  assert.equal(bad.status, 403);
  const ok = await admin.call('signInWithPassword', 'admin@test.local', adminPassword());
  assert.equal(ok.status, 200);
  assert.ok(admin.cookie.startsWith('lk_session='));
  const boot = await admin.call('fetchCabinetBootstrap');
  assert.equal(boot.status, 200);
  assert.equal(boot.result.projects.length, 0);
  await new Promise((r) => setTimeout(r, 400));
  const stored = fs.readFileSync(path.join(DATA, 'state.json'), 'utf8');
  assert.ok(!stored.includes(adminPassword()));
});

test('приглашение → код на почту → регистрация проектировщика', async () => {
  const inv = await admin.call('createInvite', {
    email: 'designer@bureau.test',
    recipientName: 'Анна Проектова',
    role: 'designer_owner',
    orgId: '',
    newOrgName: 'Бюро Тест',
    newOrgCity: 'Новосибирск',
  });
  assert.equal(inv.status, 200, JSON.stringify(inv.body));
  const token = inv.result.token as string;
  assert.match(token, /^veza-[0-9a-f]{24}$/);

  const sent = await designer.call('sendInviteVerificationCode', token);
  assert.equal(sent.status, 200);
  assert.equal(sent.result.demoCode, '', 'код не должен уходить в браузер');
  const code = lastMailCode();
  const verified = await designer.call('verifyInviteEmailCode', token, code);
  assert.equal(verified.status, 200, JSON.stringify(verified.body));
  const reg = await designer.call('completeInviteRegistration', {
    token,
    verificationCode: code,
    fullName: 'Анна Проектова',
    password: 'пароль-проектировщика',
    section: 'ОВиК',
    referralSource: 'Менеджер ВЕЗА',
    consentAccepted: true,
  });
  assert.equal(reg.status, 200, JSON.stringify(reg.body));
  assert.ok(designer.cookie.startsWith('lk_session='));
});

test('проектировщик создаёт проект и заявку; чужих пользователей не видит', async () => {
  const boot = await designer.call('fetchCabinetBootstrap');
  assert.equal(boot.status, 200);
  const me = boot.result.currentUser;
  assert.equal(me.role, 'designer_owner');
  assert.ok(boot.result.users.every((u: any) => u.orgId === me.orgId || u.orgId === 'org-veza'));

  const { id: _drop, ...template } = INITIAL_PROJECTS[0];
  const created = await designer.call('createProject', {
    ...template,
    name: 'ЖК Северный',
    orgId: me.orgId,
    orgName: me.orgName,
  });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const after = await designer.call('fetchCabinetBootstrap');
  const project = after.result.projects.find((p: any) => p.name === 'ЖК Северный');
  assert.ok(project, 'проект создан');
  projectId = project.id;

  const draft = await designer.call('createRequestDraft', projectId);
  assert.equal(draft.status, 200, JSON.stringify(draft.body));
});

test('подмена пользователя в аргументах не даёт прав администратора', async () => {
  const adminBoot = await admin.call('fetchCabinetBootstrap');
  const fakeAdmin = adminBoot.result.currentUser;
  const r = await designer.call('fetchCabinetBootstrap', fakeAdmin);
  assert.equal(r.status, 200);
  assert.equal(r.result.currentUser.role, 'designer_owner');
});

test('данные сохраняются после перезапуска сервера', async () => {
  await new Promise((r) => setTimeout(r, 400));
  await stopServer();
  await startServer();
  const boot = await designer.call('fetchCabinetBootstrap');
  assert.equal(boot.status, 200, 'сессия пережила перезапуск');
  assert.ok(boot.result.projects.some((p: any) => p.id === projectId));
  assert.ok(boot.result.requests.some((r: any) => r.projectId === projectId));
});

test('выход завершает сессию', async () => {
  const out = await designer.call('signOut');
  assert.equal(out.status, 200);
  const boot = await designer.call('fetchCabinetBootstrap');
  assert.equal(boot.status, 403);
});
