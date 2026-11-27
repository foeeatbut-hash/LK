import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { chromium } from 'playwright-core';
import { findChrome } from './chromePath';
const PORT = 3941; const data = fs.mkdtempSync(path.join(os.tmpdir(), 'probe-'));
const server = spawn('node', ['dist/server.cjs'], { cwd: '/home/user/lk/apps/lkin', env: { ...process.env, LKIN_DATA_DIR: data, PORT: String(PORT) }, stdio: 'ignore' });
const base = `http://127.0.0.1:${PORT}`;
(async () => {
  for (let i = 0; i < 120; i++) { try { if ((await fetch(`${base}/api/health`)).ok) break; } catch {} await new Promise(r => setTimeout(r, 500)); }
  const code = fs.readFileSync(path.join(data, 'owner-setup-code.txt'), 'utf8').trim();
  const b = await chromium.launch({ executablePath: findChrome(), args: ['--no-sandbox'] });
  const page = await b.newPage({ viewport: { width: 1500, height: 900 } });
  await page.goto(base); await page.fill('#owner-setup-code', code); await page.fill('#owner-setup-login', 'owner'); await page.fill('#owner-setup-password', 'Parol-12345-x'); await page.fill('#owner-setup-repeat', 'Parol-12345-x');
  await page.getByRole('button', { name: 'Создать владельца' }).click(); await page.waitForTimeout(2500);
  await page.mouse.click(32, 877); await page.waitForTimeout(1000);
  await page.screenshot({ path: '/tmp/claude-0/-home-user/d13c9956-3c64-5bee-b770-6da035928b88/scratchpad/probe1.png' });
  console.log((await page.textContent('body'))?.slice(0, 600));
  await b.close(); server.kill();
})();
