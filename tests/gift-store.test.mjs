import test from 'node:test';
import assert from 'node:assert/strict';
import { createGiftStore, giftFromRow, validateGiftDraft } from '../gift-store.js';

const config = { url: 'https://example.supabase.co', publishableKey: 'sb_publishable_public-test-key' };
const id = 'gift-11111111-1111-4111-8111-111111111111';
const draft = { id, food: '검증 음식', sender: '익명의 산타', wrap: 'green' };
const row = { ...draft, created_at: '2026-12-09T22:10:00.123456+00:00' };
const response = (data, status = 200) => new Response(JSON.stringify(data), { status });
const settle = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test('missing settings and privileged keys are rejected before contacting the server', async () => {
  let calls = 0;
  const fetchImpl = () => { calls++; };
  const jwt = role => `header.${btoa(JSON.stringify({ role }))}.signature`;
  for (const settings of [null, { ...config, publishableKey: 'sb_secret_private' }, { ...config, publishableKey: jwt('service_role') }, { ...config, url: 'https://example.supabase.co@other.test' }]) {
    await assert.rejects(createGiftStore({ config: settings, fetchImpl }).connect(), { code: 'not-configured' });
  }
  await createGiftStore({ config: { ...config, publishableKey: jwt('anon') } }).connect();
  assert.equal(calls, 0);
});

test('saving waits for server confirmation and submits only bounded public fields', async () => {
  const gate = deferred();
  let request;
  let saved = false;
  const store = createGiftStore({ config, fetchImpl: async (url, options) => { request = { url, ...options }; return gate.promise; } });
  const pending = store.saveGift({ ...draft, created_at: '1999-01-01', author: 'forged' }).then(gift => { saved = true; return gift; });
  await settle();
  assert.equal(saved, false);
  assert.equal(request.url, config.url + '/rest/v1/rpc/submit_gift');
  assert.equal(request.headers.apikey, config.publishableKey);
  assert.equal(request.headers.Authorization, undefined);
  assert.deepEqual(JSON.parse(request.body), { p_id: id, p_food: draft.food, p_sender: draft.sender, p_wrap: draft.wrap });
  gate.resolve(response([row]));
  const gift = await pending;
  assert.equal(gift.createdAt, Date.parse(row.created_at));
  assert.equal(gift.date, '2026.12.10');
});

test('a rejected or mismatched save is never shown as successful', async () => {
  for (const result of [response({ code: '42501' }, 403), response([{ ...row, food: '다른 음식' }]), response([]), new Response('<html>error</html>')]) {
    await assert.rejects(createGiftStore({ config, fetchImpl: async () => result }).saveGift(draft));
  }
});

test('timed-out committed submissions can be retried with exactly the same ID', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ids = [];
  let signal;
  const store = createGiftStore({ config, timeoutMs: 30, fetchImpl: async (_, options) => {
    ids.push(JSON.parse(options.body).p_id);
    signal = options.signal;
    return ids.length === 1 ? new Promise(() => {}) : response([row]);
  } });
  const failed = assert.rejects(store.saveGift(draft), { code: 'deadline-exceeded' });
  t.mock.timers.tick(30);
  await failed;
  assert.equal(signal.aborted, true);
  assert.equal((await store.saveGift(draft)).id, id);
  assert.deepEqual(ids, [id, id]);
});

test('the first empty server list is delivered, without invented gifts or repeated redraws', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const events = [];
  const store = createGiftStore({ config, fetchImpl: async () => response([]) });
  const stop = store.subscribe((...args) => events.push(args), assert.fail);
  t.after(stop);
  await settle();
  assert.deepEqual(events, [[[], { fromCache: false }]]);
  t.mock.timers.tick(15000);
  await settle();
  assert.equal(events.length, 1);
});

test('large feeds paginate using the original server timestamp and stable ID', async t => {
  const firstPage = Array.from({ length: 500 }, (_, i) => ({ ...row, id: `gift-${(1000 - i).toString(16).padStart(8, '0')}-1111-4111-8111-111111111111` }));
  const urls = [];
  const ready = deferred();
  const store = createGiftStore({ config, fetchImpl: async url => {
    urls.push(new URL(url));
    return response(urls.length === 1 ? firstPage : [row]);
  } });
  const stop = store.subscribe(gifts => ready.resolve(gifts), assert.fail);
  t.after(stop);
  assert.equal((await ready.promise).length, 501);
  assert.equal(urls[0].searchParams.get('order'), 'created_at.desc,id.desc');
  assert.match(urls[1].searchParams.get('or'), /2026-12-09T22:10:00\.123456\+00:00/);
  assert.ok(urls[1].searchParams.get('or').includes(firstPage.at(-1).id));
});

test('reconnection and disposal cancel old requests and ignore their results', async t => {
  const gate = deferred();
  const results = [];
  const signals = [];
  const store = createGiftStore({ config, fetchImpl: async (_, options) => {
    signals.push(options.signal);
    return signals.length === 1 ? gate.promise : response([row]);
  } });
  store.subscribe(() => results.push('stale'), assert.fail);
  const stop = store.subscribe(() => results.push('current'), assert.fail);
  t.after(stop);
  gate.resolve(response([]));
  await settle();
  assert.equal(signals[0].aborted, true);
  assert.deepEqual(results, ['current']);
  stop();
  assert.equal(signals[1].aborted, false);
});

test('an offline feed recovers on focus even when the records did not change', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const target = new EventTarget();
  let calls = 0;
  let events = 0;
  let errors = 0;
  const stop = createGiftStore({ config, eventTarget: target, fetchImpl: async () => {
    if (++calls === 2) throw new Error('offline');
    return response([row]);
  } }).subscribe(() => events++, () => errors++);
  t.after(stop);
  await settle();
  t.mock.timers.tick(15000);
  await settle();
  assert.equal(errors, 1);
  target.dispatchEvent(new Event('focus'));
  await settle();
  assert.equal(events, 2);
  stop();
  target.dispatchEvent(new Event('focus'));
  await settle();
  assert.equal(calls, 3);
});

test('hidden tabs pause polling and refresh when they become visible', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const documentTarget = new EventTarget();
  let calls = 0;
  const stop = createGiftStore({ config, documentTarget, fetchImpl: async () => { calls++; return response([]); } }).subscribe(() => {}, assert.fail);
  t.after(stop);
  await settle();
  documentTarget.hidden = true;
  t.mock.timers.tick(15000);
  await settle();
  assert.equal(calls, 1);
  documentTarget.hidden = false;
  documentTarget.dispatchEvent(new Event('visibilitychange'));
  await settle();
  assert.equal(calls, 2);
});

test('invalid input is rejected locally and malformed server rows cannot look saved', async () => {
  let calls = 0;
  const store = createGiftStore({ config, fetchImpl: async () => { calls++; } });
  for (const bad of [{ ...draft, food: ' ' }, { ...draft, food: '가'.repeat(41) }, { ...draft, sender: '가'.repeat(21) }, { ...draft, wrap: 'invalid' }, { ...draft, id: '../other' }]) await assert.rejects(store.saveGift(bad));
  assert.equal(calls, 0);
  assert.equal(validateGiftDraft({ ...draft, food: ' 음식 ' }).food, '음식');
  assert.equal(giftFromRow(null), null);
  assert.equal(giftFromRow({ ...row, created_at: '2026-12-09,anything' }), null);
});
