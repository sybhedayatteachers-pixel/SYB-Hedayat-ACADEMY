// Self-test for the last-chance save request and the failed-save decision.
// Run: node scripts/cloud-flush-selftest.mjs
import assert from 'node:assert/strict';
import { buildKeepaliveSave, decideSaveFailure } from '../src/lib/cloudFlush.js';

const payload = { version: 3, sessions: [{ id: 'S1', studentMark: 'Present' }] };
const baseArgs = {
  supabaseUrl: 'https://example.supabase.co',
  anonKey: 'anon-key',
  accessToken: 'access-token',
  updatedAt: '2026-01-01T10:00:00.123456+00:00',
  payload,
  now: '2026-01-01T10:05:00.000Z',
};

assert.equal(buildKeepaliveSave({}), null);
assert.equal(buildKeepaliveSave({ ...baseArgs, accessToken: '' }), null);
assert.equal(buildKeepaliveSave({ ...baseArgs, updatedAt: '' }), null);

const request = buildKeepaliveSave(baseArgs);
assert.equal(request.method, 'PATCH');
assert.equal(request.keepalive, true);
assert.equal(
  request.url,
  'https://example.supabase.co/rest/v1/academy_state?id=eq.main&updated_at=eq.2026-01-01T10%3A00%3A00.123456%2B00%3A00'
);
assert.equal(request.headers.apikey, 'anon-key');
assert.equal(request.headers.Authorization, 'Bearer access-token');
assert.equal(request.headers['Content-Type'], 'application/json');
assert.deepEqual(JSON.parse(request.body), { payload, updated_at: baseArgs.now });
console.log('ok - keepalive save request is built with the optimistic-concurrency filter');

assert.equal(decideSaveFailure({ current: payload, attempted: payload, base: { payload: {} }, retry: true }), 'retry');
assert.equal(decideSaveFailure({ current: payload, attempted: payload, base: null }), 'keep-and-retry');
assert.equal(decideSaveFailure({ current: payload, attempted: payload, base: { payload: {} } }), 'rollback');
assert.equal(
  decideSaveFailure({ current: { ...payload, newer: true }, attempted: payload, base: { payload: {} } }),
  'keep-and-retry'
);
console.log('ok - a failed save never discards newer local changes');

console.log('\nAll cloud-flush checks passed');
