import test from 'node:test';
import assert from 'node:assert/strict';
import { createGiftStore, giftFromSnapshot, validateGiftDraft } from '../firebase-store.js';

const config = { apiKey: 'test-web-key', projectId: 'demo-christmas-table', appId: 'test-web-app' };
const id = 'gift-11111111-1111-4111-8111-111111111111';
const draft = { id, food: '테스트 음식', sender: '익명의 산타', wrap: 'green' };
const serverTime = Date.parse('2026-12-09T22:10:00Z');
const timestamp = { toMillis: () => serverTime };

function snapshot(documentId, data, pending = false) {
  return { id: documentId, exists: () => Boolean(data), data: () => data, metadata: { hasPendingWrites: pending } };
}

function harness({ signedIn = false } = {}) {
  const documents = new Map();
  const listeners = [];
  const apps = [];
  const auth = { currentUser: signedIn ? { uid: 'existing-visitor' } : null, authStateReady: async () => {} };
  const counts = { loads: 0, signIns: 0, writes: 0, stops: 0 };
  const sdk = {
    getApps: () => apps,
    initializeApp: (options, name) => { const app = { options, name }; apps.push(app); return app; },
    getAuth: () => auth,
    signInAnonymously: async () => { counts.signIns++; auth.currentUser = { uid: 'anonymous-visitor' }; },
    getFirestore: () => ({}),
    collection: (_, name) => ({ name }),
    orderBy: (field, direction) => ({ field, direction }),
    query: (collection, ordering) => ({ collection, ordering }),
    onSnapshot: (query, options, next, error) => {
      listeners.push({ query, options, next, error });
      return () => { counts.stops++; };
    },
    doc: (_, collection, documentId) => ({ collection, id: documentId }),
    serverTimestamp: () => 'server-timestamp',
    runTransaction: async (_, operation) => {
      const writes = [];
      await operation({
        get: async reference => snapshot(reference.id, documents.get(reference.id)),
        set: (reference, value) => writes.push([reference.id, value]),
      });
      for (const [documentId, value] of writes) {
        counts.writes++;
        documents.set(documentId, { ...value, createdAt: timestamp });
      }
    },
    getDocFromServer: async reference => snapshot(reference.id, documents.get(reference.id)),
  };
  const sdkLoader = async () => { counts.loads++; return sdk; };
  return { sdk, sdkLoader, auth, counts, listeners, documents };
}

test('missing configuration fails before contacting Firebase', async () => {
  const h = harness();
  await assert.rejects(createGiftStore({ config: null, sdkLoader: h.sdkLoader }).connect(), { code: 'not-configured' });
  assert.equal(h.counts.loads, 0);
});

test('simultaneous callers share one anonymous sign-in', async () => {
  const h = harness();
  const store = createGiftStore({ config, sdkLoader: h.sdkLoader });
  await Promise.all([store.connect(), store.connect(), store.connect()]);
  assert.equal(h.counts.loads, 1);
  assert.equal(h.counts.signIns, 1);
});

test('a restored Firebase visitor does not get a new anonymous account', async () => {
  const h = harness({ signedIn: true });
  await createGiftStore({ config, sdkLoader: h.sdkLoader }).connect();
  assert.equal(h.counts.signIns, 0);
});

test('a failed initialization can be retried', async () => {
  const h = harness();
  let calls = 0;
  const store = createGiftStore({ config, sdkLoader: async () => {
    if (++calls === 1) throw Object.assign(new Error('offline'), { code: 'unavailable' });
    return h.sdk;
  } });
  await assert.rejects(store.connect(), { code: 'unavailable' });
  await store.connect();
  assert.equal(calls, 2);
});

test('the feed is ordered, reports cache state, and hides unconfirmed writes', async () => {
  const h = harness();
  const events = [];
  const stop = await createGiftStore({ config, sdkLoader: h.sdkLoader }).subscribe((...args) => events.push(args), assert.fail);
  const listener = h.listeners[0];
  assert.deepEqual(listener.query.ordering, { field: 'createdAt', direction: 'desc' });
  assert.equal(listener.options.includeMetadataChanges, true);
  listener.next({
    docs: [snapshot(id, { ...draft, createdAt: timestamp }), snapshot('pending', { ...draft, createdAt: timestamp }, true), snapshot('invalid', { ...draft, createdAt: null })],
    metadata: { fromCache: false },
  });
  assert.equal(events[0][0].length, 1);
  assert.equal(events[0][0][0].date, '2026.12.10');
  assert.deepEqual(events[0][1], { fromCache: false });
  stop();
  listener.next({ docs: [], metadata: { fromCache: true } });
  assert.equal(events.length, 1);
});

test('reconnecting ignores callbacks from the old listener', async () => {
  const h = harness();
  const store = createGiftStore({ config, sdkLoader: h.sdkLoader });
  const received = [];
  await store.subscribe(() => received.push('old'), assert.fail);
  await store.subscribe(() => received.push('new'), assert.fail);
  h.listeners[0].next({ docs: [], metadata: { fromCache: false } });
  h.listeners[1].next({ docs: [], metadata: { fromCache: false } });
  assert.deepEqual(received, ['new']);
  assert.equal(h.counts.stops, 1);
});

test('saving uses the authenticated UID and server time', async () => {
  const h = harness();
  const saved = await createGiftStore({ config, sdkLoader: h.sdkLoader }).saveGift(draft);
  assert.equal(saved.id, id);
  assert.equal(saved.createdAt, serverTime);
  assert.equal(h.documents.get(id).authorId, 'anonymous-visitor');
  assert.equal(h.counts.writes, 1);
});

test('retrying the same gift never creates a duplicate or changes the stored record', async () => {
  const h = harness();
  const store = createGiftStore({ config, sdkLoader: h.sdkLoader });
  assert.deepEqual(await store.saveGift(draft), await store.saveGift(draft));
  assert.equal(h.counts.writes, 1);
  await assert.rejects(store.saveGift({ ...draft, food: '다른 음식' }), { code: 'id-conflict' });
  assert.equal(h.documents.get(id).food, draft.food);
});

test('a retry recovers a committed gift when its original confirmation timed out', async () => {
  const h = harness();
  const normalRead = h.sdk.getDocFromServer;
  let reads = 0;
  h.sdk.getDocFromServer = reference => ++reads === 1 ? new Promise(() => {}) : normalRead(reference);
  const store = createGiftStore({ config, sdkLoader: h.sdkLoader, timeoutMs: 30 });
  await assert.rejects(store.saveGift(draft), { code: 'deadline-exceeded' });
  assert.equal((await store.saveGift(draft)).id, id);
  assert.equal(h.counts.writes, 1);
});

test('a rejected server write is not reported as saved', async () => {
  const h = harness();
  h.sdk.runTransaction = async () => { throw Object.assign(new Error('rejected'), { code: 'permission-denied' }); };
  await assert.rejects(createGiftStore({ config, sdkLoader: h.sdkLoader }).saveGift(draft), { code: 'permission-denied' });
  assert.equal(h.documents.size, 0);
});

test('invalid fields fail before SDK initialization', async () => {
  const h = harness();
  const store = createGiftStore({ config, sdkLoader: h.sdkLoader });
  for (const bad of [{ ...draft, food: ' ' }, { ...draft, food: '가'.repeat(41) }, { ...draft, sender: '가'.repeat(21) }, { ...draft, wrap: 'invalid' }, { ...draft, id: '../other' }]) {
    await assert.rejects(store.saveGift(bad));
  }
  assert.equal(h.counts.loads, 0);
  assert.equal(validateGiftDraft({ ...draft, food: ' 음식 ' }).food, '음식');
  assert.equal(giftFromSnapshot(snapshot(id, null)), null);
});
