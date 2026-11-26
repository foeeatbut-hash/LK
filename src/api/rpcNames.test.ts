import { test } from 'node:test';
import assert from 'node:assert/strict';

import * as Local from './local';
import * as Remote from './index';
import { RPC_NAMES } from './rpcNames';

test('каждая разрешённая операция есть на сервере и в клиенте', () => {
  for (const name of RPC_NAMES) {
    assert.equal(typeof (Local as Record<string, unknown>)[name], 'function', `сервер: ${name}`);
    assert.equal(typeof (Remote as Record<string, unknown>)[name], 'function', `клиент: ${name}`);
  }
});

test('демо-переключение пользователя не разрешено серверу', () => {
  assert.ok(!(RPC_NAMES as readonly string[]).includes('switchCurrentUser'));
  assert.ok(!(RPC_NAMES as readonly string[]).includes('registerOtherDeviceSession'));
});
