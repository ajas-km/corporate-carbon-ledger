import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { authConfig } from '../src/config/auth.js';
import { authenticate } from '../src/middleware/session.js';
import { seedAdmin } from '../src/seed/admin.js';
import * as models from '../src/models/index.js';

const { User, Organization, AuditLog } = models;
const origin = 'http://127.0.0.1:3000';

test('auth API on isolated replica set', async t => {
  const name = 'ledger_test_' + randomUUID().replaceAll('-', '');
  await mongoose.connect('mongodb://127.0.0.1:27018/' + name + '?replicaSet=rs0&directConnection=true',
    { serverSelectionTimeoutMS: 5000 });
  t.after(async () => {
    try {
      assert.equal(mongoose.connection.name, name);
      await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });
  await Promise.all(Object.values(models).map(Model => Model.init()));
  const config = { ...authConfig({ JWT_SECRET: randomUUID() }), attemptLimit: 50 };
  const server = createApp(async () => {}, config).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1/auth/';
  const password = 'Test9' + randomUUID();
  const founder = { fullName: 'Demo Owner', organizationName: 'Test Org', email: 'owner@example.org', password };
  const temporary = { email: 'admin@example.org', password: 'Temp9' + randomUUID() };
  const replacement = 'New8' + randomUUID();

  async function request(path, status, body, cookie, headers = {}) {
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { origin, 'content-type': 'application/json', ...(cookie && { cookie }), ...headers },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    assert.equal(res.status, status, path + ' ' + json.error?.code);
    assert.equal(json.success, status < 400);
    assert.equal(json.meta.requestId, res.headers.get('x-request-id'));
    assert.doesNotMatch(JSON.stringify(json), /passwordHash|sessionVersion|accessToken/);
    const header = res.headers.get('set-cookie');
    return { ...json, header, cookie: header?.split(';')[0] };
  }

  await t.test('TC-25 invalid login shape is rejected before account lookup', async t => {
    const lookup = t.mock.method(User, 'findOne');
    const result = await request('login', 400, { email: { $gt: '' }, password });
    assert.equal(result.error.code, 'VALIDATION_ERROR');
    assert.equal(lookup.mock.callCount(), 0);
  });

  await t.test('registration assigns only ORG_ADMIN, signs in and rolls back duplicate organizations', async () => {
    await request('register', 400, { ...founder, role: 'SYSTEM_ADMIN' });
    await request('register', 400, { ...founder, password: 'lowercase' });
    const result = await request('register', 201, founder);
    assert.equal(result.data.user.role, 'ORG_ADMIN');
    assert.equal(result.data.user.mustChangePassword, false);
    assert.equal(result.data.user.organizationId, result.data.organization.id);
    for (const attr of ['HttpOnly', 'SameSite=Lax', 'Max-Age=43200', 'Path=/']) assert.ok(result.header.includes(attr));
    assert.deepEqual((await request('me', 200, undefined, result.cookie)).data, result.data);
    const duplicate = await request('register', 409, { ...founder, email: founder.email.toUpperCase() });
    assert.equal(duplicate.error.code, 'DUPLICATE_KEY');
    assert.equal(await Organization.countDocuments(), 1);
    assert.equal(await User.countDocuments(), 1);
    assert.equal(await AuditLog.countDocuments(), 2);
  });

  await t.test('login, restore, logout and live account checks (TC-19)', async () => {
    const credentials = { email: founder.email, password };
    const wrong = await request('login', 401, { ...credentials, password: replacement });
    const missing = await request('login', 401, { ...credentials, email: 'missing@example.org' });
    assert.deepEqual(wrong.error, missing.error);
    const { cookie, data } = await request('login', 200, credentials);
    assert.ok((await User.findById(data.user.id)).lastLoginAt);
    await request('me', 401);
    await request('me', 401, undefined, 'accessToken=invalid');
    await request('me', 401, undefined, null, { authorization: 'Bearer ' + cookie.split('=')[1] });
    const denied = await request('logout', 403, {}, cookie, { origin: 'https://untrusted.example' });
    assert.equal(denied.error.code, 'FORBIDDEN_ORIGIN');
    const signout = await request('logout', 200, {}, cookie);
    assert.match(signout.header, /^accessToken=;/);
    assert.ok(await AuditLog.exists({ actionType: 'LOGOUT' }));
    await User.updateOne({ _id: data.user.id }, { status: 'SUSPENDED' });
    assert.equal((await request('me', 403, undefined, cookie)).error.code, 'ACCOUNT_SUSPENDED');
    assert.equal((await request('login', 403, credentials)).error.code, 'ACCOUNT_SUSPENDED');
    await User.updateOne({ _id: data.user.id }, { status: 'ACTIVE' });
    await Organization.updateOne({ _id: data.organization.id }, { status: 'SUSPENDED' });
    await request('me', 403, undefined, cookie);
    await request('login', 403, credentials);
  });

  await t.test('temporary session is limited until password change and previous cookies expire immediately', async () => {
    await seedAdmin(temporary.email, temporary.password);
    const first = await request('login', 200, temporary);
    assert.equal(first.data.user.mustChangePassword, true);
    const accessToken = first.cookie.split('=')[1];
    await assert.rejects(authenticate(config)({ cookies: { accessToken } }, {}, () => {}),
      { code: 'PASSWORD_CHANGE_REQUIRED' });
    await request('change-password', 400, {
      currentPassword: temporary.password, newPassword: temporary.password,
    }, first.cookie);
    await request('change-password', 401, { currentPassword: password, newPassword: replacement }, first.cookie);
    const changed = await request('change-password', 200, {
      currentPassword: temporary.password, newPassword: replacement,
    }, first.cookie);
    assert.equal(changed.data.user.mustChangePassword, false);
    await request('me', 401, undefined, first.cookie);
    await request('me', 200, undefined, changed.cookie);
    await request('login', 401, temporary);
    await request('login', 200, { email: temporary.email, password: replacement });
    assert.equal(await AuditLog.countDocuments({ actionType: 'PASSWORD_CHANGED' }), 1);
    const history = JSON.stringify(await AuditLog.find().lean());
    for (const secret of [temporary.password, password, replacement, accessToken, 'passwordHash']) {
      assert.ok(!history.includes(secret));
    }
  });

  await t.test('TC-21: a correct login works after the failed-attempt window expires', async t => {
    const limited = createApp(async () => {}, { ...config, attemptLimit: 1, windowMs: 1500 })
      .listen(0, '127.0.0.1');
    await once(limited, 'listening');
    t.after(() => limited.close());
    const url = 'http://127.0.0.1:' + limited.address().port + '/api/v1/auth/login';
    const login = password => fetch(url, {
      method: 'POST', headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ email: temporary.email, password }),
    });
    assert.equal((await login(temporary.password)).status, 401);
    const blocked = await login(replacement);
    assert.equal(blocked.status, 429);
    assert.equal((await blocked.json()).error.code, 'RATE_LIMIT_EXCEEDED');
    await new Promise(resolve => setTimeout(resolve, 1600));
    assert.equal((await login(replacement)).status, 200);
  });
});
