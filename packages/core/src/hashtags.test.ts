import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashtagKey, parseHashtags } from './hashtags';

const refs = (s: string) => parseHashtags(s).map((m) => m.ref);

test('отдел, заявка, позиция и свободный тег', () => {
  assert.deepEqual(refs('#ОВиК #З-12 #поз-3 #срочно'), [
    { kind: 'department', code: 'ОВиК' },
    { kind: 'request', number: 12 },
    { kind: 'position', number: 3 },
    { kind: 'free', tag: 'срочно' },
  ]);
});

test('#З-12 и #з12 — одно и то же, регистр не важен', () => {
  const a = refs('#З-12')[0];
  const b = refs('#з12')[0];
  assert.equal(hashtagKey(a), hashtagKey(b));
  assert.deepEqual(refs('#овик'), [{ kind: 'department', code: 'ОВиК' }]);
  assert.deepEqual(refs('#ПОЗ3'), [{ kind: 'position', number: 3 }]);
});

test('границы совпадения в тексте', () => {
  const text = 'Смотрите (#поз-3), а также #З-12.';
  const found = parseHashtags(text);
  assert.equal(found.length, 2);
  assert.equal(text.slice(found[0].start, found[0].end), '#поз-3');
  assert.equal(text.slice(found[1].start, found[1].end), '#З-12');
});

test('адреса с # не разбираются', () => {
  assert.deepEqual(refs('https://veza.ru/cabinet#З-12 и http://a.ru/#/x'), []);
  assert.deepEqual(refs('см. www.veza.ru/page#срочно'), []);
  assert.deepEqual(refs('слово#тег'), []);
});

test('одни цифры и пустой # — не хэштег', () => {
  assert.deepEqual(refs('№ #12 и # и ##'), []);
});

test('завершающий дефис не входит в тег', () => {
  const [m] = parseHashtags('#З-12- ок');
  assert.deepEqual(m.ref, { kind: 'request', number: 12 });
  assert.equal(m.end, 5);
});
