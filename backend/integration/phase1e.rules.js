import assert from 'node:assert/strict';
import { AuditLog, CategoryMappingRule, LedgerTransaction } from '../src/models/index.js';
import { classifyRows } from '../src/services/classification.js';

const path = '/admin/mapping-rules';
const logs = '/admin/audit-logs?targetCollection=category_mapping_rules';
const confirmation = { reason: 'Review local mapping priority', confirmed: true };
const baseline = { ...confirmation, ruleName: 'Pilot supply mapping', priority: 5,
  keywordsOrPattern: ['pilot supply'], targetCategory: 'PACKAGING' };

export async function verifyRules(t, { request, admin, other, system, finance, analyst, auditor, meta, show = false }) {
  const report = (...args) => { if (show) console.log('Rules |', ...args); };
  const publish = async (actor, body, status = 201) => request(actor, path, status, 'POST', body);
  const patch = (actor, id, changes, status = 200) =>
    request(actor, path + '/' + id, status, 'PATCH', { ...confirmation, ...changes });
  const list = async (actor, query = '') => (await request(actor, path + query, 200)).data;
  const history = async actor => (await request(actor, logs, 200)).data;

  await t.test('TC-14 API validation, merged PATCH and RE2 evaluation of a persisted rule', async () => {
    const pattern = { ...baseline, ruleName: 'RE2 fixture', matchField: 'DESCRIPTION', patternType: 'REGEX' };
    const count = await CategoryMappingRule.countDocuments();
    for (const invalid of ['(a)\\1', 'x'.repeat(121), '[']) {
      const res = await publish(admin, { ...pattern, keywordsOrPattern: ['valid', invalid] }, 400);
      assert.equal(res.error.code, 'VALIDATION_ERROR');
    }
    assert.equal(await CategoryMappingRule.countDocuments(), count);
    assert.equal((await history(admin)).length, 0);
    report('TC-14 backreference, overlength and invalid pattern rejected | 400 VALIDATION_ERROR | no writes');
    const { data } = await publish(admin, { ...pattern, keywordsOrPattern: ['(a+)+$'] });
    const stored = await CategoryMappingRule.findById(data.id).lean();
    const input = { vendorName: 'Fixture', accountCode: '', description: 'a'.repeat(100 * 1024 - 1) + '!' };
    const start = performance.now();
    const [result] = classifyRows([input], [stored]);
    const elapsed = performance.now() - start;
    assert.equal(result.classification.outcome, 'NO_MATCH');
    assert.equal(classifyRows([{ ...input, description: 'aaa' }], [stored])[0].classification.outcome, 'MATCHED');
    t.diagnostic('TC-14 persisted rule, 100 KiB including compilation: ' + elapsed.toFixed(2) + ' ms');
    report('TC-14 nested repetition accepted | 201 | 100 KiB evaluated in', elapsed.toFixed(2), 'ms');
    assert.ok(elapsed < 50);
    await patch(admin, data.id, { ruleVersion: 0, keywordsOrPattern: ['(a)\\1'] }, 400);
    await patch(admin, data.id, { ruleVersion: 0, isActive: false });
  });

  await t.test('rule authorization, validation and immutable scope', async () => {
    await request(null, path, 401);
    for (const actor of [finance, auditor, analyst]) {
      await request(actor, path, 403);
      await publish(actor, baseline, 403);
      await patch(actor, admin.id, { ruleVersion: 0, priority: 1 }, 403);
    }
    for (const actor of [system, admin]) {
      await request(actor, path + '?organizationId=' + other.id, 403);
      await publish(actor, { ...baseline, organizationId: null }, 403);
    }
    await request(system, path + '?scope=ORGANIZATION', 403);
    for (const fields of [{ reason: ' ' }, { confirmed: false }, { ruleName: ' ' }, { priority: 0 },
      { priority: 10001 }, { priority: 1.2 }, { confidenceScore: 1.1 }, { keywordsOrPattern: [] },
      { keywordsOrPattern: ['!!!'] }, { keywordsOrPattern: Array(51).fill('name') }, { scope: 'GLOBAL' },
      { patternType: 'EXACT_CODE' }, { targetCategory: 'UNMAPPED' }, { ruleKind: 'EXCLUSION' },
      { exclusionReason: 'TAX_OR_DUTY' }, { targetCategory: undefined }]) {
      await publish(admin, { ...baseline, ...fields }, 400);
    }
    for (const token of ['0.74999999999999999', '1e-999']) {
      await publish(admin, JSON.stringify({ ...baseline, confidenceScore: 0.9 }).replace('0.9', token), 400);
    }
    report('Unauthorized roles and scope overrides rejected | 403');
  });

  await t.test('rule order, tenant isolation, deactivation, exclusion and audit snapshots', async () => {
    const global = (await publish(system, baseline)).data;
    const local = (await publish(admin, { ...baseline, ruleName: 'Local pilot supply', targetCategory: 'BUSINESS_TRAVEL' })).data;
    assert.equal(global.scope, 'GLOBAL');
    assert.equal(local.scope, 'ORGANIZATION');
    assert.equal(local.ruleVersion, 0);
    assert.ok(Number.isFinite(Date.parse(local.effectiveAt)));
    const ordered = await list(admin, '?ruleKind=CATEGORY&isActive=true&limit=2');
    assert.deepEqual(ordered.map(r => [r.id, r.editable]), [[local.id, true], [global.id, false]]);
    assert.equal((await list(admin))[0].ruleKind, 'EXCLUSION');
    for (const actor of [other, system]) {
      assert.ok(!(await list(actor)).some(r => r.id === local.id));
      await patch(actor, local.id, { priority: 2, ruleVersion: 0 }, 404);
    }
    await patch(admin, global.id, { priority: 2, ruleVersion: 0 }, 404);
    await patch(admin, local.id, { ruleVersion: 0 }, 400);
    await patch(admin, local.id, { priority: 1 }, 400);
    await patch(admin, local.id, { ruleVersion: 0, ruleKind: 'EXCLUSION' }, 400);
    await patch(admin, local.id, { ruleVersion: 0, patternType: 'EXACT_CODE' }, 400);
    report('Foreign and global edit attempts | 404 | equal priority lists local first');

    async function upload(actor, tag, expected, accountCode = '') {
      const rows = [{ txnDate: '2026-07-12', vendorName: 'Pilot Supply', rawAmount: 100, accountCode,
        externalTxnId: 'rule-' + tag }];
      const { data } = await request(actor, '/ledger/batches/upload', 201, 'POST', { ...meta, rows });
      const saved = await LedgerTransaction.findOne({ batchId: data.batchId }).lean();
      const actual = saved.isExcluded ? saved.exclusionReason : saved.mappedCategory;
      report(tag, actual);
      assert.equal(actual, expected);
      return saved;
    }
    const first = await upload(admin, 'local-tie', 'BUSINESS_TRAVEL');
    assert.equal(String(first.classification.ruleId), local.id);
    assert.equal(first.classification.scope, 'ORGANIZATION');
    assert.equal(first.classification.ruleVersion, 0);
    assert.equal((await upload(other, 'other-organization', 'PACKAGING')).classification.scope, 'GLOBAL');
    await patch(admin, local.id, { ruleVersion: 0, priority: 6 });
    await upload(admin, 'lower-precedence', 'PACKAGING');
    await patch(admin, local.id, { ruleVersion: 1, priority: 4 });
    assert.equal((await upload(admin, 'higher-precedence', 'BUSINESS_TRAVEL')).classification.ruleVersion, 2);
    await patch(admin, local.id, { ruleVersion: 2, isActive: false });
    await upload(admin, 'disabled', 'PACKAGING');
    await patch(admin, local.id, { ruleVersion: 3, isActive: false });
    const stale = await patch(admin, local.id, { ruleVersion: 2, priority: 1 }, 409);
    assert.equal(stale.error.code, 'STALE_RULE');
    assert.ok((await list(admin, '?scope=ORGANIZATION&isActive=false')).some(r => r.id === local.id));
    const converted = (await patch(admin, local.id, { ruleVersion: 3, isActive: true, ruleKind: 'EXCLUSION',
      matchField: 'ACCOUNT_CODE', patternType: 'EXACT_CODE', keywordsOrPattern: ['DEMO-8'],
      exclusionReason: 'TAX_OR_DUTY' })).data;
    assert.equal(converted.targetCategory, undefined);
    await patch(admin, local.id, { ruleVersion: 4, matchField: 'DESCRIPTION' }, 400);
    const excluded = await upload(admin, 'exact-code', 'TAX_OR_DUTY', 'demo-8');
    assert.deepEqual(excluded.classification, {
      outcome: 'EXCLUDED', ruleId: first.classification.ruleId, ruleName: converted.ruleName,
      ruleVersion: 4, scope: 'ORGANIZATION', priority: 4, field: 'ACCOUNT_CODE', patternType: 'EXACT_CODE',
    });
    await upload(other, 'other-with-code', 'PACKAGING', 'demo-8');
    await patch(system, global.id, { ruleVersion: 0, priority: 1 });
    await upload(admin, 'exclusion-before-category', 'TAX_OR_DUTY', 'DEMO-8');
    assert.deepEqual(await LedgerTransaction.findById(first._id).lean(), first);
    const entries = (await history(admin)).filter(e => e.targetId === local.id);
    assert.equal(entries.length, 5);
    const change = entries.find(e => e.rule.after.ruleVersion === 4);
    assert.equal(change.actorId, admin.id);
    assert.equal(change.rule.reason, confirmation.reason);
    assert.equal(change.rule.after.effectiveAt, converted.effectiveAt);
    assert.equal(change.rule.before.targetCategory, 'BUSINESS_TRAVEL');
    assert.equal(change.rule.after.exclusionReason, 'TAX_OR_DUTY');
    assert.deepEqual(change.rule.after.keywordsOrPattern, ['DEMO-8']);
    assert.equal(change.rule.after.targetCategory, undefined);
    assert.equal(entries.find(e => e.actionType === 'RULE_CREATED').rule.before, null);
    assert.equal((await history(other)).length, 0);
    const platform = await history(system);
    assert.equal(platform.length, 2);
    assert.ok(platform.every(e => e.targetId === global.id && e.rule.after.scope === 'GLOBAL'));
    report('Stale edit 409 | saved row unchanged | local rule events 5 | global events 2 | other organization events 0');
  });

  await t.test('concurrent rule changes and failed audit rollback', async t => {
    const { data } = await publish(admin, { ...baseline, keywordsOrPattern: ['(a)\\1'] });
    await patch(admin, data.id, { ruleVersion: 0, patternType: 'REGEX' }, 400);
    const race = await Promise.all([8, 9].map(priority => patch(admin, data.id, { priority, ruleVersion: 0 }, null)));
    assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
    const before = await CategoryMappingRule.findById(data.id).lean();
    const count = await CategoryMappingRule.countDocuments();
    t.mock.method(AuditLog.prototype, 'save', async () => { throw new Error('forced failure'); });
    await patch(admin, data.id, { ruleVersion: 1, priority: 10 }, 500);
    await publish(admin, baseline, 500);
    assert.deepEqual(await CategoryMappingRule.findById(data.id).lean(), before);
    assert.equal(await CategoryMappingRule.countDocuments(), count);
    report('Concurrent saves 200 and 409 | forced audit failures rolled back both writes');
  });
}
