import test from 'node:test';
import assert from 'node:assert/strict';
import { rankFoods } from '../food-rankings.js';

test('all gifts contribute to food counts regardless of opened state', () => {
  const gifts = [{ food: '케이크', opened: true }, { food: '치킨', opened: false }, { food: '케이크', opened: false }];
  assert.deepEqual(rankFoods(gifts), [{ name: '케이크', count: 2 }, { name: '치킨', count: 1 }]);
});

test('spacing, Latin case and decomposed Korean spellings group without changing gifts', () => {
  const gifts = [{ food: ' 핫도그 ' }, { food: '핫 도그' }, { food: '핫도그'.normalize('NFD') }, { food: 'Pizza' }, { food: 'pizza' }];
  const before = structuredClone(gifts);
  const ranked = rankFoods(gifts);
  assert.equal(ranked.length, 2);
  assert.deepEqual(ranked.map(entry => entry.count), [3, 2]);
  assert.deepEqual(gifts, before);
});

test('ties and representative food names stay in the same order after shuffling', () => {
  const gifts = ['치킨', '케이크', '감자', ' 핫도그 ', '핫 도그', '케이크'].map(food => ({ food }));
  const expected = rankFoods(gifts);
  assert.deepEqual(expected.map(entry => entry.count), [2, 2, 1, 1]);
  assert.deepEqual(expected.filter(entry => entry.count === 1).map(entry => entry.name), ['감자', '치킨']);
  assert.deepEqual(rankFoods([...gifts].reverse()), expected);
});

test('empty or malformed data never invents a menu or recommendation', () => {
  assert.deepEqual(rankFoods([]), []);
  assert.deepEqual(rankFoods([null, {}, { food: '   ' }, { food: 3 }]), []);
  assert.deepEqual(rankFoods([{ food: '__proto__' }, { food: '__proto__' }]), [{ name: '__proto__', count: 2 }]);
});
