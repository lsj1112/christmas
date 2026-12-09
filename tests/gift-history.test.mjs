import test from 'node:test';
import assert from 'node:assert/strict';
import { createOpenedHistory, mergeGiftRecords, upsertSavedGift } from '../gift-history.js';

function memoryStorage(initial) {
  let value = initial ?? null;
  return { getItem: () => value, setItem: (_, next) => { value = next; } };
}

test('opened gifts survive a fresh history instance without opening other gifts', () => {
  const storage = memoryStorage();
  createOpenedHistory({ storage: () => storage }).remember([{ id: 'opened' }]);
  const restored = createOpenedHistory({ storage: () => storage });
  assert.equal(restored.has('opened'), true);
  assert.equal(restored.has('new'), false);
});

test('private browsing and malformed browser storage do not prevent opening gifts', () => {
  const privateHistory = createOpenedHistory({ storage: () => { throw new Error('blocked'); } });
  privateHistory.remember([{ id: 'opened' }]);
  assert.equal(privateHistory.has('opened'), true);
  assert.equal(createOpenedHistory({ storage: () => memoryStorage('{') }).has('opened'), false);
  assert.equal(createOpenedHistory({ storage: () => memoryStorage('{"opened":true}') }).has('opened'), false);
});

test('real-time refresh preserves both opened state and an in-flight card reference', () => {
  const history = createOpenedHistory({ storage: () => memoryStorage() });
  const existing = { id: 'same', food: '음식', opened: false };
  const merged = mergeGiftRecords([{ id: 'same', food: '음식', createdAt: 1 }], [existing], history);
  assert.equal(merged[0], existing);
  existing.opened = true;
  assert.equal(merged[0].opened, true);
  assert.equal(mergeGiftRecords([{ id: 'same', food: '음식', createdAt: 1 }], merged, history)[0].opened, true);
});

test('a server snapshot restores saved opened flags and does not invent sample gifts', () => {
  const history = createOpenedHistory({ storage: () => memoryStorage('["read"]') });
  assert.deepEqual(mergeGiftRecords([], [], history), []);
  const gifts = mergeGiftRecords([{ id: 'read' }, { id: 'new' }], [], history);
  assert.deepEqual(gifts.map(gift => gift.opened), [true, false]);
});

test('a save acknowledgment and a real-time update cannot duplicate the same gift', () => {
  const history = createOpenedHistory({ storage: () => memoryStorage() });
  const existing = { id: 'same', food: '음식', createdAt: 2, opened: true };
  const records = [existing];
  upsertSavedGift(records, { id: 'same', food: '음식', createdAt: 2 }, history);
  upsertSavedGift(records, { id: 'new', food: '다른 음식', createdAt: 3 }, history);
  assert.equal(records.length, 2);
  assert.equal(records[1], existing);
  assert.equal(records[1].opened, true);
  assert.equal(records[0].id, 'new');
});
