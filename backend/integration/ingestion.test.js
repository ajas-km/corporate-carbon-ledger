import { verifyProjects } from './phase1e.projects.js';
import { verifyRules } from './phase1e.rules.js';
import { verifyRetirements } from './retirement.js';
import projects from '../src/seed/offsetProjects.json' with { type: 'json' };
import { unzipSync } from 'fflate';
import { parse } from 'csv-parse/sync';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { authConfig } from '../src/config/auth.js';
import { sessionCookies } from '../src/middleware/session.js';
import factors from '../src/seed/emissionFactors.json' with { type: 'json' };
import { rules } from '../src/seed/rules.js';
import * as models from '../src/models/index.js';

const { Organization, User, LedgerBatch, LedgerTransaction, AuditLog, EmissionFactor } = models;

test('Phase 1B ledger integration and atomic persistence', async t => {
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
    return { ...json, status: response.status };
  }
  async function download(actor, path) {
    const response = await fetch(base + path, { headers: { cookie: actor.cookie } });
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-disposition'), /^attachment/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return Buffer.from(await response.arrayBuffer());
  }
  const a = await Organization.create({ name: 'Alpha' });
  const b = await Organization.create({ name: 'Beta' });
  const platform = await Organization.create({ name: 'Platform', isPlatformOrg: true });
  const admin = await account(a, 'ORG_ADMIN');
  const other = await account(b, 'ORG_ADMIN');
  const system = await account(platform, 'SYSTEM_ADMIN');
  const finance = await account(a, 'TREASURY_MANAGER');
  const analyst = await account(a, 'SUSTAINABILITY_ANALYST');
  const auditor = await account(a, 'AUDITOR_VIEWER');
  await models.CategoryMappingRule.insertMany(rules);
  await EmissionFactor.insertMany(factors.map(f => ({ ...f, effectiveFrom: new Date('2026-01-01') })));
  const sample = '/ledger/batches/sample';
  const upload = '/ledger/batches/upload';
  const restricted = value => assert.doesNotMatch(JSON.stringify(value),
    /"(?:reviewNote|reviewedBy|actorName|actorId|actorRole|auditId|recalculationReason)":/);
  const meta = { reportingPeriod: '2026-Q3', currency: 'INR', excludeTax: true };
  const row = { txnDate: '2026-07-12', vendorName: 'Freight', rawAmount: 100 };
  const post = (actor, path, body, status = 201) => request(actor, path, status, 'POST', body);
  async function file(bytes, filename, status, actor = admin, reportingPeriod = meta.reportingPeriod) {
    const body = new FormData();
    body.set('file', new Blob([bytes]), filename);
    for (const [key, value] of Object.entries({ ...meta, reportingPeriod })) body.set(key, String(value));
    const res = await fetch(base + upload, { method: 'POST', body,
      headers: { origin: config.origins[0], cookie: actor.cookie } });
    const json = await res.json();
    assert.equal(res.status, status, json.error?.code);
    return json;
  }

  const ruleFixture = { request, admin, other, system, finance, analyst, auditor, meta };
  const projectFixture = { account, request, post, upload, meta, row, system, admin, finance, analyst, auditor };
  if (process.argv.includes('--preview-projects')) return verifyProjects(t, { ...projectFixture, show: true });
  if (process.argv.includes('--preview-rules')) return verifyRules(t, { ...ruleFixture, show: true });

  if (process.argv.includes('--preview-factors')) {
    const { verifyFactors } = await import('./phase1e.factors.js');
    const rate = Number(process.argv.find(arg => arg.startsWith('--rate='))?.slice(7) ?? '0.35');
    assert.ok(Number.isFinite(rate) && rate >= 0 && rate < 2 ** 46, 'Provide a nonnegative preview rate below 2^46.');
    await verifyFactors({ request, system, admin, rate, show: true });
    return;
  }

  const treasury = process.argv.includes('--benchmark-1d');
  if (treasury || process.argv.includes('--benchmark-1c')) {
    const { benchmark } = await import('./phase1c.performance.js');
    await benchmark(t, { treasury, file, owner: admin, reader: auditor, request, download });
    return;
  }

  await t.test('TC-03 sample, audit, snapshots and tenant boundaries', async () => {
    await post(null, sample, meta, 401);
    await post(auditor, upload, { ...meta, rows: [row] }, 403);
    await post(auditor, sample, meta, 403);
    const { data } = await post(admin, sample, meta);
    const { summary: s } = data;
    assert.equal(data.status, 'PARTIAL_REVIEW');
    assert.deepEqual([s.totalRows, s.calculatedRows, s.excludedRows, s.needsReviewRows], [7, 5, 1, 1]);
    assert.deepEqual([s.grossSpendAmount, s.eligibleSpendAmount, s.calculatedSpendAmount], [2403600, 1722050, 1541650]);
    assert.equal(s.estimatedEmissionsKgCo2e, 836169.5);
    assert.equal(s.estimatedEmissionsTonnesCo2e, 836.1695);
    assert.equal(s.spendByCurrency[0].coveragePercent, 89.52);
    const rows = await LedgerTransaction.find({ batchId: data.batchId }).sort({ rowNumber: 1 }).lean();
    assert.equal(rows.length, 7);
    // Independent expected values from Appendix A.3, in source file order.
    const expected = [
      ['FREIGHT_LOGISTICS', 205000, 0.42, 86100],
      ['RAW_MATERIALS_METALS', 984000, 0.68, 669120],
      ['PACKAGING', 147600, 0.25, 36900],
      ['CLOUD_IT_SERVICES', 114800, 0.14, 16072],
      ['TAX_OR_DUTY', 0, undefined, 0],
      ['LOW_CONFIDENCE', 180400, undefined, 0],
      ['BUSINESS_TRAVEL', 90250, 0.31, 27977.5],
    ];
    for (const [i, txn] of rows.entries()) {
      const [outcome, cleaned, factor, kg] = expected[i];
      assert.equal(txn.externalTxnId, 'INV-' + (1001 + i));
      assert.equal(txn.calculationStatus, i === 4 ? 'EXCLUDED' : i === 5 ? 'NEEDS_REVIEW' : 'CALCULATED');
      assert.equal(txn.isExcluded ? txn.exclusionReason : txn.reviewReason !== 'NONE' ?
        txn.reviewReason : txn.mappedCategory, outcome);
      assert.equal(txn.cleanedAmount, cleaned);
      assert.equal(txn.emissionFactorSnapshot?.valueKgCo2ePerUnit, factor);
      assert.equal(txn.estimatedEmissionsKgCo2e, kg);
      assert.equal(txn.estimatedEmissionsTonnesCo2e, kg / 1000);
    }
    assert.equal(rows[0].emissionFactorSnapshot.valueKgCo2ePerUnit, 0.42);
    assert.equal(rows[0].classification.score, 0.92);
    assert.equal(rows[5].classification.outcome, 'NO_MATCH');
    const event = await AuditLog.findOne({ targetId: data.batchId, actionType: 'BATCH_UPLOADED' });
    assert.equal(String(event.actorId), admin.id);
    await request(other, '/ledger/batches/' + data.batchId, 404);
    await request(other, '/ledger/transactions/' + rows[0]._id, 404);
    await request(auditor, '/ledger/batches/' + data.batchId, 200);
    const replay = (await post(analyst, sample, meta)).data;
    assert.notEqual(replay.batchCode, data.batchCode);
    assert.equal(replay.summary.duplicateRows, 7);
    assert.equal(replay.summary.estimatedEmissionsTonnesCo2e, 0);
    assert.equal(replay.summary.spendByCurrency[0].coveragePercent, null);
    t.diagnostic('836.1695 tCO2e, 89.52% coverage. Replay: 7 duplicates, zero additional emissions, coverage N/A.');
  });

  await t.test('Step 7 scoped pages, filters, uploader and saved transaction evidence', async () => {
    const batches = '/ledger/batches';
    const txns = '/ledger/transactions';
    const read = async path => (await request(auditor, path, 200)).data;
    const history = await request(auditor, batches + '?limit=1&status=PARTIAL_REVIEW&reportingPeriod=2026-Q3', 200);
    assert.equal(history.meta.pagination.total, 1);
    const batch = history.data[0];
    assert.equal(batch.uploaderName, 'Demo User');
    assert.equal((await read(batches + '/' + batch._id)).summary.estimatedEmissionsTonnesCo2e, 836.1695);
    const path = txns + '?batchId=' + batch._id;
    const second = await request(auditor, path + '&limit=2&page=2', 200);
    assert.deepEqual(second.data.map(r => r.rowNumber), [3, 4]);
    assert.equal(second.meta.pagination.totalPages, 4);
    assert.equal((await read(path + '&calculationStatus=EXCLUDED'))[0].exclusionReason, 'TAX_OR_DUTY');
    assert.equal((await read(path + '&calculationStatus=NEEDS_REVIEW'))[0].externalTxnId, 'INV-1006');
    const found = await read(path + '&vendor=fasttrack&search=INV-1001&mappedCategory=FREIGHT_LOGISTICS&currency=INR');
    assert.equal(found.length, 1);
    const detail = await read(txns + '/' + found[0]._id);
    assert.equal(detail.batch.batchCode, batch.batchCode);
    assert.equal(detail.batch.excludeTax, true);
    assert.equal(detail.emissionFactorSnapshot.valueKgCo2ePerUnit, 0.42);
    assert.equal(detail.classification.score, 0.92);
    assert.deepEqual(await read(path + '&search=.*'), []);
    assert.deepEqual(await read(path + '&currency=USD'), []);
    for (const url of [batches, txns, path]) {
      assert.deepEqual((await request(other, url, 200)).data, []);
      await request(null, url, 401);
    }
    for (const query of ['search[x]=1', 'limit=101', 'page=0', 'vendor=a&vendor=b', 'batchId=bad',
      'calculationStatus=UNKNOWN', 'mappedCategory=bad', 'reportingPeriod=2026-Q5']) {
      await request(admin, txns + '?' + query, 400);
    }
    await request(other, txns + '?organizationId=' + a.id, 403);
    await request(admin, batches + '?status=UNKNOWN', 400);
  });

  await t.test('TC-11 ingestion and TC-13 whole-word category matching', async () => {
    const rows = ['environment compliance fee', 'protective mailers', 'courier'].map((description, i) => ({
      ...row, vendorName: 'Demo', description, rawAmount: i === 2 ? -5000 : 100,
    }));
    const { data } = await post(admin, upload, { ...meta, rows });
    const [fee, mailers, credit] = await LedgerTransaction.find({ batchId: data.batchId }).sort({ rowNumber: 1 }).lean();
    assert.equal(fee.mappedCategory, 'UNMAPPED');
    assert.equal(fee.reviewReason, 'LOW_CONFIDENCE');
    assert.equal(mailers.mappedCategory, 'PACKAGING');
    assert.equal(mailers.estimatedEmissionsKgCo2e, 25);
    assert.equal(credit.calculationStatus, 'NEEDS_REVIEW');
    assert.equal(credit.reviewReason, 'ZERO_OR_NEGATIVE_SPEND');
    assert.equal(credit.estimatedEmissionsKgCo2e, 0);
    assert.equal(data.summary.estimatedEmissionsKgCo2e, 25);
    const queue = '/ledger/transactions?calculationStatus=NEEDS_REVIEW&limit=1&batchId=' + data.batchId;
    const cutoff = new Date(Math.floor(Date.now() / 86400000) * 86400000 - 6 * 86400000);
    await LedgerTransaction.collection.updateOne({ _id: fee._id }, { $set: { createdAt: new Date(cutoff - 1) } });
    await LedgerTransaction.collection.updateOne({ _id: credit._id }, { $set: { createdAt: cutoff } });
    const summary = async (actor, suffix = '') => (await request(actor, queue + suffix, 200)).meta;
    const second = await summary(auditor, '&page=2&vendor=Demo');
    assert.equal(second.pagination.total, 2);
    assert.equal(second.reviewWarning.cutoff, cutoff.toISOString());
    assert.equal(second.reviewWarning.overdue, 1);
    assert.deepEqual(second.reviewWarning.reasons, [
      { reason: 'LOW_CONFIDENCE', count: 1 }, { reason: 'ZERO_OR_NEGATIVE_SPEND', count: 1 },
    ]);
    const filtered = await summary(admin, '&search=courier');
    assert.equal(filtered.reviewWarning.overdue, 0);
    assert.deepEqual(filtered.reviewWarning.reasons, [{ reason: 'ZERO_OR_NEGATIVE_SPEND', count: 1 }]);
    assert.deepEqual((await summary(other)).reviewWarning.reasons, []);
    assert.deepEqual((await summary(admin, '&batchCode=missing')).reviewWarning.reasons, []);
  });

  await t.test('TC-10 simultaneous identical uploads count emissions once and preserve in-file repeats', async () => {
    const results = await Promise.all([finance, analyst].map(actor => post(actor, upload, { ...meta, rows: [row, row] })));
    assert.deepEqual(results.map(r => r.data.summary.calculatedRows).sort(), [0, 2]);
    assert.equal(results.reduce((sum, r) => sum + r.data.summary.estimatedEmissionsKgCo2e, 0), 84);
    const fresh = results.find(result => result.data.summary.calculatedRows === 2);
    const fingerprints = await LedgerTransaction.distinct('rowFingerprint', { batchId: fresh.data.batchId });
    assert.equal(fingerprints.length, 2);
    const separate = await post(other, upload, { ...meta, rows: [row] });
    assert.equal(separate.data.summary.calculatedRows, 1);
  });

  await t.test('rollback after row insertion if audit fails', async () => {
    const counts = () => Promise.all([LedgerBatch, LedgerTransaction, AuditLog].map(m => m.countDocuments()));
    const before = await counts();
    const fail = t.mock.method(AuditLog.prototype, 'save', async () => { throw new Error('Injected audit failure'); });
    try { await post(system, sample, meta, 500); } finally { fail.mock.restore(); }
    assert.equal(fail.mock.callCount(), 1);
    assert.deepEqual(await counts(), before);
  });

  await t.test('TC-22 exact file boundary and rejection without partial writes', async () => {
    const size = 10 * 1024 * 1024;
    const text = JSON.stringify([{ ...row, externalTxnId: 'boundary' }]);
    await file(text.padEnd(size), 'exact.json', 201);
    const counts = () => Promise.all([LedgerBatch, LedgerTransaction, AuditLog].map(model => model.countDocuments()));
    const before = await counts();
    await post(admin, upload, { rows: [row] }, 400);
    const invalid = await file('txnDate,vendorName,rawAmount\n2026-07-01,Example,1\n2026-08-01,,bad\n', 'invalid.csv', 400);
    assert.deepEqual(invalid.error.details.map(d => d.path), ['rows.1.vendorName', 'rows.1.rawAmount']);
    for (const result of [
      await file(text.padEnd(size + 1), 'over.json', 413),
      await file('txnDate,vendorName,rawAmount\n' + '2026-07-01,Demo,1\n'.repeat(25001), 'over.csv', 413),
      await post(admin, upload, { ...meta, rows: [row], padding: 'x'.repeat(1024 * 1024) }, 413),
    ]) assert.equal(result.error.code, 'FILE_TOO_LARGE');
    const bad = await post(admin, upload, { ...meta, rows: [row, { ...row, txnDate: '2026-10-01' }] }, 400);
    assert.equal(bad.error.details[0].row, 2);
    assert.deepEqual(await counts(), before);
  });

  await t.test('unsafe money is rejected consistently before any ledger or audit writes', async () => {
    const counts = () => Promise.all([LedgerBatch, LedgerTransaction, AuditLog].map(model => model.countDocuments()));
    const before = await counts();
    const literalPost = async body => {
      const response = await fetch(base + upload, { method: 'POST', body,
        headers: { origin: config.origins[0], cookie: admin.cookie, 'content-type': 'application/json' } });
      assert.equal(response.status, 400);
      return response.json();
    };
    for (const [field, literal] of [['taxAmount', '1e400'], ['rawAmount', '9007199254740993'],
      ['taxAmount', '1e-400'], ['rawAmount', '1.00000000000000001']]) {
      // Send literal JSON tokens. Stringifying an already overflowed JS number would send null.
      const body = JSON.stringify({ ...meta, rows: [row, { ...row, [field]: 'TOKEN' }] }).replace('"TOKEN"', literal);
      const csv = 'txnDate,vendorName,rawAmount,taxAmount\n2026-07-12,Freight,100,0\n2026-07-13,Freight,' +
        (field === 'rawAmount' ? literal + ',0' : '100,' + literal);
      for (const result of [await literalPost(body), await file(body, 'unsafe.json', 400),
        await file(csv, 'unsafe.csv', 400)]) {
        assert.equal(result.error.code, 'VALIDATION_ERROR');
        assert.equal(result.error.details[0].path, 'rows.1.' + field);
        assert.equal(result.error.details[0].row, 2);
      }
    }
    assert.deepEqual(await counts(), before);
  });

  await t.test('10,000-row CSV through HTTP, calculation and commit', async () => {
    const timings = [];
    for (let run = 1; run <= 3; run++) {
      const csv = 'externalTxnId,txnDate,vendorName,description,rawAmount,taxAmount,currency\n' +
        Array.from({ length: 10000 }, (_, i) => [
          'BENCH-' + run + '-' + i, '2026-07-' + String(1 + i % 31).padStart(2, '0'),
          'Vendor ' + i % 100, i % 2 ? 'Freight' : 'Packaging', 110 + i % 10, 10, 'INR',
        ].join(',')).join('\n');
      const start = performance.now();
      const { data } = await file(csv, 'volume-' + run + '.csv', 201);
      const elapsed = performance.now() - start;
      timings.push(elapsed);
      t.diagnostic('10,000 rows run ' + run + ': ' + elapsed.toFixed(1) + ' ms');
      assert.equal(data.summary.calculatedRows, 10000);
      assert.equal(data.summary.duplicateRows, 0);
      assert.equal(data.summary.calculatedSpendAmount, 1045000);
      assert.equal(data.summary.estimatedEmissionsKgCo2e, 350500);
      assert.equal(await LedgerTransaction.countDocuments({ batchId: data.batchId }), 10000);
      assert.equal(await AuditLog.countDocuments({ targetId: data.batchId, actionType: 'BATCH_UPLOADED' }), 1);
    }
    const median = [...timings].sort((a, b) => a - b)[1];
    t.diagnostic('Median ' + median.toFixed(1) + ' ms, under 5000 ms: ' + timings.filter(ms => ms < 5000).length + '/3');
    assert.ok(timings.every(ms => ms < 5000), 'Each measured upload must finish in under five seconds');
  });
  await t.test('Overview read timing and queue reconciliation after three 10,000-row uploads', async () => {
    const url = '/analytics/overview?reportingPeriod=2026-Q3';
    const filter = { organizationId: a._id, reportingPeriod: '2026-Q3' };
    const total = await LedgerTransaction.countDocuments(filter);
    const pending = await LedgerTransaction.countDocuments({ ...filter, calculationStatus: 'NEEDS_REVIEW' });
    const timings = [];
    for (let i = 0; i < 21; i++) {
      const start = performance.now();
      const { data } = await request(auditor, url, 200);
      if (i) timings.push(performance.now() - start);
      assert.equal(data.ledgerHealth.totalTransactions, total);
      assert.equal(data.ledgerHealth.needsReviewTransactions, pending);
    }
    const p95 = timings.sort((a, b) => a - b)[18];
    t.diagnostic('Overview p95 for ' + total + ' rows, 20 HTTP reads after warmup: ' + p95.toFixed(1) + ' ms');
    assert.ok(p95 < 500);
  });

  await t.test('TC-22 maximum valid row count persists through the last chunk', async () => {
    const csv = 'txnDate,vendorName,rawAmount\n' + '2026-07-02,Max Freight,1\n'.repeat(25000);
    const { data } = await file(csv, 'maximum.csv', 201);
    assert.equal(data.summary.calculatedRows, 25000);
    assert.equal(await LedgerTransaction.countDocuments({ batchId: data.batchId }), 25000);
    const final = await LedgerTransaction.findOne({ batchId: data.batchId, rowNumber: 25000 }).lean();
    assert.equal(final.estimatedEmissionsKgCo2e, 0.42);
  });

  await t.test('Phase 1C individual review, TC-04, TC-11, rollback and stale decisions', async () => {
    const pending = await LedgerTransaction.findOne({ externalTxnId: 'INV-1006', calculationStatus: 'NEEDS_REVIEW' });
    const path = '/ledger/transactions/' + pending.id + '/review';
    const input = { action: 'CATEGORIZE', mappedCategory: 'PROFESSIONAL_SERVICES',
      updatedAt: pending.updatedAt, decisionReason: 'INVOICE_VERIFIED' };
    const preview = path + '/preview';
    await post(auditor, preview, input, 403);
    await post(other, preview, input, 404);
    await post(admin, preview, { ...input, decisionReason: undefined }, 400);
    await post(admin, preview, { ...input, decisionReason: 'OTHER', reviewNote: '  ' }, 400);
    const { data } = await post(analyst, preview, input, 200);
    assert.equal(data.summary.estimatedEmissionsTonnesCo2e, 852.4055);
    assert.equal(data.status, 'COMPLETED');
    const payload = { ...input, previewId: data.previewId };
    await request(auditor, path, 403, 'PATCH', payload);
    await request(other, path, 404, 'PATCH', payload);
    await request(analyst, path, 409, 'PATCH', { ...payload, mappedCategory: 'PACKAGING' });
    const fail = t.mock.method(models.TransactionHistory.prototype, 'save', async () => { throw Error('Forced rollback'); });
    try { await request(analyst, path, 500, 'PATCH', payload); } finally { fail.mock.restore(); }
    assert.equal((await LedgerBatch.findById(pending.batchId)).summary.estimatedEmissionsTonnesCo2e, 836.1695);
    assert.equal(await AuditLog.countDocuments({ targetId: pending.id }), 0);
    const saved = (await request(analyst, path, 200, 'PATCH', payload)).data;
    assert.equal(saved.transaction.mappingSource, 'MANUAL_REVIEW');
    restricted(data);
    restricted(saved);
    for (const user of [finance, analyst]) {
      const history = (await request(user, '/ledger/review-history', 200)).data;
      restricted(history);
      assert.equal(history[0].after.decisionReason, input.decisionReason);
      assert.ok(history[0].createdAt && history[0].after.emissionFactorSnapshot);
      restricted((await request(user, '/ledger/transactions/' + pending.id, 200)).data);
      restricted((await request(user, '/ledger/transactions?batchId=' + pending.batchId, 200)).data);
    }
    assert.equal(saved.transaction.estimatedEmissionsKgCo2e, 16236);
    await request(analyst, path, 409, 'PATCH', payload);
    const event = (await request(auditor, '/ledger/review-history', 200)).data[0];
    assert.ok(event.auditId);
    assert.equal(event.after.reviewedBy, analyst.id);
    assert.equal(event.before.calculationStatus, 'NEEDS_REVIEW');
    assert.equal(event.after.emissionFactorSnapshot.valueKgCo2ePerUnit, 0.09);
    assert.equal((await request(other, '/ledger/review-history', 200)).data.length, 0);

    async function decide(txn, changes) {
      const url = '/ledger/transactions/' + txn._id + '/review';
      const body = { updatedAt: txn.updatedAt, decisionReason: 'ACCOUNTING_CORRECTION', ...changes };
      const response = await post(finance, url + '/preview', body, 200);
      return (await request(finance, url, 200, 'PATCH', { ...body, previewId: response.data.previewId })).data;
    }
    const pack = await decide(saved.transaction, { action: 'CATEGORIZE', mappedCategory: 'PACKAGING' });
    assert.equal(pack.transaction.estimatedEmissionsKgCo2e, 45100);
    assert.equal(pack.before.emissionFactorSnapshot.valueKgCo2ePerUnit, 0.09);
    const credit = await LedgerTransaction.findOne({ rawAmount: -5000, calculationStatus: 'NEEDS_REVIEW' });
    const creditUrl = '/ledger/transactions/' + credit.id + '/review';
    const bad = { ...payload, updatedAt: credit.updatedAt };
    assert.equal((await request(admin, creditUrl, 400, 'PATCH', bad)).error.code, 'VALIDATION_ERROR');
    const excluded = await decide(credit, { action: 'EXCLUDE' });
    assert.equal(excluded.transaction.exclusionReason, 'ZERO_OR_NEGATIVE_SPEND');
    assert.equal(excluded.transaction.isExcluded, true);
    const fresh = (await post(other, sample, meta)).data;
    const txn = await LedgerTransaction.findOne({ batchId: fresh.batchId, externalTxnId: 'INV-1006' });
    const body = { ...input, mappedCategory: 'PACKAGING', updatedAt: txn.updatedAt };
    const url = '/ledger/transactions/' + txn.id + '/review';
    const check = await post(other, url + '/preview', body, 200);
    assert.equal((await request(other, url, 200, 'PATCH', { ...body, previewId: check.data.previewId })).data.summary.estimatedEmissionsTonnesCo2e, 881.2695);
  });

  await t.test('US-303 and FR-REV-04 · atomic bulk decisions, tenant isolation and shared history', async () => {
    const url = '/ledger/transactions/bulk-review';
    const preview = url + '/preview';
    const fixture = Array.from({ length: 101 }, (_, i) => ({
      ...row, vendorName: 'Demonstration Supplier', externalTxnId: 'MULTI-' + i, rawAmount: i === 100 ? -5000 : 100,
    }));
    const batch = (await post(admin, upload, { ...meta, rows: fixture })).data;
    const filter = { batchId: batch.batchId };
    const rows = await LedgerTransaction.find(filter).sort({ rowNumber: 1 });
    const select = list => ({ txnIds: list.map(r => r.id), versions: list.map(r => r.updatedAt) });
    const input = { ...select(rows.slice(0, 15)), action: 'CATEGORIZE', mappedCategory: 'PACKAGING',
      decisionReason: 'OTHER', reviewNote: 'Matched invoice details' };
    const quote = async body => (await post(analyst, preview, body, 200)).data;
    await post(auditor, preview, input, 403);
    await post(other, preview, input, 404);
    await post(analyst, preview, { ...input, reviewNote: '  ' }, 400);
    await post(analyst, preview, { ...input, ...select(rows) }, 400);
    assert.equal((await quote({ ...input, ...select(rows.slice(0, 100)) })).count, 100);
    await post(analyst, preview, { ...input, ...select([rows[0], rows[0]]) }, 400);
    const separate = await LedgerTransaction.findOne({ organizationId: a._id, batchId: { $ne: batch.batchId } });
    await post(analyst, preview, { ...input, ...select([rows[0], separate]) }, 400);
    const mixed = select([rows[15], rows[100]]);
    const bad = await post(analyst, preview, { ...input, ...mixed }, 400);
    assert.equal(bad.error.code, 'VALIDATION_ERROR');
    assert.equal(await LedgerTransaction.countDocuments({ ...filter, calculationStatus: 'NEEDS_REVIEW' }), 101);
    const impact = await quote(input);
    assert.equal(impact.summary.estimatedEmissionsKgCo2e, 375);
    const payload = { ...input, previewId: impact.previewId };
    await post(analyst, url, { ...payload, reviewNote: 'Changed' }, 409);
    await post(analyst, url, { ...payload, ...mixed }, 400);
    const original = models.TransactionHistory.prototype.save;
    let calls = 0;
    const fail = t.mock.method(models.TransactionHistory.prototype, 'save', async function (...args) {
      if (++calls === 2) throw Error('Injected failure on second history record');
      return original.apply(this, args);
    });
    try { await post(analyst, url, payload, 500); } finally { fail.mock.restore(); }
    assert.equal(calls, 2);
    assert.equal(await models.TransactionHistory.countDocuments(filter), 0);
    assert.equal(await LedgerTransaction.countDocuments({ ...filter, calculationStatus: 'NEEDS_REVIEW' }), 101);
    assert.equal((await LedgerBatch.findById(batch.batchId)).summary.calculatedRows, 0);
    const auditFilter = { targetId: batch.batchId, actionType: 'BULK_CATEGORIZE' };
    assert.equal(await AuditLog.countDocuments(auditFilter), 0);
    const saved = (await post(analyst, url, payload, 200)).data;
    assert.equal(saved.updatedCount, 15);
    assert.equal(await AuditLog.countDocuments(auditFilter), 1);
    restricted(impact);
    restricted(saved);
    const audit = await AuditLog.findOne(auditFilter);
    assert.equal(audit.afterSnapshot.length, 15);
    const detail = '/admin/audit-logs/' + audit.id + '/decisions/';
    assert.deepEqual((await request(auditor, detail + rows[14].id, 200)).data, { reviewNote: input.reviewNote });
    await request(auditor, detail + rows[15].id, 404);
    await request(analyst, detail + rows[0].id, 403);
    assert.equal((await request(auditor, '/ledger/review-history', 200)).data[0].after.reviewNote, input.reviewNote);
    assert.equal(await models.TransactionHistory.countDocuments({ ...filter, auditId: audit._id,
      actorId: analyst.id, 'after.reviewNote': input.reviewNote }), 15);
    assert.equal((await LedgerBatch.findById(batch.batchId)).summary.calculatedRows, 15);
    await post(analyst, url, payload, 409);
    const exclude = { ...mixed, action: 'EXCLUDE', decisionReason: 'ACCOUNTING_CORRECTION' };
    const result = await post(analyst, url, { ...exclude, previewId: (await quote(exclude)).previewId }, 200);
    assert.equal(result.data.summary.excludedRows, 2);
    assert.equal(result.data.summary.needsReviewRows, 84);
  });

  await t.test('Reprocessing keeps manual exclusions and retired exclusion matches, including forced runs', async () => {
    const scoped = { organizationId: a._id };
    const rule = await models.CategoryMappingRule.create({ ...scoped, ruleName: 'Temporary exemption',
      ruleKind: 'EXCLUSION', exclusionReason: 'NON_EMISSION_TRANSFER', keywordsOrPattern: ['Zeta waiver'] });
    const { data } = await post(admin, upload, { ...meta, rows: ['Zeta waiver', 'Zeta charge', 'Zeta credit'].map(
      (vendorName, i) => ({ ...row, vendorName, rawAmount: i === 2 ? -100 : 100, externalTxnId: 'RECALC-' + i })) });
    const stored = () => LedgerTransaction.find({ batchId: data.batchId }).sort({ rowNumber: 1 }).lean();
    const txn = (await stored())[1];
    const url = '/ledger/transactions/' + txn._id + '/review';
    const body = { action: 'EXCLUDE', decisionReason: 'FINANCE_CONFIRMED', updatedAt: txn.updatedAt };
    const check = await post(admin, url + '/preview', body, 200);
    await request(admin, url, 200, 'PATCH', { ...body, previewId: check.data.previewId });
    const original = await stored();
    assert.equal(original[0].classification.outcome, 'EXCLUDED');
    assert.equal(String(original[0].classification.ruleId), rule.id);
    assert.equal(original[1].classification, undefined);
    rule.isActive = false;
    await rule.save();
    const path = '/ledger/batches/' + data.batchId + '/recalculate';
    const force = { forceReclassify: true, reason: 'Recheck exemption' };
    const preview = await post(admin, path + '/preview', force, 200);
    const saved = await post(admin, path, { ...force, confirmed: true, previewId: preview.data.previewId }, 200);
    assert.equal(saved.data.summary.excludedRows, 2);
    assert.equal(saved.data.summary.needsReviewRows, 1);
    assert.deepEqual(await stored(), original);
  });

  await t.test('FR-REV-05 and US-304 · explicit recalculation, history, stale preview and rollback', async () => {
    const org = await Organization.create({ name: 'Recalculation fixture' });
    const reviewer = await account(org, 'SUSTAINABILITY_ANALYST');
    const manager = await account(org, 'TREASURY_MANAGER');
    const viewer = await account(org, 'AUDITOR_VIEWER');
    const batch = (await post(reviewer, sample, meta)).data;
    const path = '/ledger/batches/' + batch.batchId + '/recalculate';
    const run = async (body = {}) => (await post(reviewer, path, body, 200)).data;
    const preview = async (body = {}) => (await post(reviewer, path + '/preview', body, 200)).data;
    const find = externalTxnId => LedgerTransaction.findOne({ batchId: batch.batchId, externalTxnId }).lean();
    await post(manager, path, {}, 403);
    await post(viewer, path + '/preview', {}, 403);
    await post(other, path, {}, 404);
    await request(other, path.replace('recalculate', 'recalculations'), 404);
    const pending = await find('INV-1006');
    const reviewPath = '/ledger/transactions/' + pending._id + '/review';
    const input = { updatedAt: pending.updatedAt, action: 'CATEGORIZE', mappedCategory: 'PROFESSIONAL_SERVICES',
      decisionReason: 'INVOICE_VERIFIED' };
    const quote = await post(reviewer, reviewPath + '/preview', input, 200);
    await request(reviewer, reviewPath, 200, 'PATCH', { ...input, previewId: quote.data.previewId });
    const overview = (await request(viewer, '/analytics/overview?reportingPeriod=2026-Q3', 200)).data;
    assert.equal(overview.emissions.grossEstimatedTonnesCo2e, 852.4055);
    assert.equal(overview.ledgerHealth.spendCoveragePercent, 100);
    assert.equal(overview.ledgerHealth.needsReviewTransactions, 0);
    const original = await find('INV-1006');
    const excluded = await find('INV-1005');
    const first = await preview();
    assert.equal(first.manualRows, 1);
    assert.equal(first.changedRows, 0);
    assert.equal(first.summary.estimatedEmissionsTonnesCo2e, 852.4055);
    await run({ previewId: first.previewId });
    assert.equal((await run()).summary.estimatedEmissionsTonnesCo2e, 852.4055);
    const period = '?reportingPeriod=2026-Q3';
    const expected = overview.emissions.grossEstimatedTonnesCo2e;
    const readData = async path => (await request(viewer, path, 200)).data;
    for (const group of ['vendors', 'categories']) {
      const ranking = await readData('/analytics/hotspots/' + group + period);
      assert.equal(ranking.reduce((sum, r) => sum + r.totalKgCo2e, 0) / 1000, expected);
    }
    await post(reviewer, upload, { ...meta, reportingPeriod: '2026-Q4',
      rows: [{ ...row, txnDate: '2026-10-01', vendorName: 'Packaging', rawAmount: 100 }] });
    const pair = await readData('/analytics/comparison?baseline=2026-Q3&comparison=2026-Q4');
    assert.equal(pair.baseline.kg / 1000, expected);
    assert.equal(pair.comparison.kg, 25);
    const exportPath = '/analytics/export' + period + '&format=';
    const audit = JSON.parse(await download(viewer, '/audit/export' + period + '&format=json'));
    assert.equal(audit.metrics.grossEstimatedEmissionsTonnesCo2e, expected);
    const reviewed = audit.decisions.find(d => d.invoice === 'INV-1006').after;
    assert.equal(reviewed.mappedCategory, 'PROFESSIONAL_SERVICES');
    assert.equal(audit.exportSchemaVersion, '1.3.0');
    assert.ok(reviewed.emissionFactorSnapshot);
    assert.equal('effectiveFrom' in reviewed.emissionFactorSnapshot, false);
    assert.doesNotMatch(JSON.stringify(audit.decisions), /"ruleVersion"|"targetCategory"|"outcome":"EXCLUDED"/);
    assert.equal('effectiveTo' in reviewed.emissionFactorSnapshot, false);
    assert.equal(audit.recalculations.length, 2);
    const standard = JSON.parse(await download(viewer, exportPath + 'json'));
    assert.deepEqual(standard.metrics, audit.metrics);
    const zip = unzipSync(await download(viewer, exportPath + 'zip'));
    for (const bytes of [zip['transactions.csv'], await download(viewer, exportPath + 'csv')]) {
      const invoices = parse(bytes, { columns: true, bom: true });
      assert.equal(invoices.length, 7);
      assert.equal(invoices.reduce((sum, r) => sum + Number(r.estimatedEmissionsKgCo2e), 0) / 1000, expected);
    }
    assert.deepEqual(await find('INV-1006'), original);
    const duplicate = (await post(reviewer, sample, meta)).data;
    const dup = await post(reviewer, '/ledger/batches/' + duplicate.batchId + '/recalculate', {}, 200);
    assert.equal(dup.data.summary.duplicateRows, 7);
    assert.equal(dup.data.summary.estimatedEmissionsKgCo2e, 0);
    const forced = { forceReclassify: true, reason: 'Verify new matching rules' };
    await post(reviewer, path + '/preview', { ...forced, reason: '  ' }, 400);
    await post(reviewer, path, forced, 400);
    const oldPreview = await preview(forced);
    assert.equal(oldPreview.summary.needsReviewRows, 1);
    assert.equal(oldPreview.summary.estimatedEmissionsTonnesCo2e, 836.1695);
    await models.CategoryMappingRule.create({ organizationId: org._id, ruleName: 'Override fixture',
      priority: 1, keywordsOrPattern: [original.vendorName, (await find('INV-1001')).vendorName], targetCategory: 'PACKAGING' });
    const basis = factors.find(f => f.category === 'PROFESSIONAL_SERVICES');
    await EmissionFactor.create({ ...basis, factorCode: 'PROF-TEST', effectiveFrom: new Date('2026-09-01'),
      factorValueKgCo2e: 0.10, version: 'v2' });
    await post(reviewer, path, { ...forced, confirmed: true, previewId: oldPreview.previewId }, 409);
    assert.deepEqual(await find('INV-1006'), original);
    const before = await LedgerBatch.findById(batch.batchId).lean();
    const auditCount = await AuditLog.countDocuments({ targetId: batch.batchId });
    const failure = t.mock.method(models.TransactionHistory, 'insertMany', async () => { throw Error('History unavailable'); });
    try { await post(reviewer, path, {}, 500); } finally { failure.mock.restore(); }
    assert.deepEqual(await find('INV-1006'), original);
    assert.deepEqual(await LedgerBatch.findById(batch.batchId).lean(), before);
    assert.equal(await AuditLog.countDocuments({ targetId: batch.batchId }), auditCount);
    const refreshed = await run();
    assert.equal((await find('INV-1001')).mappedCategory, 'PACKAGING');
    const retained = await find('INV-1006');
    assert.equal(retained.mappedCategory, 'PROFESSIONAL_SERVICES');
    assert.equal(retained.estimatedEmissionsKgCo2e, 18040);
    assert.equal(retained.decisionReason, original.decisionReason);
    restricted(refreshed);
    const record = await models.TransactionHistory.findOne({ transactionId: original._id, action: 'RECALCULATE' });
    assert.equal(record.before.emissionFactorSnapshot.valueKgCo2ePerUnit, 0.09);
    assert.equal(record.after.emissionFactorSnapshot.valueKgCo2ePerUnit, 0.10);
    assert.equal((await run()).changedRows, 0);
    const forcePreview = await preview(forced);
    const commit = { ...forced, confirmed: true, previewId: forcePreview.previewId };
    await post(reviewer, path, { ...commit, confirmed: false }, 400);
    await run(commit);
    await post(reviewer, path, commit, 409);
    const replaced = await find('INV-1006');
    assert.equal(replaced.mappedCategory, 'PACKAGING');
    assert.equal(replaced.mappingSource, 'RULE_ENGINE');
    assert.equal(replaced.decisionReason, undefined);
    assert.deepEqual(await find('INV-1005'), excluded);
    assert.equal((await request(viewer, path.replace('recalculate', 'recalculations'), 200)).data[0].reason, forced.reason);
    for (const user of [reviewer, manager]) {
      const runs = (await request(user, path.replace('recalculate', 'recalculations'), 200)).data;
      restricted(runs);
      assert.ok(runs[0].createdAt && runs[0].forceReclassify);
      assert.equal(runs[0].reason, undefined);
      restricted((await request(user, '/ledger/review-history', 200)).data);
    }
    const auditReport = JSON.parse(await download(viewer, '/audit/export?format=json'));
    assert.ok(auditReport.decisions.some(d => d.actorRole && d.actorName && d.after.decisionReason === 'INVOICE_VERIFIED'));
    assert.ok(auditReport.recalculations.some(r => r.reason === forced.reason && r.forceReclassify));
    assert.doesNotMatch(JSON.stringify(auditReport), /ipAddress|userAgent|passwordHash|@example.org/);
  });

  await verifyRetirements(t, { account, post, request, upload, meta, row, download });

  await t.test('FR-TRS-02 · simulated quotes share ledger scope and never reserve funds or stock', async () => {
    const org = await Organization.create({ name: 'Quotes', greenTreasuryBudget: {
      allocatedAmount: 1500000, spentAmount: 312000, currency: 'INR', fiscalYear: 'FY2026-27',
    } });
    const owner = await account(org, 'ORG_ADMIN');
    const manager = await account(org, 'TREASURY_MANAGER');
    const reviewer = await account(org, 'SUSTAINABILITY_ANALYST');
    await post(owner, upload, { ...meta, rows: [{ ...row, vendorName: 'Packaging', rawAmount: 1682000 }] });
    const project = await models.OffsetProject.create({ ...projects[0], totalIssuedTonnes: 3200 });
    await models.OffsetRetirement.create({ organizationId: org.id, reportingPeriod: '2026-Q3', tonnesRetired: 100,
      projectId: project.id, executedBy: owner.id, beneficiaryName: 'Fixture', retirementCode: randomUUID(),
      certificateSerial: randomUUID(), retiredAt: new Date(), currency: 'INR', pricePerTonneSnapshot: 100, totalCost: 10000 });
    const path = '/treasury/quotes';
    const input = { projectId: project.id, reportingPeriod: '2026-Q3', tonnesToRetire: 50 };
    const snapshot = async () => JSON.stringify([
      await Organization.findById(org.id).lean(), await models.OffsetProject.findById(project.id).lean(),
      await models.OffsetRetirement.find({ organizationId: org.id }).lean(), await AuditLog.countDocuments(),
    ]);
    const before = await snapshot();
    for (const actor of [owner, reviewer, manager]) {
      const { data } = await post(actor, path, input, 200);
      assert.equal(data.totalCost, 57500);
      assert.equal(data.budgetRemainingAfter, 1130500);
      assert.equal(data.availableTonnesAfter, 3150);
      assert.equal(data.remainingUnoffsetTonnesAfter, 270.5);
      assert.equal(data.eligible, true);
      assert.equal(data.offsetProviderMode, 'LOCAL_MOCK');
    }
    const preview = async tonnesToRetire => (await post(owner, path, { ...input, tonnesToRetire }, 200)).data;
    assert.equal((await preview(0.01)).totalCost, 11.5);
    assert.equal((await preview(320.5)).remainingUnoffsetTonnesAfter, 0);
    assert.deepEqual((await preview(320.51)).blockers, ['OFFSET_EXCEEDS_FOOTPRINT']);
    assert.equal((await preview(1_000_000)).eligible, false);
    await post(owner, path, { ...input, tonnesToRetire: 1_000_000.01 }, 400);
    const excess = await preview(3201);
    assert.deepEqual(excess.blockers, ['INSUFFICIENT_BUDGET', 'INSUFFICIENT_INVENTORY', 'OFFSET_EXCEEDS_FOOTPRINT']);
    assert.equal(excess.budgetRemainingAfter, null);
    assert.equal(excess.eligible, false);
    await post(null, path, input, 401);
    await post(auditor, path, input, 403);
    await post(system, path, { ...input, organizationId: org.id }, 403);
    assert.equal((await post(system, path, input, 422)).error.code, 'EMPTY_PERIOD');
    await post(owner, path, { ...input, reportingPeriod: '2026-09' }, 422);
    await post(owner, path, { ...input, projectId: new mongoose.Types.ObjectId().toString() }, 404);
    for (const change of [{ reportingPeriod: 'latest' }, { reportingPeriod: undefined }, { reportingPeriod: 'all' },
      { totalCost: 1 }, { tonnesToRetire: 0 }, { tonnesToRetire: -1 }, { tonnesToRetire: 1.001 },
      { tonnesToRetire: '50' }, { projectId: 'bad' }]) await post(owner, path, { ...input, ...change }, 400);
    await post(owner, path, JSON.stringify(input).replace(':50}', ':50.00000000000000001}'), 400);
    assert.equal(await snapshot(), before);
    await models.OffsetProject.updateOne({ _id: project.id }, { currency: 'USD' });
    assert.equal((await post(owner, path, input, 422)).error.code, 'CURRENCY_MISMATCH');
    await models.OffsetProject.updateOne({ _id: project.id }, { isActive: false });
    await post(owner, path, input, 404);
  });

  await t.test('TC-07 and US-401 · overview scope, currency coverage, budget and retirement reconciliation', async () => {
    const org = await Organization.create({ name: 'Analytics fixture', greenTreasuryBudget: {
      allocatedAmount: 1500000, spentAmount: 312000, currency: 'INR', fiscalYear: 'FY2026-27',
    } });
    const owner = await account(org, 'ORG_ADMIN');
    const reader = await account(org, 'AUDITOR_VIEWER');
    const endpoint = '/analytics/overview';
    const read = async (period, user = reader) => (await request(user,
      endpoint + (period ? '?reportingPeriod=' + period : ''), 200)).data;
    await request(null, endpoint, 401);
    await request(owner, endpoint + '?organizationId=' + a.id, 403);
    await request(system, endpoint + '?organizationId=' + org.id, 403);
    for (const invalid of ['2026-Q5', '2026-00', '2026-9', '2026-Q3&reportingPeriod=2026-09']) {
      await request(reader, endpoint + '?reportingPeriod=' + invalid, 400);
    }
    const empty = await read('latest');
    assert.equal(empty.hasLedgerData, false);
    assert.equal(empty.emissions.grossEstimatedTonnesCo2e, null);
    assert.equal(empty.ledgerHealth.spendCoveragePercent, null);
    assert.deepEqual(empty.availablePeriods, []);
    const invoice = { ...row, vendorName: 'Packaging', rawAmount: 1682000 };
    await post(owner, upload, { ...meta, rows: [invoice] });
    const initial = await read('2026-Q3');
    assert.equal(initial.emissions.grossEstimatedTonnesCo2e, 420.5);
    assert.equal(initial.ledgerHealth.spendCoveragePercent, 100);
    assert.equal(initial.emissions.retiredOffsetsTonnesCo2e, 0);
    assert.equal(initial.greenTreasury.remainingBudget, 1188000);
    assert.equal(initial.greenTreasury.fiscalYear, 'FY2026-27');
    const retirement = (status, reportingPeriod, tonnesRetired, organizationId = org._id) =>
      models.OffsetRetirement.create({ organizationId, status, reportingPeriod, tonnesRetired,
        projectId: new mongoose.Types.ObjectId(), executedBy: owner.id, beneficiaryName: 'Illustrative',
        retirementCode: randomUUID(), certificateSerial: randomUUID(), retiredAt: new Date('2026-12-01'),
        currency: 'INR', pricePerTonneSnapshot: 100, totalCost: 100 * tonnesRetired });
    await retirement('RETIRED', '2026-Q3', 100);
    await retirement('RETIRED', '2026-Q3', 999, b._id);
    for (const status of ['FAILED', 'PENDING', 'PURCHASED']) await retirement(status, '2026-Q3', 20);
    await retirement('RETIRED', '2026-09', 1);
    const report = JSON.parse(await download(reader, '/analytics/export?format=json&reportingPeriod=2026-Q3'));
    assert.equal(report.retirements.length, 1);
    assert.equal(report.metrics.retiredOffsetsTonnesCo2e, 100);
    assert.equal(report.metrics.remainingUnoffsetFootprintTonnesCo2e, 320.5);
    const quarter = await read('2026-Q3');
    assert.deepEqual(quarter.emissions, { grossEstimatedTonnesCo2e: 420.5, retiredOffsetsTonnesCo2e: 100,
      remainingUnoffsetTonnesCo2e: 320.5, offsetCoveragePercent: 23.78 });
    assert.deepEqual(quarter.greenTreasury, initial.greenTreasury);
    assert.deepEqual(await read('2026-Q3', owner), quarter);
    const september = { ...meta, reportingPeriod: '2026-09' };
    await post(owner, upload, { ...september, rows: [
      { ...invoice, txnDate: '2026-09-01', rawAmount: 100 },
      { ...invoice, txnDate: '2026-09-02', rawAmount: 200, currency: 'USD' },
      { ...invoice, txnDate: '2026-09-03', rawAmount: -50, currency: 'EUR' },
    ] });
    const month = await read('latest');
    assert.deepEqual(month.availablePeriods, ['2026-09', '2026-Q3']);
    assert.equal(month.reportingPeriod, '2026-09');
    assert.equal(month.ledgerHealth.totalTransactions, 3);
    assert.equal(month.ledgerHealth.spendCoveragePercent, null);
    assert.equal(month.ledgerHealth.needsReviewTransactions, 2);
    assert.deepEqual(month.ledgerHealth.spendByCurrency.map(g => [g.currency, g.coveragePercent]),
      [['EUR', null], ['INR', 100], ['USD', 0]]);
    assert.equal(month.emissions.remainingUnoffsetTonnesCo2e, 0);
    assert.equal(month.emissions.retiredOffsetsTonnesCo2e, 1);
    assert.equal((await read('2026-Q3')).ledgerHealth.totalTransactions, 1);
    await post(owner, upload, { ...meta, reportingPeriod: '2026-07', rows: [invoice] });
    const zero = await read('2026-07');
    assert.equal(zero.hasLedgerData, true);
    assert.equal(zero.ledgerHealth.excludedTransactions, 1);
    assert.equal(zero.emissions.grossEstimatedTonnesCo2e, 0);
    assert.equal(zero.ledgerHealth.spendCoveragePercent, null);
    const all = await read();
    assert.equal(all.scope, 'ALL_TIME');
    assert.equal(all.ledgerHealth.totalTransactions, 5);
    assert.equal(all.emissions.grossEstimatedTonnesCo2e, 420.525);
    assert.equal(all.emissions.retiredOffsetsTonnesCo2e, 101);
    assert.equal(all.emissions.remainingUnoffsetTonnesCo2e, 319.525);
    assert.deepEqual(all.excessPeriods, [{ reportingPeriod: '2026-09', excessTonnes: 0.975 }]);
    assert.deepEqual(month.excessPeriods, all.excessPeriods);
    assert.deepEqual(quarter.excessPeriods, []);
    assert.equal((await read('2026-10')).hasLedgerData, false);
    await post(owner, upload, { ...meta, reportingPeriod: '2026-10', rows: [
      { ...row, txnDate: '2026-10-02', vendorName: 'Tiny Co', description: 'Packaging', rawAmount: 0.10 },
    ] });
    const tiny = await read('2026-10');
    assert.equal(tiny.emissions.grossEstimatedTonnesCo2e, 0.000025);
    assert.equal(tiny.emissions.remainingUnoffsetTonnesCo2e, 0.000025);
    const file = format => download(reader, '/analytics/export?reportingPeriod=2026-10&format=' + format);
    const reportTiny = JSON.parse(await file('json'));
    assert.equal(reportTiny.metrics.grossEstimatedEmissionsTonnesCo2e, 0.000025);
    assert.equal(reportTiny.vendorHotspots[0].totalTonnesCo2e, 0.000025);
    const zipTiny = unzipSync(await file('zip'));
    for (const bytes of [await file('csv'), zipTiny['transactions.csv']]) {
      assert.equal(+parse(bytes, { columns: true, bom: true })[0].estimatedEmissionsTonnesCo2e, 0.000025);
    }
    await retirement('RETIRED', '2026-10', 0.01);
    const covered = await read('2026-10');
    assert.equal(covered.emissions.offsetCoveragePercent, 40000);
    assert.equal(JSON.parse(await file('json')).metrics.offsetCoveragePercent, 40000);
    assert.equal(covered.emissions.remainingUnoffsetTonnesCo2e, 0);
    for (const user of [analyst, finance, system]) {
      const isolated = await read(undefined, user);
      assert.notEqual(isolated.organization.id, org.id);
      assert.equal(isolated.greenTreasury, null);
    }
  });

  await t.test('TC-18 and TC-24 · export permissions, snapshot, scoped ZIP, audit and negative credits', async () => {
    const org = await Organization.create({ name: 'Report fixture' });
    const owner = await account(org, 'ORG_ADMIN');
    const reader = await account(org, 'AUDITOR_VIEWER');
    const normal = '/analytics/export?format=';
    const audit = '/audit/export?format=';
    await request(null, normal + 'json', 401);
    await request(reader, normal + 'json&organizationId=' + a.id, 403);
    await request(reader, normal + 'pdf', 400);
    await request(reader, normal + 'json&reportingPeriod=2026-Q5', 400);
    await request(reader, normal + 'json&vendorKey[]=1', 400);
    for (const actor of [finance, analyst]) await request(actor, audit + 'json', 403);
    await post(owner, sample, meta);
    await post(owner, upload, { ...meta, reportingPeriod: '2026-Q4',
      rows: [{ ...row, txnDate: '2026-10-01', vendorName: '=SUM(1)', rawAmount: -30 }] });
    await post(reader, '/treasury/quotes', {}, 403);
    const data = JSON.parse(await download(reader, normal + 'json&reportingPeriod=2026-Q3'));
    assert.equal(data.metrics.grossEstimatedEmissionsTonnesCo2e, 836.1695);
    assert.equal(data.metrics.pendingReview, 1);
    assert.equal(data.transactions.length, 7);
    assert.equal(data.categoryHotspots[0].totalTonnesCo2e, 669.12);
    assert.equal(data.vendorHotspots[0].totalTonnesCo2e, 669.12);
    assert.ok(data.transactions.some(t => t.emissionFactor?.version));
    assert.doesNotMatch(JSON.stringify(data), /reviewNote|actorName|reviewedBy|decisions|passwordHash/);
    const readCsv = bytes => parse(bytes, { columns: true, bom: true });
    const failure = t.mock.method(LedgerTransaction, 'aggregate', () => { throw Error('Fixture resource limit'); });
    try {
      const result = await request(owner, normal + 'zip', 503);
      assert.equal(result.error.code, 'EXPORT_FAILED');
      assert.doesNotMatch(result.error.message, /Fixture/);
    } finally { failure.mock.restore(); }
    const [empty] = readCsv(await download(owner, normal + 'csv&reportingPeriod=2030-Q1'));
    assert.equal(empty.recordType, 'REPORT_METADATA');
    assert.match(empty.disclosures, /No transactions/);
    const invoices = readCsv(await download(owner, normal + 'csv&reportingPeriod=2026-Q3'));
    assert.ok(invoices.every(i => i.recordType === 'TRANSACTION'));
    assert.equal(invoices.length, data.transactions.length);
    assert.match(invoices[0].disclosures, /illustrative/);
    const q = 'reportingPeriod=2026-Q3&category=RAW_MATERIALS_METALS&vendorKey=' +
      encodeURIComponent(data.vendorHotspots[0].vendorKey);
    const preview = (await request(reader, '/analytics/export/preview?' + q, 200)).data;
    assert.equal(preview.metrics.totalTransactions, 1);
    assert.equal(preview.metrics.retiredOffsetsTonnesCo2e, null);
    const zip = unzipSync(await download(reader, normal + 'zip&' + q));
    assert.equal(Object.keys(zip).length, 7);
    const read = readCsv;
    assert.equal(read(zip['transactions.csv'])[0].externalTxnId, 'INV-1002');
    assert.equal(+read(zip['summary.csv'])[0].grossEstimatedEmissionsTonnesCo2e, 669.12);
    const direct = read(await download(reader, normal + 'csv&reportingPeriod=latest'));
    assert.equal(direct.length, 1);
    const [credit] = direct;
    assert.equal(credit.vendorName, "'=SUM(1)");
    assert.equal(credit.rawAmount, '-30');
    const logs = await AuditLog.find({ organizationId: org.id, actorId: reader.id, actionType: 'REPORT_GENERATED' });
    assert.equal(logs.length, 3);
    assert.ok(logs.every(e => e.actorId.equals(reader.id) && e.afterSnapshot.requestId === e.targetId));
    assert.doesNotMatch(JSON.stringify(logs), /INV-1002|reviewNote/);
    for (const actor of [owner, finance, analyst, system, other]) {
      const file = JSON.parse(await download(actor, normal + 'json'));
      assert.equal(String(file.organization.id) === org.id, actor === owner);
    }
    for (const actor of [owner, reader, system]) {
      const files = unzipSync(await download(actor, audit + 'zip&reportingPeriod=2030-Q1'));
      assert.ok(files['decisions.csv'] && files['recalculations.csv']);
      assert.equal(read(files['transactions.csv']).length, 0);
    }
  });

  await t.test('D38 · unresolved, partial and absent vendors in both directions', async () => {
    const org = await Organization.create({ name: 'Coverage fixture' });
    const owner = await account(org, 'ORG_ADMIN');
    for (const month of ['07', '10']) {
      const names = month === '07' ? ['One', 'Two', 'Gone'] : ['ONE', 'Two', 'TWO'];
      await post(owner, upload, { ...meta, reportingPeriod: month === '07' ? '2026-Q3' : '2026-Q4',
        rows: names.map((vendorName, i) => ({ ...row, vendorName, txnDate: '2026-' + month + '-01',
          externalTxnId: month + '-' + i, description: month === '10' && i !== 1 ? 'Unmapped' : 'Packaging' })) });
    }
    const unresolved = JSON.parse(await download(owner,
      '/analytics/export?format=json&reportingPeriod=2026-Q4&vendorKey=one'));
    assert.equal(unresolved.metrics.pendingReview, 1);
    assert.equal(unresolved.metrics.calculatedTransactions, 0);
    assert.match(unresolved.disclosures.join(' '), /Incomplete coverage/);
    assert.equal(unresolved.vendorHotspots.length, 0);
    for (const [a, b] of [[3, 4], [4, 3]]) {
      const path = '/analytics/comparison?baseline=2026-Q' + a + '&comparison=2026-Q' + b;
      const { vendors } = (await request(owner, path, 200)).data;
      const vendor = key => vendors.find(v => v.key === key);
      assert.equal(vendor('one').difference, null);
      assert.equal(vendor('one').percent, null);
      assert.equal(vendor('two').difference, null);
      assert.equal(vendor('two').after, 25);
      assert.equal(vendor('gone').difference, a === 3 ? -25 : 25);
    }
  });

  await t.test('AC-11 · exact periods, permissions, contributor reconciliation and missing data', async () => {
    const org = await Organization.create({ name: 'Comparison fixture' });
    const owner = await account(org, 'ORG_ADMIN');
    const reader = await account(org, 'AUDITOR_VIEWER');
    const root = '/analytics/comparison?baseline=2026-12&comparison=';
    for (const value of ['2026-12', '2027-Q1', 'latest', '', '2027-13', '2027-01&comparison=2027-02']) {
      await request(reader, root + value, 400);
    }
    const path = root + '2027-01';
    await request(null, path, 401);
    await request(reader, path + '&organizationId=' + a.id, 403);
    for (const [period, rawAmount] of [['2026-12', 100], ['2027-01', 150]]) {
      await post(owner, upload, { ...meta, reportingPeriod: period, rows: [
        { ...row, description: 'Packaging', rawAmount, txnDate: period + '-01' },
      ] });
    }
    const result = (await request(reader, path, 200)).data;
    assert.equal(result.status, 'Comparable');
    assert.equal(result.gross.percent, 50);
    assert.equal(result.categories[0].difference, result.gross.difference);
    assert.equal(result.vendors[0].percent, 50);
    const empty = (await request(reader, root + '2028-01', 200)).data;
    assert.equal(empty.comparison.kg, null);
    assert.equal(empty.categories[0].difference, null);
    assert.equal((await request(other, path, 200)).data.enabled, false);
  });

  await t.test('US-402 · category Pareto, exact normalized vendors, currencies and scoped drill-down', async () => {
    const org = await Organization.create({ name: 'Hotspot fixture' });
    const owner = await account(org, 'ORG_ADMIN');
    const reader = await account(org, 'AUDITOR_VIEWER');
    const root = '/analytics/hotspots/';
    const get = async path => (await request(reader, root + path, 200)).data;
    await request(null, root + 'categories', 401);
    await request(reader, root + 'vendors?organizationId=' + a.id, 403);
    for (const invalid of ['vendors?limit=0', 'vendors?limit=101', 'categories?reportingPeriod=2026-Q0']) {
      await request(reader, root + invalid, 400);
    }
    assert.deepEqual(await get('vendors?reportingPeriod=latest'), []);
    await post(owner, sample, meta);
    const categories = await get('categories?reportingPeriod=2026-Q3');
    assert.equal(categories[0].category, 'RAW_MATERIALS_METALS');
    assert.equal(categories[0].totalTonnesCo2e, 669.12);
    assert.equal(categories[0].shareOfTotalPercent, 80.02);
    assert.equal(categories.at(-1).cumulativePercent, 100);
    assert.equal(categories.reduce((sum, item) => sum + item.transactionCount, 0), 5);
    assert.deepEqual(await get('categories?reportingPeriod=2026-07'), []);
    const packaging = factors.find(f => f.category === 'PACKAGING');
    await EmissionFactor.create({ ...packaging, factorCode: 'USD-HOTSPOT', currencyOrUnit: 'USD',
      effectiveFrom: new Date('2026-10-01'), factorValueKgCo2e: 0.5 });
    const rows = ['Ace Co', 'ACE-CO', 'Ace Co South', 'Ace Co', 'Ace Co'].map((vendorName, i) => ({
      ...row, vendorName, externalTxnId: 'HS-' + i, txnDate: '2026-10-01', currency: i === 1 ? 'USD' : 'INR',
      description: i === 3 ? 'Unmapped' : i === 4 ? 'Salary' : 'Packaging',
    }));
    await post(owner, upload, { ...meta, reportingPeriod: '2026-Q4', rows });
    const top = await get('vendors?reportingPeriod=latest&limit=1');
    assert.equal(top.length, 1);
    const [vendor] = top;
    assert.equal(vendor.vendorKey, 'ace co');
    assert.equal(vendor.transactionCount, 2);
    assert.equal(vendor.totalKgCo2e, 75);
    assert.equal(vendor.shareOfTotalPercent, 75);
    assert.equal(vendor.totalSpendAmount, null);
    assert.deepEqual(vendor.spendByCurrency.map(g => g.currency), ['INR', 'USD']);
    const query = new URLSearchParams({ reportingPeriod: '2026-Q4', calculationStatus: 'CALCULATED', vendorKey: vendor.vendorKey });
    const source = await request(reader, '/ledger/transactions?' + query, 200);
    assert.equal(source.data.length, 2);
    assert.equal(source.data.reduce((n, r) => n + r.estimatedEmissionsKgCo2e, 0), vendor.totalKgCo2e);
    assert.deepEqual((await request(other, '/ledger/transactions?' + query, 200)).data, []);
    const [category] = await get('categories?reportingPeriod=2026-Q4');
    assert.equal(category.totalKgCo2e, 100);
    assert.equal(category.totalSpendAmount, null);
    const pair = (await request(reader, '/analytics/comparison?baseline=2026-Q3&comparison=2026-Q4', 200)).data;
    assert.equal(pair.status, 'Compare with caution');
    assert.match(pair.warnings.join(' '), /Currency mix/);
    assert.match(pair.warnings.join(' '), /coverage differs/);
    assert.equal(pair.comparison.kg, 100);
    assert.equal(pair.vendors.find(v => v.key === 'ace co').after, 75);
    assert.ok(pair.vendors.some(v => v.after === null));
    assert.ok(Math.abs(pair.categories.reduce((n, c) => n + c.difference, 0) - pair.gross.difference) < 1e-6);
    assert.equal((await get('categories')).reduce((n, g) => n + g.totalKgCo2e, 0), 836269.5);
  });

  await t.test('TC-12 mixed spend, ambiguous factors, missing currency and saved historical evidence', async () => {
    await EmissionFactor.create({ ...factors[0], factorCode: 'TIED', effectiveFrom: new Date('2026-01-01'), factorValueKgCo2e: 0.38 });
    const rows = [{ ...row, externalTxnId: 'tie' }, { ...row, currency: 'USD' }, { ...row, vendorName: 'Steel' }];
    const { data } = await post(other, upload, { ...meta, rows });
    const saved = await LedgerTransaction.find({ batchId: data.batchId }).sort({ rowNumber: 1 }).lean();
    assert.deepEqual(saved.map(r => r.reviewReason), ['AMBIGUOUS_FACTOR', 'CURRENCY_MISMATCH', 'NONE']);
    assert.equal(saved[0].cleanedAmount, 100);
    assert.equal(saved[0].mappedCategory, 'FREIGHT_LOGISTICS');
    assert.equal(saved[1].estimatedEmissionsKgCo2e, 0);
    assert.equal(saved[1].currency, 'USD');
    assert.equal(saved[1].calculationStatus, 'NEEDS_REVIEW');
    assert.equal(data.summary.estimatedEmissionsKgCo2e, 68);
    const persisted = await LedgerBatch.findById(data.batchId).lean();
    assert.equal(persisted.summary.grossSpendAmount, null);
    assert.deepEqual(persisted.summary.spendByCurrency.map(s => s.coveragePercent), [50, 0]);
  });

  await t.test('TC-20 later factor resolves a tie for new uploads without changing earlier snapshots', async () => {
    await post(system, '/admin/emission-factors', { ...factors[0], confirmed: true, reason: 'New freight rate',
      factorCode: 'FREIGHT-V2', effectiveFrom: '2026-09-30',
      factorValueKgCo2e: 0.35, version: 'v2' });
    const { data } = await post(admin, upload, { ...meta, rows: [{ ...row, externalTxnId: 'new-factor' }] });
    const latest = await LedgerTransaction.findOne({ batchId: data.batchId });
    assert.equal(latest.emissionFactorSnapshot.version, 'v2');
    assert.equal(latest.estimatedEmissionsKgCo2e, 35);
    const historic = await LedgerTransaction.findOne({ externalTxnId: 'INV-1001', calculationStatus: 'CALCULATED' });
    assert.equal(historic.emissionFactorSnapshot.valueKgCo2ePerUnit, 0.42);
    assert.equal(new Date(historic.emissionFactorSnapshot.effectiveFrom).toISOString().slice(0, 10), '2026-01-01');
  });
  await verifyRules(t, ruleFixture);
  await verifyProjects(t, projectFixture);
});
