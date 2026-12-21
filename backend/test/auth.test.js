import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { authConfig } from '../src/config/auth.js';
import { sessionCookies } from '../src/middleware/session.js';

test('secret required, production enforces Secure cookies and disables bearer fallback', () => {
  assert.throws(() => authConfig({}), /JWT_SECRET/);
  const config = authConfig({ JWT_SECRET: randomUUID(), NODE_ENV: 'production',
    ALLOW_BEARER_AUTH: 'true', JWT_EXPIRES_IN: '1h' });
  assert.equal(config.allowBearer, false);
  const res = { cookie(name, token, options) {
    assert.equal(name, 'accessToken');
    assert.equal(options.secure, true);
    assert.equal(options.httpOnly, true);
    assert.equal(options.maxAge, 3600000);
  } };
  sessionCookies(config).issue(res, { identity: { user: { id: 'a'.repeat(24) } }, version: 0 });
});

test('TC-21 and TC-25: origin, input shape, rate limit and recovery', async t => {
  const config = { ...authConfig({ JWT_SECRET: randomUUID() }), windowMs: 1000, attemptLimit: 2 };
  const server = createApp(async () => {}, config).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port + '/api/v1/auth/login';
  const send = async (headers, body) => (await fetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body,
  })).json();
  const origin = config.origins[0];
  const input = JSON.stringify({ email: { $gt: '' }, password: 'Invalid1' });
  assert.equal((await send({}, input)).error.code, 'FORBIDDEN_ORIGIN');
  assert.equal((await send({ origin }, '{')).error.code, 'VALIDATION_ERROR');
  assert.equal((await send({ origin }, input)).error.code, 'VALIDATION_ERROR');
  assert.equal((await send({ referer: origin + '/login' }, input)).error.code, 'VALIDATION_ERROR');
  assert.equal((await send({ origin }, input)).error.code, 'RATE_LIMIT_EXCEEDED');
  await new Promise(resolve => setTimeout(resolve, config.windowMs + 100));
  assert.equal((await send({ origin }, input)).error.code, 'VALIDATION_ERROR');
});
