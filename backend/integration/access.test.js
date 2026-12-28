import catalog from '../src/seed/offsetProjects.json' with { type: 'json' };
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { authConfig } from '../src/config/auth.js';
import { sessionCookies } from '../src/middleware/session.js';
import * as models from '../src/models/index.js';

const { Organization, User, LedgerBatch, LedgerTransaction, AuditLog, EmissionFactor } = models;

test('role and tenant boundaries on the local replica set', async t => {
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
  const config = authConfig({ JWT_SECRET: randomUUID() });
  const server = createApp(async () => {}, config).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  async function account(org, role, mustChangePassword = false) {
    const user = await User.create({ role, organizationId: org._id, fullName: 'Demo User',
      email: randomUUID() + '@example.org', passwordHash: 'unused', mustChangePassword });
    let cookie;
    sessionCookies(config).issue({ cookie(key, value) { cookie = key + '=' + value; } },
      { identity: { user }, version: 0 });
    return { cookie, id: user.id };
  }
  async function request(actor, path, status, method = 'GET', body) {
    const response = await fetch(base + path, {
      method, body: typeof body === 'string' ? body : JSON.stringify(body),
      headers: { origin: config.origins[0], 'content-type': 'application/json',
        ...(actor && { cookie: actor.cookie }) },
    });
    const json = await response.json();
    if (status) assert.equal(response.status, status, path + ' ' + json.error?.code);
    return { ...json, status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0],
      cache: response.headers.get('cache-control') };
  }
  const change = (fields, accessVersion = 0) => ({
    confirmed: true, reason: 'Quarterly access review', accessVersion, ...fields,
  });
  const a = await Organization.create({ name: 'Alpha' });
  const b = await Organization.create({ name: 'Beta' });
  const platform = await Organization.create({ name: 'Platform', isPlatformOrg: true });
  const admin = await account(a, 'ORG_ADMIN');
  const other = await account(b, 'ORG_ADMIN');
  const system = await account(platform, 'SYSTEM_ADMIN');
  const finance = await account(a, 'TREASURY_MANAGER');
  const analyst = await account(a, 'SUSTAINABILITY_ANALYST');
  const auditor = await account(a, 'AUDITOR_VIEWER');
  const batch = await LedgerBatch.create({ organizationId: a._id, uploadedBy: admin.id, batchCode: 'A-1',
    fileName: 'private.csv', reportingPeriod: '2026-Q3', excludeTax: true });
  const row = await LedgerTransaction.create({ organizationId: a._id, batchId: batch._id, vendorName: 'Alpha Vendor',
    vendorKey: 'alpha vendor', rowFingerprint: 'a'.repeat(64), reportingPeriod: batch.reportingPeriod,
    txnDate: new Date(), rawAmount: 10, cleanedAmount: 10 });

  await t.test('TC-01: anonymous and temporary sessions cannot reach business data', async () => {
    assert.equal((await request(null, '/ledger/batches', 401)).error.code, 'UNAUTHORIZED');
    const temp = await account(b, 'AUDITOR_VIEWER', true);
    assert.equal((await request(temp, '/org/current', 403)).error.code, 'PASSWORD_CHANGE_REQUIRED');
    assert.deepEqual((await request(temp, '/auth/me', 200)).data.permissions, []);
  });
  await t.test('Administration directories enforce permissions independently of navigation', async () => {
    for (const actor of [system, admin, auditor, analyst, finance]) {
      const manages = actor === system || actor === admin;
      await request(actor, '/admin/users', manages ? 200 : 403);
      await request(actor, '/admin/audit-logs', manages || actor === auditor ? 200 : 403);
    }
  });
  await t.test('TC-02 and quote denial from TC-18: unauthorized actions stop before writes', async () => {
    for (const actor of [analyst, auditor, admin]) {
      assert.equal((await request(actor, '/admin/emission-factors', 403, 'POST', {})).error.code, 'FORBIDDEN');
    }
    await request(auditor, '/treasury/quotes', 403, 'POST', {});
    await request(analyst, '/treasury/retirements', 403, 'POST', {});
    await request(finance, '/ledger/batches/' + batch.id + '/recalculate', 403, 'POST', {});
    await request(auditor, '/admin/users/' + admin.id, 403, 'PATCH', change({ status: 'SUSPENDED' }));
    await request(auditor, '/admin/users/' + admin.id, 403, 'DELETE');
    await request(analyst, '/admin/audit-logs', 403);
    assert.equal(await EmissionFactor.countDocuments(), 0);
    assert.equal(await AuditLog.countDocuments(), 0);
  });
  await t.test('TC-09: only the owning tenant sees a batch and transaction by ID', async () => {
    for (const path of ['/ledger/batches/' + batch.id, '/ledger/transactions/' + row.id]) {
      for (const actor of [admin, finance, analyst, auditor]) {
        assert.equal((await request(actor, path, 200)).data.organizationId, a.id);
      }
      for (const actor of [other, system]) {
        const result = await request(actor, path, 404);
        assert.equal(result.error.code, 'NOT_FOUND');
        assert.doesNotMatch(JSON.stringify(result), /private.csv|Alpha Vendor/);
        await request(actor, path + '?organizationId=' + a.id, 403);
      }
    }
    await request(system, '/treasury/retirements?organizationId=' + a.id, 403);
    assert.equal((await request(system, '/org/current', 200)).data._id, platform.id);
  });
  await t.test('scope overrides, role escalation and untrusted filters are rejected', async () => {
    await request(admin, '/admin/users?organizationId=' + b.id, 403);
    await request(admin, '/admin/users/' + other.id, 404, 'PATCH', change({ status: 'SUSPENDED' }));
    await request(admin, '/admin/users/' + analyst.id, 403, 'PATCH', change({ role: 'SYSTEM_ADMIN' }));
    await request(system, '/admin/users/' + analyst.id + '?organizationId=' + a.id, 403, 'PATCH',
      change({ role: 'SYSTEM_ADMIN' }));
    await request(system, '/admin/users?organizationId=bad', 400);
    await request(auditor, '/admin/audit-logs?actorId[$gt]=', 400);
    const users = await request(system, '/admin/users?organizationId=' + a.id + '&limit=2', 200);
    assert.equal(users.data.length, 2);
    assert.equal(users.meta.pagination.total, 4);
    assert.ok(users.data.every(user => user.organizationId === a.id));
    assert.doesNotMatch(JSON.stringify(users), /passwordHash|sessionVersion/);
  });
  await t.test('TC-17: last org and system admins cannot be suspended or demoted', async () => {
    for (const actor of [admin, system]) {
      for (const patch of [{ role: 'AUDITOR_VIEWER' }, { status: 'SUSPENDED' }]) {
        const result = await request(actor, '/admin/users/' + actor.id, 409, 'PATCH', change(patch));
        assert.equal(result.error.code, 'LAST_ADMIN_PROTECTED');
      }
    }
    assert.equal(await AuditLog.countDocuments(), 0);
  });
  await t.test('FR-TRS-02: all roles browse only eligible simulations without mutations', async () => {
    const path = '/treasury/projects';
    const { OffsetProject, OffsetRetirement } = models;
    const create = (project, overrides = {}) => OffsetProject.create({
      ...project, totalIssuedTonnes: project.availableTonnes, ...overrides,
    });
    await request(null, path, 401);
    await request(system, path + '?organizationId=' + b.id, 403);
    assert.deepEqual((await request(admin, path, 200)).data.projects, []);
    for (const project of catalog) await create(project);
    for (const [index, overrides] of [
      { isActive: false }, { verificationStatus: 'PENDING_REVIEW' },
      { verificationStatus: 'SUSPENDED' }, { providerSource: 'PATCH_API' },
    ].entries()) await create(catalog[0], { projectCode: 'HIDDEN-' + index, ...overrides });
    const snapshot = async () => JSON.stringify([
      await OffsetProject.find().sort('_id').lean(), await Organization.find().sort('_id').lean(),
      await OffsetRetirement.countDocuments(), await AuditLog.countDocuments(),
    ]);
    const before = await snapshot();
    for (const actor of [admin, analyst, auditor, finance, system, other]) {
      const { data } = await request(actor, path, 200);
      assert.equal(data.offsetProviderMode, 'LOCAL_MOCK');
      assert.match(data.notice, /Simulated/);
      assert.deepEqual(data.projects.map(p => p.projectCode), catalog.map(p => p.projectCode).sort());
      assert.ok(data.projects.every(p => p.projectId && p.currency && p.availableTonnes > 0 && !p.verificationStatus));
    }
    const codes = async query => (await request(finance, path + '?' + query, 200)).data.projects.map(p => p.projectCode);
    assert.deepEqual(await codes('registry=VERRA_VCS'), ['PRJ-VCS-2041']);
    assert.deepEqual(await codes('projectType=CLEAN_ENERGY'), ['PRJ-GS-4112']);
    assert.deepEqual(await codes('country=Canada'), []);
    assert.deepEqual(await codes('country=.*'), []);
    assert.deepEqual(await codes('maxPrice=0'), []);
    assert.deepEqual(await codes('maxPrice=949.99'), ['PRJ-GS-4112']);
    assert.deepEqual(await codes('registry=GOLD_STANDARD&projectType=CLEAN_COOKSTOVES&country=india&maxPrice=950'),
      ['PRJ-GS-3089']);
    for (const query of ['registry=unknown', 'projectType=bad', 'country=', 'maxPrice=-1', 'maxPrice=1.123',
      'maxPrice=1e4', 'maxPrice=NaN', 'country=India&country=Canada', 'isActive=false', 'country[$ne]=India']) {
      await request(admin, path + '?' + query, 400);
    }
    assert.equal(await snapshot(), before);
  });
  const budgetPath = '/org/treasury-budget';
  const initial = { allocatedAmount: 500000, currency: 'INR', fiscalYear: 'FY2026-27' };
  await t.test('budget rejects foreign scope, unauthorized roles and malformed money or years', async () => {
    for (const actor of [analyst, auditor]) await request(actor, budgetPath, 403, 'PATCH', initial);
    await request(system, budgetPath + '?organizationId=' + a.id, 403, 'PATCH', initial);
    await request(admin, budgetPath, 403, 'PATCH', { ...initial, organizationId: b.id });
    for (const change of [{ allocatedAmount: -1 }, { allocatedAmount: 2 ** 46 }, { allocatedAmount: 1.001 },
      { allocatedAmount: '1' }, { spentAmount: 0 }, { currency: 'XYZ' }, { fiscalYear: 'FY2026-29' },
      { fiscalYear: 'invalid' }, { fiscalYear: undefined }]) {
      await request(finance, budgetPath, 400, 'PATCH', { ...initial, ...change });
    }
    for (const token of ['1.00000000000000001', '1e-400', '1e400']) {
      await request(admin, budgetPath, 400, 'PATCH', JSON.stringify(initial).replace('500000', token));
    }
    assert.equal(await AuditLog.countDocuments(), 0);
    assert.equal((await request(auditor, '/org/current', 200)).data.greenTreasuryBudget.remainingAmount, 0);
  });
  await t.test('confirmation, rationale, access version and seed-only elevation are enforced', async () => {
    const member = await account(platform, 'SUSTAINABILITY_ANALYST');
    const path = '/admin/users/' + member.id;
    const body = change({ role: 'ORG_ADMIN' });
    for (const invalid of [{ reason: '  ' }, { reason: 'x'.repeat(501) }, { confirmed: false },
      { accessVersion: undefined }, { reason: undefined }, { sessionVersion: 8 }]) {
      await request(system, path, 400, 'PATCH', { ...body, ...invalid });
    }
    await request(system, path, 403, 'PATCH', change({ role: 'SYSTEM_ADMIN' }));
    assert.equal((await User.findById(member.id)).role, 'SUSTAINABILITY_ANALYST');
    assert.equal(await AuditLog.countDocuments({ targetId: member.id }), 0);
  });
  await t.test('failed access audit rolls back suspension and session invalidation', async t => {
    t.mock.method(AuditLog.prototype, 'save', async () => { throw new Error('forced failure'); });
    await request(admin, '/admin/users/' + analyst.id, 500, 'PATCH', change({ status: 'SUSPENDED' }));
    await request(analyst, '/org/current', 200);
    assert.equal((await User.findById(analyst.id)).__v, 0);
  });
  await t.test('role changes take effect on current sessions, audit visibility stays local', async () => {
    const path = '/admin/users/' + analyst.id;
    await request(admin, path, 200, 'PATCH', change({ role: 'AUDITOR_VIEWER' }));
    const stale = await request(admin, path, 409, 'PATCH', change({ status: 'SUSPENDED' }));
    assert.equal(stale.error.code, 'STALE_ACCESS');
    const event = await AuditLog.findOne({ targetId: analyst.id });
    assert.deepEqual(event.beforeSnapshot, { role: 'SUSTAINABILITY_ANALYST', status: 'ACTIVE' });
    assert.deepEqual(event.afterSnapshot, { role: 'AUDITOR_VIEWER', status: 'ACTIVE' });
    assert.equal(event.reason, 'Quarterly access review');
    assert.equal((await request(admin, path, 200, 'PATCH', change({ role: 'AUDITOR_VIEWER' }, 1))).data.accessVersion, 1);
    const me = await request(analyst, '/auth/me', 200);
    assert.equal(me.data.user.role, 'AUDITOR_VIEWER');
    assert.ok(!me.data.permissions.includes('ledger.review'));
    await request(analyst, '/ledger/transactions/bulk-review', 403, 'POST', {});
    assert.equal((await request(auditor, '/admin/audit-logs', 200)).data.length, 1);
    assert.equal((await request(other, '/admin/audit-logs', 200)).data.length, 0);
    const logs = await request(system, '/admin/audit-logs?organizationId=' + a.id, 200);
    assert.equal(logs.data[0].targetId, analyst.id);
    assert.equal(logs.data[0].actorId, admin.id);
    assert.deepEqual(logs.data[0].access, { before: event.beforeSnapshot, after: event.afterSnapshot, reason: event.reason });
    await request(admin, path, 200, 'PATCH', change({ status: 'SUSPENDED' }, 1));
    await request(analyst, '/org/current', 403);
    await request(admin, path, 200, 'PATCH', change({ status: 'ACTIVE' }, 2));
    await request(analyst, '/org/current', 401);
  });
  await t.test('concurrent admin suspensions preserve exactly one active administrator', async () => {
    const second = await account(b, 'ORG_ADMIN');
    const results = await Promise.all([other, second].map(target => request(system,
      '/admin/users/' + target.id + '?organizationId=' + b.id, null, 'PATCH', change({ status: 'SUSPENDED' }))));
    assert.deepEqual(results.map(res => res.status).sort(), [200, 409]);
    assert.equal(await User.countDocuments({ organizationId: b._id, role: 'ORG_ADMIN', status: 'ACTIVE' }), 1);
    assert.equal(await AuditLog.countDocuments({ organizationId: b._id }), 1);
  });
  const events = { organizationId: a._id, actionType: 'BUDGET_UPDATED' };
  await t.test('US-501: scoped budgets, unchanged retries and audited changes', async () => {
    const expected = { ...initial, spentAmount: 0, remainingAmount: 500000 };
    assert.deepEqual((await request(finance, budgetPath, 200, 'PATCH', initial)).data, expected);
    await request(admin, budgetPath, 200, 'PATCH', initial);
    assert.equal(await AuditLog.countDocuments(events), 1);
    const log = await AuditLog.findOne(events).lean();
    assert.equal(String(log.actorId), finance.id);
    assert.equal(log.targetId, a.id);
    assert.equal(log.beforeSnapshot.allocatedAmount, 0);
    assert.deepEqual(log.afterSnapshot, expected);
    const path = '/admin/audit-logs?actionType=BUDGET_UPDATED';
    await request(finance, path, 403);
    const [entry] = (await request(auditor, path, 200)).data;
    assert.equal(entry.treasury.kind, 'budget');
    assert.equal(entry.treasury.simulated, true);
    assert.equal(entry.treasury.before.allocatedAmount, 0);
    assert.deepEqual(entry.treasury.after, expected);
    assert.equal(entry.actorId, finance.id);
    assert.doesNotMatch(JSON.stringify(entry), /beforeSnapshot|afterSnapshot|ipAddress|userAgent/);
    await request(system, budgetPath, 200, 'PATCH', { ...initial, currency: 'USD', allocatedAmount: 0 });
    assert.deepEqual((await request(auditor, '/org/current', 200)).data.greenTreasuryBudget, expected);
    assert.equal((await Organization.findById(b.id)).greenTreasuryBudget.allocatedAmount, 0);
  });
  await t.test('D42: preserve spend, lock year and currency, reconcile cents with overview', async () => {
    await Organization.updateOne({ _id: a.id }, { $set: { 'greenTreasuryBudget.spentAmount': 20.11 } });
    for (const change of [{ allocatedAmount: 20.10 }, { currency: 'EUR' }, { fiscalYear: 'FY2027-28' }]) {
      await request(admin, budgetPath, 422, 'PATCH', { ...initial, ...change });
    }
    assert.equal(await AuditLog.countDocuments(events), 1);
    const result = await request(admin, budgetPath, 200, 'PATCH', { ...initial, allocatedAmount: 20.12 });
    assert.equal(result.data.remainingAmount, 0.01);
    assert.equal(result.data.spentAmount, 20.11);
    assert.equal((await request(finance, '/analytics/overview', 200)).data.greenTreasury.remainingBudget, 0.01);
    const exact = await request(admin, budgetPath, 200, 'PATCH', { ...initial, allocatedAmount: 20.11 });
    assert.equal(exact.data.remainingAmount, 0);
  });
  const createPath = '/admin/users';
  const person = { fullName: 'New employee', email: 'Employee@example.org', role: 'TREASURY_MANAGER' };
  await t.test('employee creation validates scope, roles, duplicate email and server-generated credentials', async () => {
    const activeAnalyst = await account(a, 'SUSTAINABILITY_ANALYST');
    for (const actor of [finance, activeAnalyst, auditor]) await request(actor, createPath, 403, 'POST', person);
    await request(admin, createPath, 403, 'POST', { ...person, organizationId: b.id });
    await request(system, createPath, 403, 'POST', { ...person, role: 'SYSTEM_ADMIN' });
    for (const fields of [{ fullName: ' ' }, { role: 'INVALID' }, { email: 'bad' }, { temporaryPassword: 'invalid' },
      { passwordHash: 'invalid' }, { mustChangePassword: false }]) {
      await request(admin, createPath, 400, 'POST', { ...person, ...fields });
    }
    const created = await request(system, createPath, 201, 'POST', { ...person, organizationId: a.id });
    assert.equal(created.cache, 'no-store');
    assert.equal(created.data.user.organizationId, a.id);
    assert.equal(created.data.user.email, person.email.toLowerCase());
    assert.equal(created.data.user.mustChangePassword, true);
    assert.ok(!created.cookie);
    await request(admin, createPath, 409, 'POST', { ...person, email: person.email.toLowerCase() });
    const event = await AuditLog.findOne({ targetId: created.data.user.id });
    assert.equal(event.actorId.toString(), system.id);
    assert.equal(event.actionType, 'USER_PROVISIONED');
    assert.ok(!JSON.stringify(event).includes(created.data.temporaryPassword));
  });
  await t.test('temporary login, replacement, concurrent reissue, invalidation and privacy', async () => {
    const email = 'onboarding@example.org';
    const { data: { user, temporaryPassword } } = await request(admin, createPath, 201, 'POST', { ...person, email });
    const reset = createPath + '/' + user.id + '/reset-password';
    const signIn = (password, status) => request(null, '/auth/login', status, 'POST', { email, password });
    const initial = await signIn(temporaryPassword, 200);
    assert.deepEqual(initial.data.permissions, []);
    assert.equal((await request(initial, '/org/current', 403)).error.code, 'PASSWORD_CHANGE_REQUIRED');
    const replacement = 'New9' + randomUUID();
    const session = await request(initial, '/auth/change-password', 200, 'POST',
      { currentPassword: temporaryPassword, newPassword: replacement });
    await signIn(temporaryPassword, 401);
    await request(session, '/org/current', 200);
    await request(admin, reset, 409, 'POST', change({}));
    const input = change({}, 1);
    await request(admin, reset, 400, 'POST', { ...input, reason: ' ' });
    await request(admin, reset, 400, 'POST', { ...input, confirmed: false });
    await request(admin, createPath + '/' + admin.id + '/reset-password', 403, 'POST', input);
    await request(admin, createPath + '/' + other.id + '/reset-password', 404, 'POST', input);
    await request(finance, reset, 403, 'POST', input);
    const results = await Promise.all([1, 2].map(() => request(admin, reset, null, 'POST', input)));
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    const next = results.find(r => r.status === 200).data.temporaryPassword;
    await request(session, '/org/current', 401);
    await signIn(replacement, 401);
    const pending = await signIn(next, 200);
    assert.equal(pending.data.user.mustChangePassword, true);
    await request(pending, createPath, 403);
    const logs = await AuditLog.find({ targetId: user.id }).lean();
    assert.equal(logs.filter(log => log.actionType === 'TEMPORARY_PASSWORD_REISSUED').length, 1);
    const evidence = JSON.stringify([logs, (await request(admin, createPath, 200)).data,
      (await request(auditor, '/admin/audit-logs', 200)).data]);
    for (const secret of [temporaryPassword, next, replacement, 'passwordHash', 'sessionVersion']) {
      assert.ok(!evidence.includes(secret));
    }
    await request(admin, createPath + '/' + user.id, 200, 'PATCH', change({ status: 'SUSPENDED' }, 2));
    await request(admin, reset, 403, 'POST', change({}, 3));
  });
  await t.test('failed audit rolls back provisioning and reissue', async t => {
    const before = await User.findById(finance.id).select('+passwordHash').lean();
    t.mock.method(AuditLog.prototype, 'save', async () => { throw new Error('forced failure'); });
    const email = 'rollback@example.org';
    await request(admin, createPath, 500, 'POST', { ...person, email });
    assert.equal(await User.countDocuments({ email }), 0);
    await request(admin, createPath + '/' + finance.id + '/reset-password', 500, 'POST', change({}));
    assert.deepEqual(await User.findById(finance.id).select('+passwordHash').lean(), before);
  });
  const directory = '/admin/organizations';
  const suspend = { status: 'SUSPENDED', confirmed: true, reason: 'Pause test workspace', statusVersion: 0 };
  await t.test('organization directory is platform-only and excludes financial and employee data', async () => {
    for (const actor of [admin, finance, auditor, await account(a, 'SUSTAINABILITY_ANALYST')]) {
      await request(actor, directory, 403);
      await request(actor, directory + '/' + a.id, 403);
      await request(actor, directory + '/' + a.id, 403, 'PATCH', suspend);
    }
    const list = await request(system, directory + '?limit=1&page=2', 200);
    assert.equal(list.data.length, 1);
    assert.equal(list.meta.pagination.total, 3);
    const detail = await request(system, directory + '/' + a.id, 200);
    assert.equal(detail.data.members, await User.countDocuments({ organizationId: a.id }));
    assert.doesNotMatch(JSON.stringify([list.data, detail.data]), /greenTreasuryBudget|email|password|sessionVersion/i);
    await request(system, directory + '?limit=101', 400);
    await request(system, directory + '/invalid', 400);
    await request(system, directory + '/' + new mongoose.Types.ObjectId(), 404);
    await request(system, directory + '/' + platform.id, 403, 'PATCH', suspend);
    const archived = await Organization.create({ name: 'Archived', status: 'ARCHIVED' });
    await request(system, directory + '/' + archived.id, 403, 'PATCH', suspend);
    for (const fields of [{ reason: ' ' }, { confirmed: false }, { status: 'ARCHIVED' }, { name: 'Other' },
      { statusVersion: undefined }, { status: { $ne: 'ACTIVE' } }]) {
      await request(system, directory + '/' + a.id, 400, 'PATCH', { ...suspend, ...fields });
    }
  });
  await t.test('audit failure rolls back suspension and all session changes', async t => {
    t.mock.method(AuditLog.prototype, 'save', async () => { throw new Error('forced failure'); });
    await request(system, directory + '/' + a.id, 500, 'PATCH', suspend);
    await request(admin, '/org/current', 200);
    await request(finance, '/org/current', 200);
    assert.equal((await request(system, directory + '/' + a.id, 200)).data.statusVersion, 0);
  });
  await t.test('suspension preserves records, rejects stale transitions and requires fresh login', async () => {
    const credentials = { email: 'lifecycle@example.org', password: 'Demo9' + randomUUID() };
    const owner = await request(null, '/auth/register', 201, 'POST',
      { ...credentials, organizationName: 'Lifecycle', fullName: 'Test Owner' });
    const id = owner.data.organization.id;
    const path = directory + '/' + id;
    const member = await account({ _id: id }, 'AUDITOR_VIEWER');
    const disabled = await account({ _id: id }, 'TREASURY_MANAGER');
    await User.updateOne({ _id: disabled.id }, { status: 'SUSPENDED' });
    await request(owner, budgetPath, 200, 'PATCH', initial);
    await request(owner, '/ledger/batches/sample', 201, 'POST',
      { reportingPeriod: '2026-Q3', currency: 'INR', excludeTax: true });
    const history = async () => JSON.stringify([
      (await Organization.findById(id)).greenTreasuryBudget,
      await LedgerBatch.find({ organizationId: id }).lean(),
      await LedgerTransaction.find({ organizationId: id }).sort('_id').lean(),
      await User.find({ organizationId: id }).select('role status').sort('_id').lean(),
    ]);
    const before = await history();
    const results = await Promise.all([1, 2].map(() => request(system, path, null, 'PATCH', suspend)));
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    for (const actor of [owner, member]) {
      assert.equal((await request(actor, '/org/current', 403)).error.code, 'ORGANIZATION_SUSPENDED');
    }
    await request(null, '/auth/login', 403, 'POST', credentials);
    await request(owner, budgetPath, 403, 'PATCH', initial);
    await request(system, '/admin/users/' + member.id + '?organizationId=' + id, 403, 'PATCH', change({ role: 'ORG_ADMIN' }, 1));
    await request(admin, '/org/current', 200);
    const audit = '/admin/audit-logs?organizationId=' + id;
    const event = (await request(system, audit + '&actionType=ORGANIZATION_SUSPENDED', 200)).data[0];
    assert.deepEqual(event.lifecycle, { before: 'ACTIVE', after: 'SUSPENDED', reason: suspend.reason });
    assert.equal(event.actorId, system.id);
    assert.equal(event.targetId, id);
    assert.equal(await history(), before);
    await request(system, path, 200, 'PATCH', { ...suspend, status: 'ACTIVE', statusVersion: 1, reason: 'Resume' });
    await request(system, path, 409, 'PATCH', suspend);
    await request(owner, '/auth/me', 401);
    await request(member, '/org/current', 401);
    const fresh = await request(null, '/auth/login', 200, 'POST', credentials);
    await request(fresh, '/org/current', 200);
    assert.equal((await request(fresh, '/admin/audit-logs?actionType=ORGANIZATION_REACTIVATED', 200)).data.length, 1);
    assert.equal(await history(), before);
  });
  const settings = '/org/reporting-settings';
  const defaults = { settingsVersion: 0, confirmed: true, reason: 'Update upload defaults', excludeTaxByDefault: false };
  await t.test('reporting preferences require own scope, strict inputs and explicit confirmation', async () => {
    for (const actor of [finance, auditor, await account(a, 'SUSTAINABILITY_ANALYST')]) {
      await request(actor, settings, 403);
      await request(actor, settings, 403, 'PATCH', defaults);
    }
    for (const actor of [admin, system]) {
      await request(actor, settings + '?organizationId=' + b.id, 403);
      await request(actor, settings, 403, 'PATCH', { ...defaults, organizationId: b.id });
    }
    assert.equal((await request(system, settings, 200)).data.id, platform.id);
    for (const fields of [{ reason: '  ' }, { confirmed: false }, { country: '12' }, { baseCurrency: 'ABC' },
      { reportingFrameworkHint: 'OTHER' }, { settingsVersion: undefined }, { excludeTaxByDefault: 'false' },
      { legalEntityCode: 'a\nb' }, { status: 'SUSPENDED' }, { greenTreasuryBudget: {} }]) {
      await request(admin, settings, 400, 'PATCH', { ...defaults, ...fields });
    }
    assert.equal((await request(admin, settings, 200)).data.settingsVersion, 0);
  });
  await t.test('new upload defaults and current report metadata preserve existing batches and calculations', async () => {
    const tenant = await Organization.create({ name: 'Preferences' });
    const owner = await account(tenant, 'ORG_ADMIN');
    const reader = await account(tenant, 'AUDITOR_VIEWER');
    const input = { ...defaults, country: 'us', baseCurrency: 'USD', legalEntityCode: '  TEST-1  ' };
    const races = await Promise.all([1, 2].map(() => request(owner, settings, null, 'PATCH', input)));
    assert.deepEqual(races.map(r => r.status).sort(), [200, 409]);
    const first = (await request(owner, settings, 200)).data;
    assert.equal(first.country, 'US');
    assert.equal(first.legalEntityCode, 'TEST-1');
    assert.equal(first.settingsVersion, 1);
    await request(owner, settings, 200, 'PATCH', { ...input, settingsVersion: 1 });
    const upload = async vendorName => {
      const result = await request(owner, '/ledger/batches/upload', 201, 'POST', { reportingPeriod: '2026-Q3',
        rows: [{ txnDate: '2026-07-01', vendorName, rawAmount: 100, taxAmount: 10 }] });
      return LedgerBatch.findById(result.data.batchId).lean();
    };
    const batch = await upload('First vendor');
    assert.equal(batch.currency, 'USD');
    assert.equal(batch.excludeTax, false);
    const old = await LedgerTransaction.findOne({ batchId: batch._id }).lean();
    assert.equal(old.cleanedAmount, 100);
    const next = { ...defaults, settingsVersion: 1, excludeTaxByDefault: true, reportingFrameworkHint: 'GENERAL_GHG' };
    for (const field of [{ country: 'IN' }, { baseCurrency: 'EUR' }]) {
      const refused = await request(owner, settings, 409, 'PATCH', { ...next, ...field });
      assert.equal(refused.error.code, 'REPORTING_BASIS_LOCKED');
    }
    assert.equal((await request(owner, settings, 200, 'PATCH', next)).data.settingsVersion, 2);
    const later = await upload('Second vendor');
    assert.equal(later.excludeTax, true);
    assert.equal((await LedgerTransaction.findOne({ batchId: later._id })).cleanedAmount, 90);
    assert.deepEqual(await LedgerBatch.findById(batch._id).lean(), batch);
    assert.deepEqual(await LedgerTransaction.findById(old._id).lean(), old);
    const report = await request(reader, '/analytics/export/preview?reportingPeriod=2026-Q3', 200);
    assert.equal(report.data.organization.reportingFrameworkHint, 'GENERAL_GHG');
    const audit = '/admin/audit-logs?actionType=REPORTING_SETTINGS_UPDATED';
    const events = (await request(reader, audit, 200)).data;
    assert.equal(events.length, 2);
    assert.equal(events[0].actorId, owner.id);
    assert.equal(events[0].settings.before.excludeTaxByDefault, false);
    assert.equal(events[0].settings.after.excludeTaxByDefault, true);
    assert.equal(events[0].settings.reason, next.reason);
    assert.equal((await request(admin, audit, 200)).data.length, 0);
  });
  await t.test('a configured budget locks the basis even before ingestion and remains independent', async () => {
    const tenant = await Organization.create({ name: 'Budget only' });
    const owner = await account(tenant, 'ORG_ADMIN');
    await request(owner, budgetPath, 200, 'PATCH', { ...initial, allocatedAmount: 0 });
    const before = (await request(owner, '/org/current', 200)).data.greenTreasuryBudget;
    await request(owner, settings, 409, 'PATCH', { ...defaults, baseCurrency: 'EUR' });
    await request(owner, settings, 200, 'PATCH', defaults);
    assert.deepEqual((await request(owner, '/org/current', 200)).data.greenTreasuryBudget, before);
  });
  await t.test('failed reporting settings audit rolls back preferences and version', async t => {
    const before = (await request(system, settings, 200)).data;
    t.mock.method(AuditLog.prototype, 'save', async () => { throw new Error('forced failure'); });
    await request(system, settings, 500, 'PATCH', defaults);
    assert.deepEqual((await request(system, settings, 200)).data, before);
  });
  await t.test('failed audit rolls back allocation', async t => {
    t.mock.method(AuditLog.prototype, 'save', async () => { throw new Error('forced failure'); });
    await request(finance, budgetPath, 500, 'PATCH', initial);
    assert.equal((await Organization.findById(a.id)).greenTreasuryBudget.allocatedAmount, 20.11);
    assert.equal(await AuditLog.countDocuments(events), 3);
  });

  const registry = '/admin/emission-factors';
  const publication = {
    factorCode: 'test-cloud-v1', category: 'CLOUD_IT_SERVICES', currencyOrUnit: 'INR', region: 'in',
    effectiveFrom: '2027-01-01', sourceName: 'Illustrative baseline', version: 'v1',
    factorValueKgCo2e: 0.125, reason: 'Publish baseline', confirmed: true,
  };
  const disable = { lifecycleVersion: 0, reason: 'Withdraw baseline', confirmed: true, isActive: false };
  await t.test('registry access, strict confirmation, ISO dates and original numeric tokens', async () => {
    await request(null, registry, 401);
    for (const role of ['TREASURY_MANAGER', 'AUDITOR_VIEWER', 'SUSTAINABILITY_ANALYST']) {
      await request(await account(a, role), registry, 403);
    }
    await request(admin, registry, 403, 'POST', publication);
    await request(admin, registry + '/' + a.id, 403, 'PATCH', disable);
    await request(system, registry + '?organizationId=' + a.id, 403);
    await request(system, registry + '?limit=101', 400);
    await request(system, registry + '/' + a.id, 404, 'PATCH', disable);
    for (const invalid of [{ confirmed: false }, { reason: ' ' }, { effectiveFrom: '2027-02-29' },
      { effectiveTo: '2026-12-31' }, { currencyOrUnit: 'kWh' }, { factorValueKgCo2e: -1 }, { createdBy: admin.id }]) {
      await request(system, registry, 400, 'POST', { ...publication, ...invalid });
    }
    for (const token of ['1e999', '1e-999', '0.125000000000000001', '70368744177664']) {
      await request(system, registry, 400, 'POST', JSON.stringify(publication).replace('0.125', token));
    }
    assert.equal(await EmissionFactor.countDocuments(), 0);
  });
  await t.test('concurrent active publication, immutable basis, stale lifecycle and platform audit evidence', async () => {
    const race = await Promise.all(['A', 'B'].map(suffix => request(system, registry, null, 'POST',
      { ...publication, factorCode: publication.factorCode + suffix })));
    assert.deepEqual(race.map(r => r.status).sort(), [201, 409]);
    assert.equal(race.find(r => r.error).error.code, 'FACTOR_CONFLICT');
    const created = race.find(r => r.data).data;
    const path = registry + '/' + created.id;
    const page = await request(admin, registry + '?limit=1&category=CLOUD_IT_SERVICES&isActive=true', 200);
    assert.equal(page.meta.pagination.total, 1);
    assert.deepEqual(page.data, [created]);
    assert.equal(created.region, 'IN');
    assert.equal(created.createdBy, undefined);
    await request(system, registry, 409, 'POST', { ...publication, factorCode: created.factorCode.toLowerCase(), isActive: false });
    for (const invalid of [{ factorValueKgCo2e: 3 }, { version: 'v2' }, { effectiveFrom: '2028-01-01' },
      { effectiveTo: '2026-12-31' }, { confirmed: false }, { reason: '' }]) {
      await request(system, path, 400, 'PATCH', { ...disable, ...invalid });
    }
    await request(system, path, 200, 'PATCH', { ...disable, isActive: true });
    const updated = (await request(system, path, 200, 'PATCH', disable)).data;
    assert.equal(updated.lifecycleVersion, 1);
    assert.equal((await request(system, path, 409, 'PATCH', disable)).error.code, 'STALE_FACTOR');
    const logs = '/admin/audit-logs?targetCollection=emission_factors';
    assert.deepEqual((await request(admin, logs, 200)).data, []);
    const entries = (await request(system, logs, 200)).data;
    assert.equal(entries.length, 2);
    const event = entries.find(e => e.actionType === 'FACTOR_UPDATED');
    assert.equal(event.actorId, system.id);
    assert.equal(event.targetId, created.id);
    assert.equal(event.factor.before.isActive, true);
    assert.equal(event.factor.after.isActive, false);
    assert.equal(event.factor.after.effectiveTo, null);
    assert.equal(event.factor.reason, disable.reason);
    await request(system, registry, 201, 'POST', publication);
    await request(system, path, 409, 'PATCH', { ...disable, lifecycleVersion: 1, isActive: true });
    await request(system, registry, 201, 'POST', { ...publication, factorCode: 'ACTIVITY',
      methodologyType: 'ACTIVITY_BASED', currencyOrUnit: 'kWh' });
  });
  await t.test('audit inspector keeps filtered pages scoped and suppresses private snapshot fields', async () => {
    const org = await Organization.create({ name: 'Audit fixture' });
    const viewer = await account(org, 'AUDITOR_VIEWER');
    const reviewer = await account(org, 'ORG_ADMIN');
    const meta = { organizationId: org._id, actorId: reviewer.id, actorRole: 'ORG_ADMIN',
      targetCollection: 'ledger_batches', targetId: new mongoose.Types.ObjectId().toString(), ipAddress: 'private', userAgent: 'private' };
    const before = { transactionId: new mongoose.Types.ObjectId().toString(), mappedCategory: 'UNMAPPED', calculationStatus: 'NEEDS_REVIEW' };
    const after = { ...before, mappedCategory: 'PACKAGING', calculationStatus: 'CALCULATED', decisionReason: 'OTHER' };
    for (const hour of ['00:00:00.000', '23:59:59.999']) {
      await AuditLog.create({ ...meta, actionType: 'BULK_CATEGORIZE', createdAt: new Date('2026-08-01T' + hour + 'Z'),
        beforeSnapshot: [{ ...before, reviewNote: 'private' }], afterSnapshot: [{ ...after, reviewNote: 'private' }] });
    }
    await AuditLog.create({ ...meta, actionType: 'BATCH_RECALCULATED',
      beforeSnapshot: { summary: { needsReviewRows: 1 } },
      afterSnapshot: { actorName: 'private', changedRows: 1, reason: 'Refresh estimates',
        summary: { needsReviewRows: 0, totalRows: 2, spendByCurrency: ['private'] } } });
    const path = '/admin/audit-logs?';
    const query = path + 'from=2026-08-01&to=2026-08-01&actionType=BULK_CATEGORIZE&targetCollection=ledger_batches&actorId=' + reviewer.id + '&limit=1';
    const first = await request(viewer, query, 200);
    const second = await request(viewer, query + '&page=2', 200);
    assert.equal(first.meta.pagination.total, 2);
    assert.ok(first.data[0].createdAt > second.data[0].createdAt);
    assert.deepEqual(first.data[0].decisions, [{ before, after }]);
    // The concurrent last-admin test may have suspended either existing Beta administrator.
    const foreignViewer = await account(b, 'AUDITOR_VIEWER');
    const detail = '/admin/audit-logs/' + first.data[0]._id + '/decisions/' + before.transactionId;
    const scoped = detail + '?organizationId=' + org.id;
    for (const user of [viewer, reviewer]) {
      assert.deepEqual((await request(user, detail, 200)).data, { reviewNote: 'private' });
    }
    await request(foreignViewer, detail, 404);
    await request(viewer, scoped, 403);
    await request(system, detail, 404);
    assert.deepEqual((await request(system, scoped, 200)).data, { reviewNote: 'private' });
    await request(viewer, detail + '?include=beforeSnapshot', 400);
    for (const role of ['SUSTAINABILITY_ANALYST', 'TREASURY_MANAGER']) {
      await request(await account(org, role), detail, 403);
    }
    const single = await AuditLog.create({ ...meta, targetCollection: 'ledger_transactions',
      actionType: 'TRANSACTION_DEFERRED', targetId: before.transactionId,
      beforeSnapshot: { reviewNote: 'old' }, afterSnapshot: { reviewNote: 'original' } });
    const later = await AuditLog.create({ ...meta, targetCollection: 'ledger_transactions',
      actionType: 'TRANSACTION_EXCLUDED', targetId: before.transactionId, afterSnapshot: { reviewNote: '' } });
    const notePath = event => '/admin/audit-logs/' + event.id + '/decisions/' + before.transactionId;
    assert.deepEqual((await request(viewer, notePath(single), 200)).data, { reviewNote: 'original' });
    assert.deepEqual((await request(viewer, notePath(later), 200)).data, { reviewNote: null });
    assert.deepEqual((await request(foreignViewer, query, 200)).data, []);
    await request(viewer, path + 'organizationId=' + a.id, 403);
    const [run] = (await request(system, path + 'organizationId=' + org.id + '&actionType=BATCH_RECALCULATED', 200)).data;
    assert.equal(run.batch.before.needsReviewRows, 1);
    assert.equal(run.batch.after.needsReviewRows, 0);
    assert.equal(run.batch.after.reason, 'Refresh estimates');
    await request(viewer, notePath({ id: run._id }), 404);
    assert.doesNotMatch(JSON.stringify([run, first.data, second.data]), /private|reviewNote|beforeSnapshot|afterSnapshot/);
  });
  await t.test('D65-B reserved platform directories and private evidence require a system administrator', async () => {
    const owner = await account(platform, 'ORG_ADMIN');
    const viewer = await account(platform, 'AUDITOR_VIEWER');
    const member = await account(platform, 'SUSTAINABILITY_ANALYST');
    const manager = await account(platform, 'TREASURY_MANAGER');
    const userPath = '/admin/users/' + member.id;
    const batch = (await request(system, '/ledger/batches/sample', 201, 'POST',
      { reportingPeriod: '2026-Q3', currency: 'INR', excludeTax: true })).data;
    const pending = await LedgerTransaction.findOne({ batchId: batch.batchId, calculationStatus: 'NEEDS_REVIEW' });
    const txn = '/ledger/transactions/' + pending.id;
    const note = { action: 'DEFER', decisionReason: 'OTHER', reviewNote: 'Private platform explanation',
      updatedAt: pending.updatedAt };
    const preview = (await request(system, txn + '/review/preview', 200, 'POST', note)).data;
    const saved = (await request(system, txn + '/review', 200, 'PATCH', { ...note, previewId: preview.previewId })).data;
    const detail = '/admin/audit-logs/' + saved.auditId + '/decisions/' + pending.id;
    assert.equal((await request(system, detail, 200)).data.reviewNote, note.reviewNote);
    const counts = () => Promise.all([User.countDocuments(), AuditLog.countDocuments()]);
    const before = await counts();
    for (const actor of [owner, viewer, member, manager]) {
      const identity = (await request(actor, '/auth/me', 200)).data;
      assert.ok(identity.permissions.includes('reports.export'));
      for (const grant of ['users.manage', 'audit.read', 'audit.export']) assert.ok(!identity.permissions.includes(grant));
      for (const path of ['/admin/users', '/admin/audit-logs', detail, '/audit/export?format=json',
        '/admin/users?organizationId=' + a.id, '/admin/audit-logs?organizationId=' + a.id]) {
        await request(actor, path, 403);
      }
      await request(actor, '/admin/users', 403, 'POST', {
        fullName: 'Blocked User', email: 'blocked@example.org', role: 'ORG_ADMIN',
      });
      await request(actor, userPath, 403, 'PATCH', change({ status: 'SUSPENDED' }));
      await request(actor, userPath + '/reset-password', 403, 'POST', change({}));
      for (const path of [txn, '/ledger/transactions', '/ledger/review-history']) {
        const { data } = await request(actor, path, 200);
        assert.doesNotMatch(JSON.stringify(data), /Private platform explanation|reviewNote|reviewedBy|auditId|actorName/);
      }
    }
    assert.deepEqual(await counts(), before);
    assert.equal((await User.findById(member.id)).status, 'ACTIVE');
    await request(owner, '/org/reporting-settings', 200);
    await request(system, '/admin/users', 200);
    await request(system, '/admin/audit-logs?organizationId=' + a.id, 200);
    await request(system, userPath, 200, 'PATCH', change({ role: 'ORG_ADMIN' }));
    await request(member, '/admin/users', 403);
    await request(member, '/admin/audit-logs', 403);
  });
  await t.test('factor publication and lifecycle fail atomically when audit fails', async t => {
    t.mock.method(AuditLog.prototype, 'save', async () => { throw new Error('forced failure'); });
    const original = await EmissionFactor.findOne({ factorCode: 'TEST-CLOUD-V1' }).lean();
    await request(system, registry + '/' + original._id, 500, 'PATCH', disable);
    await request(system, registry, 500, 'POST', { ...publication, factorCode: 'ROLLBACK', currencyOrUnit: 'USD' });
    assert.equal(await EmissionFactor.exists({ factorCode: 'ROLLBACK' }), null);
    assert.deepEqual(await EmissionFactor.findById(original._id).lean(), original);
  });
});
