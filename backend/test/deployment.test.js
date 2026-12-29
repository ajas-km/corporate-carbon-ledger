import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { serverConfig } from '../src/config/server.js';
import { createApp } from '../src/app.js';

const local = { JWT_SECRET: randomUUID() };
const demo = {
  ...local, RENDER: 'true', NODE_ENV: 'production', PORT: '10000',
  CORS_ORIGIN: 'https://demo.example.org',
  MONGODB_URI: 'mongodb+srv://carbon_ledger_demo_app:' + randomUUID() +
    '@fixture.mongodb.net/carbon_ledger_demo?authSource=admin',
};

test('local defaults stay on loopback with registration enabled', () => {
  const config = serverConfig(local);
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.port, 5000);
  assert.match(config.uri, /^mongodb:\/\/127\.0\.0\.1:27018\/carbon_ledger\?/);
  assert.equal(config.auth.registrationDisabled, false);
});

test('Render binds the assigned port and uses production authentication', () => {
  const config = serverConfig({ ...demo, ALLOW_BEARER_AUTH: 'true' });
  assert.equal(config.host, '0.0.0.0');
  assert.equal(config.port, 10000);
  assert.equal(config.uri, demo.MONGODB_URI);
  assert.equal(config.auth.production, true);
  assert.equal(config.auth.allowBearer, false);
  assert.equal(serverConfig({ ...demo, RENDER: undefined, RENDER_SERVICE_ID: 'fixture' }).auth.registrationDisabled, true);
});

test('Render rejects missing or unsafe configuration without logging the URI', () => {
  for (const [key, value] of [
    ['NODE_ENV', 'development'], ['PORT', '65536'], ['JWT_SECRET', ''],
    ['CORS_ORIGIN', ''], ['CORS_ORIGIN', 'http://demo.example.org'],
    ['MONGODB_URI', undefined], ['MONGODB_URI', 'invalid'],
    ['MONGODB_URI', demo.MONGODB_URI.replace('_app', '_admin')],
    ['MONGODB_URI', demo.MONGODB_URI.replace('/carbon_ledger_demo?', '/other?')],
  ]) {
    assert.throws(() => serverConfig({ ...demo, [key]: value }), error =>
      error.message.includes(key) && !error.stack.includes(new URL(demo.MONGODB_URI).password));
  }
});

test('demo rejects public signup, local signup and demo login still reach validation', async t => {
  for (const env of [demo, local]) {
    const { auth } = serverConfig(env);
    const server = createApp(async () => {}, auth).listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    for (const action of ['register', 'login']) {
      const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/v1/auth/' + action, {
        method: 'POST', headers: { origin: auth.origins[0], 'content-type': 'application/json' }, body: '{}',
      });
      const blocked = env === demo && action === 'register';
      assert.equal(res.status, blocked ? 403 : 400);
      assert.equal((await res.json()).error.code, blocked ? 'REGISTRATION_DISABLED' : 'VALIDATION_ERROR');
    }
  }
});
