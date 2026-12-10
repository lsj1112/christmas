import assert from 'node:assert/strict';
import { createGiftStore } from '../gift-store.js';

const { url, publishableKey } = await createGiftStore().connect();
const origin = 'https://lsj1112.github.io';
const headers = { apikey: publishableKey, Origin: origin, Accept: 'application/json' };
const base = url + '/rest/v1/';
const canRead = await fetch(base + 'gifts?select=id&limit=1', { headers, signal: AbortSignal.timeout(15000) });
assert.equal(canRead.status, 200, 'Public gift list must be readable');
assert.ok(['*', origin].includes(canRead.headers.get('access-control-allow-origin')), 'GitHub Pages must be allowed to read gifts');
assert.ok(Array.isArray(await canRead.json()), 'List response must be an array');

const preflight = await fetch(base + 'rpc/submit_gift', {
  method: 'OPTIONS',
  headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'apikey,content-type' },
  signal: AbortSignal.timeout(15000),
});
assert.ok(preflight.ok, 'Gift submission preflight must succeed');
assert.ok(['*', origin].includes(preflight.headers.get('access-control-allow-origin')), 'GitHub Pages must be allowed to submit gifts');
const allowedHeaders = preflight.headers.get('access-control-allow-headers')?.toLowerCase() || '';
assert.ok(allowedHeaders.includes('apikey') && allowedHeaders.includes('content-type'), 'Preflight must allow the public key and JSON headers');

// Deliberately invalid fields exercise the write route without creating a gift.
const invalid = await fetch(base + 'rpc/submit_gift', {
  method: 'POST',
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify({ p_id: 'invalid', p_food: '', p_sender: '', p_wrap: 'invalid' }),
  signal: AbortSignal.timeout(15000),
});
assert.equal(invalid.status, 400, 'Invalid gifts must be rejected');
assert.equal((await invalid.json()).code, '22023', 'The bounded submission function must validate fields');
console.log('Supabase public read, browser CORS and submission validation verified. No test records created.');
