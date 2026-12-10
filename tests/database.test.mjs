import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('public database access preserves validation, server time and append-only gifts', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec('create role anon; create role authenticated;');
  for (const file of (await readdir(new URL('../supabase/migrations/', import.meta.url))).filter(name => name.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8'));
  }
  await db.exec('set role anon;');
  const id = 'gift-11111111-1111-4111-8111-111111111111';
  const input = [id, '검증 음식', '익명의 산타', 'red'];
  const submit = args => db.query('select * from public.submit_gift($1,$2,$3,$4)', args);

  await t.test('a fresh database has no sample records', async () => {
    assert.deepEqual((await db.query('select * from public.gifts')).rows, []);
  });
  await t.test('anonymous visitors can submit and read a gift with a server-created time', async () => {
    const before = Date.now();
    const result = (await submit(input)).rows[0];
    assert.equal(result.food, input[1]);
    assert.ok(result.created_at.getTime() >= before - 1000);
    assert.equal((await db.query('select * from public.gifts')).rows.length, 1);
  });
  await t.test('retries preserve the original record and refuse conflicting content', async () => {
    const first = (await submit(input)).rows[0];
    assert.deepEqual((await submit(input)).rows[0], first);
    await assert.rejects(submit([id, '다른 음식', input[2], input[3]]), { code: '23505' });
    assert.equal((await db.query('select * from public.gifts')).rows.length, 1);
  });
  await t.test('invalid API fields are rejected by the server', async () => {
    for (const bad of [
      ['bad', ...input.slice(1)], [id, '', input[2], 'red'], [id, '\t\n', input[2], 'red'],
      [id, '가'.repeat(41), input[2], 'red'], [id, input[1], '가'.repeat(21), 'red'],
      [id, input[1], input[2], 'blue'], [id, input[1], null, 'red'],
    ]) await assert.rejects(submit(bad), { code: '22023' });
  });
  await t.test('direct timestamp injection, edits and deletion are denied', async () => {
    await assert.rejects(db.query('insert into public.gifts (id,food,sender,wrap,created_at) values ($1,$2,$3,$4,$5)', [...input, '1999-01-01']), { code: '42501' });
    await assert.rejects(db.query('update public.gifts set food = $1 where id = $2', ['edited', id]), { code: '42501' });
    await assert.rejects(db.query('delete from public.gifts where id = $1', [id]), { code: '42501' });
  });
  await t.test('direct writes remain constrained and signed-in visitors have the same public access', async () => {
    await assert.rejects(db.query('insert into public.gifts (id,food,sender,wrap) values ($1,$2,$3,$4)', ['gift-22222222-2222-4222-8222-222222222222', '', input[2], 'red']));
    await db.exec('reset role; set role authenticated;');
    assert.equal((await submit(input)).rows[0].id, id);
    await assert.rejects(db.query('delete from public.gifts where id = $1', [id]), { code: '42501' });
    await db.exec('reset role;');
    const functionFlags = (await db.query("select prosecdef, proconfig from pg_proc where oid = 'public.submit_gift(text,text,text,text)'::regprocedure")).rows[0];
    assert.equal(functionFlags.prosecdef, false);
    assert.ok(functionFlags.proconfig.includes('search_path=""'));
    assert.equal((await db.query("select relrowsecurity from pg_class where oid = 'public.gifts'::regclass")).rows[0].relrowsecurity, true);
  });
});
