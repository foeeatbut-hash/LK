/**
 * POST /api/explorer/rpc — Проводник на серверном хранилище.
 *
 * Настоящая SQLite-база и настоящий express; пользователь подставляется заголовком
 * x-test-user (в программе его даёт сессия). Проверено: корни, список, создание папки,
 * переименование, запись и чтение файла со сверкой, корзина и восстановление, перенос,
 * отказы без прав (чужое личное, скрытый проект, общий диск без права, путь на диск C:\).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import express from 'express';
import { bootstrapLocalDatabase } from '../server/databaseBootstrap.js';
import { setPrisma, setBroadcaster } from '../server/context.js';
import { setDialect } from '../server/ddl.js';
import { withVersionBump } from '../server/versionBump.js';
import { registerExplorerRpcRoutes } from '../server/routes/explorerRpc.js';
import { ensureDiskProject } from '../server/systemFolders.js';

const require = createRequire(import.meta.url);
const { PrismaClient } = require('../prisma-clients/client-sqlite');
const { PrismaBetterSqlite3 } = require('@prisma/adapter-better-sqlite3');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lkin-explorer-rpc-'));
const dbPath = path.join(root, 'fixture.sqlite');
const raw = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: `file:${dbPath}` }) });
let checks = 0;
const check = (label: string, condition: unknown, detail?: unknown) => {
  assert.ok(condition, `${label}${detail === undefined ? '' : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
  checks++; console.log(`✓ ${label}`);
};
const ME = 'u-me', OTHER = 'u-other';
const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64');

async function main() {
  let server: any;
  try {
    setDialect('sqlite');
    const schema = fs.readFileSync(path.join(process.cwd(), 'prisma/schema.prisma'), 'utf8');
    await bootstrapLocalDatabase(dbPath, raw, schema, () => {});
    setPrisma(withVersionBump(raw));
    const broadcasts: any[] = [];
    setBroadcaster((event, payload) => { broadcasts.push({ event, payload }); });
    for (const id of [ME, OTHER]) await raw.user.create({ data: { id, symbol: `s-${id}`, password: 'x', name: id, role: 'USER' } });
    await ensureDiskProject();
    await raw.project.create({ data: { id: 'P1', name: 'Проект Один' } });
    await raw.project.create({ data: { id: 'P2', name: 'Закрытый' } });

    let canDisk = true;
    const app = express();
    app.use(express.json({ limit: '10mb' }));
    app.use((req, _res, next) => { const id = req.header('x-test-user'); if (id) (req as any).authUser = { id, name: id, role: 'USER', isActive: true }; next(); });
    registerExplorerRpcRoutes(app, { can: () => canDisk, chunkBytes: async () => 64 * 1024 });
    server = await new Promise<any>((r) => { const l = app.listen(0, '127.0.0.1', () => r(l)); });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const rpc = async (body: unknown, as: string | null = ME) => {
      const r = await fetch(`${origin}/api/explorer/rpc`, { method: 'POST', headers: { 'content-type': 'application/json', ...(as ? { 'x-test-user': as } : {}) }, body: JSON.stringify(body) });
      return { status: r.status, body: await r.json() as any };
    };
    const ok = async (body: unknown, as: string | null = ME) => { const r = await rpc(body, as); assert.ok(r.body.ok, JSON.stringify(r.body)); return r.body.data; };
    const refused = async (body: unknown, as: string | null = ME) => { const r = await rpc(body, as); return r.body.ok ? null : r.body.error; };
    const P = 'srv-projects', S = 'srv-shared', L = 'srv-personal';

    console.log('\n── корни и список');
    check('без сессии — 401', (await rpc({ action: 'roots' }, null)).status === 401);
    const roots = await ok({ action: 'roots' });
    check('три серверных корня', roots.map((r: any) => r.name).join() === 'Проекты,Общие,Личные', roots);
    check('дисков и облаков нет', (await ok({ action: 'volumes' })).length === 0 && !(await ok({ action: 'cloudRoots' })).supported);
    const top = await ok({ action: 'list', ref: { rootId: P, relativePath: '' } });
    check('список проектов', top.entries.map((e: any) => e.name).join() === 'Закрытый,Проект Один', top);

    console.log('\n── папки');
    const made = await ok({ action: 'mkdir', parent: { rootId: P, relativePath: 'Проект Один' }, name: '01 Исходные данные' });
    check('папка создана в проекте', made.relativePath === 'Проект Один/01 Исходные данные' && made.kind === 'directory', made);
    check('повтор имени (без регистра) — EEXIST', (await refused({ action: 'mkdir', parent: { rootId: P, relativePath: 'Проект Один' }, name: '01 исходные данные' }))?.code === 'EEXIST');
    check('имя со слэшем — отказ', (await refused({ action: 'mkdir', parent: { rootId: S, relativePath: '' }, name: 'a/b' }))?.code === 'EINVAL');
    check('папку в «Проектах» не создать', (await refused({ action: 'mkdir', parent: { rootId: P, relativePath: '' }, name: 'X' }))?.code === 'EINVAL');
    const ren = await ok({ action: 'rename', ref: { rootId: P, relativePath: 'Проект Один/01 Исходные данные' }, name: '01 Данные' });
    check('переименование', ren.ref.relativePath === 'Проект Один/01 Данные', ren);
    check('проект не переименовать', !!(await refused({ action: 'rename', ref: { rootId: P, relativePath: 'Проект Один' }, name: 'Z' })));

    console.log('\n── файлы');
    const dir = { rootId: P, relativePath: 'Проект Один/01 Данные' };
    const text = 'Привет, LKIN';
    const pub = await ok({ action: 'publish', parent: dir, name: 'a.txt', base64: b64(text), draftId: 'x' });
    check('файл записан', pub.file.size === Buffer.byteLength(text), pub);
    check('повтор publish — EEXIST', (await refused({ action: 'publish', parent: dir, name: 'a.txt', base64: b64('z'), draftId: 'y' }))?.code === 'EEXIST');
    const got = await ok({ action: 'read', ref: pub.ref });
    check('чтение возвращает те же байты', Buffer.from(got.base64, 'base64').toString('utf8') === text && got.sha256.length === 64);
    check('файл в корне проекта нельзя', !!(await refused({ action: 'publish', parent: { rootId: P, relativePath: 'Проект Один' }, name: 'r.txt', base64: b64('1'), draftId: 'z' })));
    const w = await ok({ action: 'write', ref: pub.ref, base64: b64('новое'), baseSha256: got.sha256 });
    check('запись со сверкой', Buffer.from(w.base64, 'base64').toString() === 'новое');
    check('устаревшая сверка — CONFLICT', (await refused({ action: 'write', ref: pub.ref, base64: b64('чужое'), baseSha256: got.sha256 }))?.code === 'CONFLICT');
    const listed = await ok({ action: 'list', ref: dir });
    check('список папки содержит файл', listed.entries.length === 1 && listed.entries[0].kind === 'file', listed);
    check('другим окнам ушло событие', broadcasts.some((b) => b.event === 'explorer:changed' && b.payload.rootId === P));

    console.log('\n── перенос, корзина');
    await ok({ action: 'mkdir', parent: { rootId: S, relativePath: '' }, name: 'Склад' });
    const moved = await ok({ action: 'move', ref: pub.ref, parent: { rootId: S, relativePath: 'Склад' }, name: 'a.txt' });
    check('перенос файла на общий диск', moved.ref.relativePath === 'Склад/a.txt');
    await ok({ action: 'trash', ref: moved.ref });
    check('в корзине файл виден', (await ok({ action: 'recycleBin' })).items.some((i: any) => i.name === 'a.txt'));
    check('из списка пропал', (await ok({ action: 'list', ref: { rootId: S, relativePath: 'Склад' } })).entries.length === 0);
    const item = (await ok({ action: 'recycleBin' })).items.find((i: any) => i.name === 'a.txt');
    await ok({ action: 'recycleBinRestore', ids: [item.id] });
    check('восстановлен', (await ok({ action: 'list', ref: { rootId: S, relativePath: 'Склад' } })).entries.length === 1);
    const found = await ok({ action: 'search', ref: { rootId: S, relativePath: '' }, requestId: 'r', query: 'a.t' });
    check('поиск находит по имени', found.hits.length === 1 && found.done);

    console.log('\n── отказы без прав');
    await ok({ action: 'mkdir', parent: { rootId: L, relativePath: '' }, name: 'Секрет' });
    check('чужое личное — не найдено', (await refused({ action: 'list', ref: { rootId: L, relativePath: 'Секрет' } }, OTHER))?.code === 'ENOENT');
    check('у другого свой пустой личный корень', (await ok({ action: 'list', ref: { rootId: L, relativePath: '' } }, OTHER)).entries.length === 0);
    canDisk = false;
    check('общий диск без права — EACCES', (await refused({ action: 'mkdir', parent: { rootId: S, relativePath: '' }, name: 'Нельзя' }))?.code === 'EACCES');
    check('личное без права диска доступно', !!(await ok({ action: 'mkdir', parent: { rootId: L, relativePath: '' }, name: 'Своё' })));
    canDisk = true;
    check('путь на диск C:\\ — понятная ошибка', (await refused({ action: 'resolveAddress', text: 'C:\\Users' }))?.code === 'EOUTSIDE');
    check('корень вне сервера — EOUTSIDE', (await refused({ action: 'list', ref: { rootId: 'C', relativePath: '' } }))?.code === 'EOUTSIDE');
    check('действие компьютера — UNSUPPORTED', (await refused({ action: 'shellMenu', refs: [] }))?.code === 'UNSUPPORTED');
    console.log(`\nПроверок: ${checks}`);
  } finally {
    server?.close(); await raw.$disconnect().catch(() => {});
    fs.rmSync(root, { recursive: true, force: true });
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
