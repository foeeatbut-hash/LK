import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeActor,
  encodeActor,
  outboxNextDelayMs,
  shouldForwardEvent,
  type ActorRef,
} from './service';

test('encodeActor / decodeActor: проектировщик, сотрудник с кириллицей и система', () => {
  const actors: ActorRef[] = [
    { kind: 'designer', userId: 'u-1', orgId: 'org-1' },
    { kind: 'staff', staffId: 's-42', name: 'Иван Петров', role: 'engineer' },
    { kind: 'staff', staffId: 's-7', name: 'Анна Смирнова', role: 'coordinator' },
    { kind: 'staff', staffId: 's-8', name: 'Олег Орлов', role: 'representative' },
    { kind: 'staff', staffId: 's-9', name: 'Администратор', role: 'admin' },
    { kind: 'system' },
  ];
  for (const actor of actors) {
    const encoded = encodeActor(actor);
    assert.match(encoded, /^[A-Za-z0-9_-]+$/);
    assert.deepEqual(decodeActor(encoded), actor);
  }
});

test('decodeActor возвращает null для битых, пустых и неизвестных данных', () => {
  assert.equal(decodeActor(''), null);
  assert.equal(decodeActor('   '), null);
  assert.equal(decodeActor('!!!not-base64!!!'), null);
  assert.equal(decodeActor(Buffer.from('not json').toString('base64url')), null);
  assert.equal(decodeActor(Buffer.from('[]').toString('base64url')), null);
  assert.equal(decodeActor(Buffer.from(JSON.stringify({ kind: 'alien' })).toString('base64url')), null);
  assert.equal(
    decodeActor(Buffer.from(JSON.stringify({ kind: 'designer', userId: '', orgId: 'o1' })).toString('base64url')),
    null,
  );
  assert.equal(
    decodeActor(
      Buffer.from(JSON.stringify({ kind: 'staff', staffId: 's1', name: 'А', role: 'owner' })).toString('base64url'),
    ),
    null,
  );
});

test('shouldForwardEvent фильтрует направления LKOUT ↔ LKIN', () => {
  assert.equal(shouldForwardEvent('lkout', { type: 'request.submitted', visibility: 'all' }), true);
  assert.equal(shouldForwardEvent('lkout', { type: 'position.selected', visibility: 'all' }), true);
  assert.equal(shouldForwardEvent('lkout', { type: 'message.sent', visibility: 'all' }), true);
  assert.equal(shouldForwardEvent('lkout', { type: 'message.sent', visibility: 'veza_only' }), false);
  assert.equal(shouldForwardEvent('lkout', { type: 'file.added', visibility: 'all' }), false);

  assert.equal(shouldForwardEvent('lkin', { type: 'file.added', visibility: 'all' }), true);
  assert.equal(shouldForwardEvent('lkin', { type: 'catalog.published', visibility: 'all' }), true);
  assert.equal(shouldForwardEvent('lkin', { type: 'settings.changed', visibility: 'veza_only' }), true);
  assert.equal(shouldForwardEvent('lkin', { type: 'message.sent', visibility: 'all' }), true);
  assert.equal(shouldForwardEvent('lkin', { type: 'message.sent', visibility: 'veza_only' }), false);
  assert.equal(shouldForwardEvent('lkin', { type: 'request.submitted', visibility: 'all' }), false);
});

test('outboxNextDelayMs следует расписанию 5с, 30с, 2м, 10м, далее 30м', () => {
  assert.equal(outboxNextDelayMs(1), 5_000);
  assert.equal(outboxNextDelayMs(2), 30_000);
  assert.equal(outboxNextDelayMs(3), 120_000);
  assert.equal(outboxNextDelayMs(4), 600_000);
  assert.equal(outboxNextDelayMs(5), 1_800_000);
  assert.equal(outboxNextDelayMs(12), 1_800_000);
});
