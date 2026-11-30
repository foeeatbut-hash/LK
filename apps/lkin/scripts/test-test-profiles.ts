/**
 * Встроенные тестовые профили: флаг, создание, повторный запуск, вход, отказ на боевом сервере.
 * Поднимает свои серверы на пустых базах (порты 3700+), общий сервер :3000 не нужен.
 */
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TEST_PASSWORD, TEST_PROFILES, testProfilesEnabled } from '../server/testProfiles';

let checks = 0;
const check = (name: string, value: unknown) => { assert.ok(value, name); checks++; console.log('✓', name); };

check('по умолчанию тестовые профили включены', testProfilesEnabled({}) === true);
check('NODE_ENV=production без согласия — выключены', testProfilesEnabled({ NODE_ENV: 'production' }) === false);
check('NODE_ENV=production и пустое значение — выключены', testProfilesEnabled({ NODE_ENV: 'production', LKIN_TEST_PROFILES: '' }) === false);
check('NODE_ENV=production и LKIN_TEST_PROFILES=1 — включены', testProfilesEnabled({ NODE_ENV: 'production', LKIN_TEST_PROFILES: '1' }) === true);
check('LKIN_TEST_PROFILES=0 выключает и вне боевого режима', testProfilesEnabled({ LKIN_TEST_PROFILES: '0' }) === false);
check('профили покрывают владельца, администратора, менеджера, инженера и наблюдателя',
  ['OWNER', 'ADMIN', 'MANAGER', 'ENGINEER_VENT', 'TEST_OBSERVER'].every(r => TEST_PROFILES.some(p => p.role === r)));

const ROOT = path.resolve(import.meta.dirname, '..');
const procs: ChildProcess[] = [];
const dirs: string[] = [];

async function start(port: number, dataDir: string, env: Record<string, string>): Promise<ChildProcess> {
  const clean: NodeJS.ProcessEnv = { ...process.env };
  delete clean.NODE_ENV; delete clean.LKIN_TEST_PROFILES; delete clean.LKIN_OWNER_SETUP_CODE;
  const proc = spawn(process.execPath, ['--import', 'tsx', path.join(ROOT, 'server.ts')], {
    cwd: ROOT, stdio: 'ignore',
    env: { ...clean, PORT: String(port), LKIN_DATA_DIR: dataDir, LKIN_DB: 'sqlite', ...env },
  });
  procs.push(proc);
  for (let i = 0; i < 600; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/test-profiles`);
      if (r.ok) return proc;
    } catch { /* ещё не поднялся */ }
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('Сервер не запустился');
}
const stop = (p: ChildProcess) => new Promise<void>(resolve => { p.once('exit', () => resolve()); p.kill('SIGTERM'); setTimeout(() => p.kill('SIGKILL'), 5000).unref(); });
const login = async (port: number, symbol: string, password: string) => {
  const res = await fetch(`http://127.0.0.1:${port}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ symbol, password }) });
  return { status: res.status, body: await res.json() as any };
};
const json = async (port: number, url: string) => (await fetch(`http://127.0.0.1:${port}${url}`)).json() as Promise<any>;

(async () => {
  try {
    // 1. Включено: профили есть, вход работает, код запуска владельца не нужен
    const dir1 = fs.mkdtempSync(path.join(os.tmpdir(), 'lkin-tp-on-')); dirs.push(dir1);
    let p1 = await start(3731, dir1, {});
    const list = await json(3731, '/api/test-profiles');
    check('список профилей отдаётся', list.enabled === true && list.profiles.length === TEST_PROFILES.length);
    for (const p of TEST_PROFILES) {
      const r = await login(3731, p.symbol, TEST_PASSWORD);
      check(`вход ${p.symbol}`, r.status === 200 && r.body.success === true && r.body.token);
      check(`${p.symbol}: роль ${p.role}`, r.body.user.role === p.role);
      check(`${p.symbol}: пароль не уходит клиенту`, !('password' in r.body.user));
    }
    check('неверный пароль не пускает', (await login(3731, 'test.owner', 'неверный-пароль')).status === 401);
    check('владелец создан — создание владельца по коду не требуется', (await json(3731, '/api/owner/setup')).needed === false);
    check('файла кода запуска владельца нет', !fs.existsSync(path.join(dir1, 'owner-setup-code.txt')));

    // 2. Повторный запуск на тех же данных: ничего не дублируется, вход прежний
    await stop(p1);
    p1 = await start(3731, dir1, {});
    check('после перезапуска вход работает', (await login(3731, 'test.manager', TEST_PASSWORD)).status === 200);
    const ownerLogin = await login(3731, 'test.owner', TEST_PASSWORD);
    const users = await (await fetch('http://127.0.0.1:3731/api/users', { headers: { Authorization: `Bearer ${ownerLogin.body.token}` } })).json() as any;
    const testUsers = (Array.isArray(users) ? users : users.users || []).filter((u: any) => String(u.symbol).startsWith('test.'));
    check('повторный запуск не создаёт дублей', testUsers.length === TEST_PROFILES.length);
    await stop(p1);

    // 3. Боевой режим без согласия: профилей нет, войти нельзя, нужен код владельца
    const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'lkin-tp-prod-')); dirs.push(dir2);
    const p2 = await start(3732, dir2, { NODE_ENV: 'production', LKIN_OWNER_SETUP_CODE: 'prod-code-123' });
    const off = await json(3732, '/api/test-profiles');
    check('в боевом режиме список пуст', off.enabled === false && off.profiles.length === 0);
    check('в боевом режиме войти тестовым профилем нельзя', (await login(3732, 'test.owner', TEST_PASSWORD)).status === 401);
    check('в боевом режиме нужен код владельца', (await json(3732, '/api/owner/setup')).needed === true);
    await stop(p2);

    // 4. Боевой режим с явным согласием
    const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), 'lkin-tp-optin-')); dirs.push(dir3);
    const p3 = await start(3733, dir3, { NODE_ENV: 'production', LKIN_TEST_PROFILES: '1' });
    check('с явным LKIN_TEST_PROFILES=1 профили созданы', (await login(3733, 'test.engineer', TEST_PASSWORD)).status === 200);
    await stop(p3);

    console.log(`\nПроверок пройдено: ${checks}`);
  } finally {
    for (const p of procs) if (p.exitCode === null) p.kill('SIGKILL');
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  }
})().catch(error => { console.error('✗', error); process.exit(1); });
