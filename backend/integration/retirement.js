import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AuditLog, LedgerTransaction, OffsetProject, OffsetRetirement, Organization } from '../src/models/index.js';
import catalog from '../src/seed/offsetProjects.json' with { type: 'json' };

export async function verifyRetirements(t, { account, post, request, upload, meta, row }) {
  const endpoint = '/treasury/retirements';
  async function fixture(budget = 1500000, role = 'TREASURY_MANAGER') {
    const org = await Organization.create({ name: 'Simulation', greenTreasuryBudget: {
      allocatedAmount: budget, currency: 'INR', fiscalYear: 'FY2026-27',
    } });
    const actor = await account(org, role);
    await post(actor, upload, { ...meta, rows: [{ ...row, vendorName: 'Packaging', rawAmount: 1682000 }] });
    return { org, actor };
  }
  const project = (stock = 3200) => OffsetProject.create({
    ...catalog[0], projectCode: randomUUID(), totalIssuedTonnes: stock, availableTonnes: stock,
  });
  async function confirmation(actor, item, tonnesToRetire = 50) {
    const input = { projectId: item.id, reportingPeriod: '2026-Q3', tonnesToRetire };
    const { data } = await post(actor, '/treasury/quotes', input, 200);
    return { ...input, previewId: data.previewId, requestId: randomUUID(), confirmed: true };
  }
  const send = (actor, payload) => post(actor, endpoint, payload, null);
  const stock = async item => (await OffsetProject.findById(item.id)).availableTonnes;
  const spent = async org => (await Organization.findById(org.id)).greenTreasuryBudget.spentAmount;
  const count = org => OffsetRetirement.countDocuments({ organizationId: org.id });
  const events = org => AuditLog.find({ organizationId: org.id, actionType: 'OFFSET_RETIRED' }).lean();

  await t.test('TC-06 · concurrent identical requests produce one immutable simulated receipt and audit', async () => {
    const { org, actor } = await fixture();
    const item = await project();
    const body = await confirmation(actor, item);
    const results = await Promise.all([send(actor, body), send(actor, body)]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 201]);
    const receipt = results[0].data;
    assert.deepEqual(receipt, results[1].data);
    assert.equal(receipt.totalCost, 57500);
    assert.equal(receipt.beneficiaryName, org.name);
    assert.equal(receipt.projectSnapshot.name, item.name);
    assert.equal(receipt.fiscalYear, 'FY2026-27');
    assert.equal(receipt.offsetProviderMode, 'LOCAL_MOCK');
    assert.match(receipt.certificateSerial, /^CERT-VERRA_VCS-/);
    assert.match(receipt.retirementCode, /^RET-/);
    assert.equal(await stock(item), 3150);
    assert.equal(await spent(org), 57500);
    assert.equal(await count(org), 1);
    const logs = await events(org);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].targetId, receipt.retirementId);
    assert.equal(String(logs[0].actorId), actor.id);
    assert.equal(logs[0].beforeSnapshot.spentAmount, 0);
    assert.equal(logs[0].afterSnapshot.availableTonnes, 3150);
    const overview = (await request(actor, '/analytics/overview?reportingPeriod=2026-Q3', 200)).data;
    assert.equal(overview.emissions.grossEstimatedTonnesCo2e, 420.5);
    assert.equal(overview.emissions.remainingUnoffsetTonnesCo2e, 370.5);
    await item.updateOne({ name: 'Changed catalog name', isActive: false });
    assert.deepEqual((await post(actor, endpoint, body, 200)).data, receipt);
    await post(actor, endpoint, { ...body, retirementReason: 'Changed' }, 409);
    await post(actor, endpoint, { ...body, requestId: randomUUID() }, 422);
    const history = (await request(actor, endpoint + '?projectId=' + item.id, 200)).data;
    assert.deepEqual(history.records, [receipt]);
    assert.equal(history.projects[0].name, 'Sundarbans & Coastal Mangrove Restoration');
    assert.doesNotMatch(JSON.stringify(history), /requestDigest|requestId|actorId|auditId/);
    const auditor = await account(org, 'AUDITOR_VIEWER');
    const evidence = (await request(auditor, endpoint + '?reportingPeriod=2026-Q3', 200)).data.records[0];
    assert.equal(evidence.actorId, actor.id);
    assert.equal(evidence.auditId, String(logs[0]._id));
    const foreign = await account(await Organization.create({ name: 'Other org' }), 'ORG_ADMIN');
    assert.deepEqual((await request(foreign, endpoint, 200)).data, { records: [], projects: [], periods: [] });
    await request(foreign, endpoint + '?organizationId=' + org.id, 403);
    for (const invalid of ['page=0', 'limit=101', 'projectId=bad', 'reportingPeriod=latest']) {
      await request(actor, endpoint + '?' + invalid, 400);
    }
    assert.equal((await request(actor, endpoint + '?reportingPeriod=2026-09', 200)).meta.pagination.total, 0);
  });

  await t.test('D45 · authorization, stale terms, strict confirmation and forced audit rollback', async t => {
    const { org, actor } = await fixture(1500000, 'ORG_ADMIN');
    const item = await project();
    const body = await confirmation(actor, item);
    await post(null, endpoint, body, 401);
    for (const role of ['AUDITOR_VIEWER', 'SUSTAINABILITY_ANALYST']) {
      await post(await account(org, role), endpoint, body, 403);
    }
    await post(actor, endpoint, { ...body, organizationId: org.id }, 403);
    for (const change of [{ confirmed: false }, { previewId: undefined }, { requestId: 'bad' },
      { totalCost: 1 }, { tonnesToRetire: 0.001 }, { reportingPeriod: 'latest' }]) {
      await post(actor, endpoint, { ...body, ...change }, 400);
    }
    await item.updateOne({ pricePerTonne: 1200 });
    assert.equal((await post(actor, endpoint, body, 409)).error.code, 'STALE_QUOTE');
    await item.updateOne({ currency: 'USD' });
    assert.equal((await post(actor, endpoint, body, 422)).error.code, 'CURRENCY_MISMATCH');
    await item.updateOne({ currency: 'INR' });
    const fresh = await confirmation(actor, item);
    t.mock.method(AuditLog.prototype, 'save', async () => { throw Error('forced rollback'); });
    await post(actor, endpoint, fresh, 500);
    assert.equal(await stock(item), 3200);
    assert.equal(await spent(org), 0);
    assert.equal(await count(org), 0);
    assert.equal((await events(org)).length, 0);
  });

  await t.test('TC-15 · reject 50 when 20.5 remains and allow the exact remainder', async () => {
    const { org, actor } = await fixture();
    const item = await project();
    await post(actor, endpoint, await confirmation(actor, item, 400));
    const failure = await post(actor, endpoint, await confirmation(actor, item), 422);
    assert.equal(failure.error.code, 'OFFSET_EXCEEDS_FOOTPRINT');
    assert.equal(await stock(item), 2800);
    assert.equal(await spent(org), 460000);
    await post(actor, endpoint, await confirmation(actor, item, 20.5));
    assert.equal(await stock(item), 2779.5);
    assert.equal(await count(org), 2);
    const first = await request(actor, endpoint + '?page=1&limit=1', 200);
    const last = await request(actor, endpoint + '?page=2&limit=1', 200);
    assert.equal(first.meta.pagination.totalPages, 2);
    assert.equal(first.data.records[0].tonnesRetired, 20.5);
    assert.equal(last.data.records[0].tonnesRetired, 400);
  });

  for (const [code, quantity] of [['INSUFFICIENT_INVENTORY', 10], ['INSUFFICIENT_BUDGET', 10],
    ['OFFSET_EXCEEDS_FOOTPRINT', 300]]) {
    await t.test('TC-05/16 · concurrent submissions · ' + code, async () => {
      const shared = code === 'INSUFFICIENT_INVENTORY';
      const a = await fixture(code === 'INSUFFICIENT_BUDGET' ? 11500 : 1500000);
      const b = shared ? await fixture() : a;
      const first = await project(shared ? 10 : 3200);
      const second = shared ? first : await project();
      const left = await confirmation(a.actor, first, quantity);
      const right = await confirmation(b.actor, second, quantity);
      const results = await Promise.all([send(a.actor, left), send(b.actor, right)]);
      assert.deepEqual(results.map(r => r.status).sort(), [201, 422]);
      assert.equal(results.find(r => r.error).error.code, code);
      assert.equal(await spent(a.org) + (shared ? await spent(b.org) : 0), quantity * 1150);
      assert.equal(await stock(first) + (shared ? 0 : await stock(second)), shared ? 0 : 6400 - quantity);
      assert.equal(await count(a.org) + (shared ? await count(b.org) : 0), 1);
    });
  }

  await t.test('D48 · concurrent ledger exclusion and retirement serialize without losing the correction', async () => {
    const { org, actor } = await fixture();
    const item = await project();
    const body = await confirmation(actor, item);
    const txn = await LedgerTransaction.findOne({ organizationId: org.id });
    const path = '/ledger/transactions/' + txn.id + '/review';
    const decision = { action: 'EXCLUDE', updatedAt: txn.updatedAt, decisionReason: 'INVOICE_VERIFIED' };
    const { data } = await post(actor, path + '/preview', decision, 200);
    const [result] = await Promise.all([send(actor, body),
      request(actor, path, 200, 'PATCH', { ...decision, previewId: data.previewId })]);
    assert.ok([201, 422].includes(result.status));
    if (result.status === 422) assert.equal(result.error.code, 'OFFSET_EXCEEDS_FOOTPRINT');
    assert.equal(await count(org), result.status === 201 ? 1 : 0);
    assert.equal((await LedgerTransaction.findById(txn.id)).isExcluded, true);
    await post(actor, endpoint, await confirmation(actor, item, 1), 422);
  });
}
