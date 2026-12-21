import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../src/app.js';
import { authConfig } from '../src/config/auth.js';
import { randomUUID } from 'node:crypto';

async function health(t, check) {
  const server = createApp(check, authConfig({ JWT_SECRET: randomUUID() })).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/v1/health');
  const body = await res.json();
  assert.ok(body.meta.requestId);
  assert.equal(body.meta.requestId, res.headers.get('x-request-id'));
  assert.equal(res.headers.get('cache-control'), 'no-store');
  return { status: res.status, body };
}

test('healthy response contains only the public database state', async t => {
  const { status, body } = await health(t, async () => ({ private: true }));
  assert.equal(status, 200);
  assert.equal(body.success, true);
  assert.deepEqual(body.data, { database: 'connected' });
});

test('offline response does not expose connection details', async t => {
  const { status, body } = await health(t, async () => { throw Error('private connection'); });
  assert.equal(status, 503);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'DATABASE_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(body), /private/);
});
