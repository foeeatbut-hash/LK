import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_LIMITS, canAddPositions, canSubmitRequest } from './limits';

test('3 активные заявки и 10 позиций по умолчанию', () => {
  assert.equal(canSubmitRequest(2).allowed, true);
  const no = canSubmitRequest(3);
  assert.ok(!no.allowed);
  assert.equal(no.code, 'active_requests_limit');
  assert.equal(no.limit, 3);
  assert.equal(canAddPositions(9).allowed, true);
  const p = canAddPositions(10);
  assert.ok(!p.allowed && p.code === 'positions_limit');
  assert.equal(canAddPositions(8, 3).allowed, false);
  assert.equal(canAddPositions(8, 2).allowed, true);
});

test('значения настраиваются', () => {
  const l = { ...DEFAULT_LIMITS, maxActiveRequests: 5, maxPositionsPerRequest: 20 };
  assert.equal(canSubmitRequest(4, l).allowed, true);
  assert.equal(canAddPositions(19, 1, l).allowed, true);
  assert.equal(canAddPositions(20, 1, l).allowed, false);
});
