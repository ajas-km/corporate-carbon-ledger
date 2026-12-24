import { unzipSync } from 'fflate';
import { parse } from 'csv-parse/sync';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AuditLog, LedgerTransaction, OffsetProject, OffsetRetirement, Organization } from '../src/models/index.js';
import catalog from '../src/seed/offsetProjects.json' with { type: 'json' };

export async function verifyRetirements(t, { account, post, request, upload, meta, row, download }) {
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
    assert.equal(data.projectSnapshot.name, item.name);
    assert.equal(data.projectSnapshot.projectCode, item.projectCode);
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
    const auditPath = '/admin/audit-logs?actionType=OFFSET_RETIRED';
    await request(actor, auditPath, 403);
    assert.deepEqual((await request(foreign, auditPath, 200)).data, []);
    const [event] = (await request(auditor, auditPath, 200)).data;
    assert.equal(event._id, evidence.auditId);
    assert.equal(event.actorId, actor.id);
    assert.equal(event.treasury.simulated, true);
    assert.equal(event.treasury.projectCode, receipt.projectSnapshot.projectCode);
    assert.equal(event.treasury.certificateSerial, receipt.certificateSerial);
    assert.equal(event.treasury.retirementCode, receipt.retirementCode);
    assert.deepEqual(event.treasury.before, { availableTonnes: 3200, spentAmount: 0,
      remainingAmount: 1500000, remainingFootprint: 420.5 });
    assert.deepEqual(event.treasury.after, { availableTonnes: 3150, spentAmount: 57500,
      remainingAmount: 1442500, remainingFootprint: 370.5 });
    assert.doesNotMatch(JSON.stringify(event), /Snapshot":\{|beneficiaryName|retirementReason|requestDigest|requestId|ipAddress|userAgent/);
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
      { beneficiaryName: ' X ' }, { beneficiaryName: 'x'.repeat(161) }, { tonnesToRetire: 1_000_000.01 },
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

  await t.test('TC-07 · execute 100 tonnes, reconcile reports, preserve gross and flag a later correction', async () => {
    const { org, actor } = await fixture(1500000, 'ORG_ADMIN');
    const item = await project();
    const read = async path => (await request(actor, path, 200)).data;
    const period = '?reportingPeriod=2026-Q3';
    const overview = '/analytics/overview' + period;
    const preview = '/analytics/export/preview' + period;
    const file = (format, filter = '') => download(actor, '/analytics/export' + period + '&format=' + format + filter);
    const csv = bytes => parse(bytes, { columns: true, bom: true });
    const initial = JSON.parse(await file('json'));
    assert.equal(initial.metrics.grossEstimatedEmissionsTonnesCo2e, 420.5);
    assert.equal(initial.metrics.offsetCoveragePercent, 0);
    assert.equal((await read('/analytics/export/preview?reportingPeriod=2026-09')).metrics.offsetCoveragePercent, null);
    const { data: receipt } = await post(actor, endpoint, await confirmation(actor, item, 100));
    const data = await read(overview);
    assert.deepEqual(data.emissions, { grossEstimatedTonnesCo2e: 420.5, retiredOffsetsTonnesCo2e: 100,
      remainingUnoffsetTonnesCo2e: 320.5, offsetCoveragePercent: 23.78 });
    assert.equal(data.greenTreasury.remainingBudget, 1385000);
    assert.deepEqual((await read('/analytics/overview')).emissions, data.emissions);
    assert.equal((await read('/analytics/overview?reportingPeriod=2026-09')).emissions.retiredOffsetsTonnesCo2e, 0);
    await item.updateOne({ projectCode: 'EDITED-CODE', pricePerTonne: 2000, isActive: false });
    const report = JSON.parse(await file('json'));
    assert.deepEqual(report.metrics, (await read(preview)).metrics);
    assert.equal(report.exportSchemaVersion, '1.3.0');
    assert.equal(report.metrics.offsetCoveragePercent, data.emissions.offsetCoveragePercent);
    assert.equal((await read('/analytics/export/preview')).metrics.offsetCoveragePercent, 23.78);
    assert.deepEqual(report.transactions, initial.transactions);
    assert.deepEqual(report.vendorHotspots, initial.vendorHotspots);
    assert.deepEqual(report.categoryHotspots, initial.categoryHotspots);
    assert.equal(report.metrics.remainingUnoffsetFootprintTonnesCo2e, 320.5);
    assert.equal(report.metrics.greenTreasuryBudgetRemaining, 1385000);
    assert.equal(report.metrics.budgetCurrency, 'INR');
    const audit = JSON.parse(await download(actor, '/audit/export?format=json'));
    assert.deepEqual(audit.retirements, report.retirements);
    assert.deepEqual(audit.metrics, report.metrics);
    const zip = unzipSync(await file('zip'));
    const [direct] = csv(await file('csv'));
    for (const summary of [direct, csv(zip['summary.csv'])[0]]) {
      assert.equal(+summary.grossEstimatedEmissionsTonnesCo2e, 420.5);
      assert.equal(+summary.retiredOffsetsTonnesCo2e, 100);
      assert.equal(summary.offsetCoveragePercent, '23.78');
      assert.equal(+summary.remainingUnoffsetFootprintTonnesCo2e, 320.5);
      assert.equal(+summary.greenTreasuryBudgetRemaining, 1385000);
    }
    for (const r of [report.retirements[0], JSON.parse(direct.retirementCertificates)[0], csv(zip['retirements.csv'])[0]]) {
      assert.equal(r.certificateSerial, receipt.certificateSerial);
      assert.equal(r.projectCode, item.projectCode);
      assert.equal(r.registry, item.registry);
      assert.equal(+r.pricePerTonneSnapshot, 1150);
      assert.equal(String(r.simulated), 'true');
      assert.equal(r.offsetProviderMode, 'LOCAL_MOCK');
    }
    for (const filter of ['&vendorKey=packaging', '&category=PACKAGING']) {
      const filtered = JSON.parse(await file('json', filter));
      assert.equal(filtered.metrics.totalTransactions, 1);
      assert.equal(filtered.metrics.greenTreasuryBudgetRemaining, null);
      assert.equal(filtered.metrics.retiredOffsetsTonnesCo2e, null);
      assert.equal(filtered.metrics.offsetCoveragePercent, null);
      assert.equal(csv(await file('csv', filter))[0].offsetCoveragePercent, '');
      assert.equal(csv(unzipSync(await file('zip', filter))['summary.csv'])[0].offsetCoveragePercent, '');
      assert.equal(filtered.metrics.remainingUnoffsetFootprintTonnesCo2e, null);
      assert.deepEqual(filtered.retirements, []);
      assert.deepEqual(filtered.excessPeriods, []);
    }
    const txn = await LedgerTransaction.findOne({ organizationId: org.id });
    const path = '/ledger/transactions/' + txn.id + '/review';
    const decision = { action: 'EXCLUDE', updatedAt: txn.updatedAt, decisionReason: 'ACCOUNTING_CORRECTION' };
    const impact = await post(actor, path + '/preview', decision, 200);
    await request(actor, path, 200, 'PATCH', { ...decision, previewId: impact.data.previewId });
    const corrected = await read(overview);
    assert.equal(corrected.emissions.remainingUnoffsetTonnesCo2e, 0);
    assert.deepEqual(corrected.excessPeriods, [{ reportingPeriod: '2026-Q3', excessTonnes: 100 }]);
    const revised = JSON.parse(await file('json'));
    assert.equal(corrected.emissions.offsetCoveragePercent, null);
    assert.equal(revised.metrics.offsetCoveragePercent, null);
    assert.equal((await read(preview)).metrics.offsetCoveragePercent, null);
    assert.deepEqual(revised.retirements, report.retirements);
    assert.deepEqual(revised.excessPeriods, corrected.excessPeriods);
    assert.match(csv(await file('csv'))[0].disclosures, /exceed current gross by 100/);
    assert.match(csv(unzipSync(await file('zip'))['methodology.csv'])[0].disclosures, /exceed current gross by 100/);
    assert.deepEqual((await read(preview + '&vendorKey=packaging')).excessPeriods, []);
  });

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
