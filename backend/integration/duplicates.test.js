import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { LedgerTransaction } from '../src/models/LedgerTransaction.js';
import { parseSample } from '../src/services/ledger.js';
import { detectDuplicates } from '../src/services/duplicates.js';

test('Step 3 · duplicate detection in an isolated replica-set database', async t => {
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
  await LedgerTransaction.init();
  const scope = { organizationId: new mongoose.Types.ObjectId().toHexString() };
  const other = { organizationId: new mongoose.Types.ObjectId().toHexString() };
  const settings = { reportingPeriod: '2026-Q3', currency: 'INR', excludeTax: true };
  const { rows } = await parseSample(settings);
  const duplicates = results => results.filter(r => r.exclusionReason === 'DUPLICATE_ROW').length;
  async function remember(results, tenant = scope) {
    const batchId = new mongoose.Types.ObjectId();
    await LedgerTransaction.insertMany(results.map(row => ({
      ...tenant, batchId, reportingPeriod: settings.reportingPeriod, cleanedAmount: 0, ...row,
    })));
  }

  const first = await detectDuplicates(scope, rows);
  assert.equal(duplicates(first), 0);
  await remember(first);
  const replay = await detectDuplicates(scope, rows);
  assert.equal(duplicates(replay), 7);
  for (const [i, row] of replay.entries()) {
    assert.equal(row.rawAmount, rows[i].rawAmount);
    assert.equal(row.calculationStatus, 'EXCLUDED');
    assert.equal(row.isExcluded, true);
    assert.equal(row.cleanedAmount, 0);
    assert.equal(row.estimatedEmissionsKgCo2e, 0);
    assert.equal(row.estimatedEmissionsTonnesCo2e, 0);
  }
  assert.equal(await LedgerTransaction.countDocuments(), 7);
  await remember(replay);
  assert.equal(await LedgerTransaction.countDocuments(), 14);
  t.diagnostic('Sample: 7 new, replay: 7 excluded, both sets retained in test fixtures');

  const changed = rows.map((row, i) => i < 3 ? row : { ...row, currency: 'USD' });
  assert.equal(duplicates(await detectDuplicates(scope, changed)), 3);
  assert.equal(duplicates(await detectDuplicates(other, rows)), 0);
  // Even a matching key stored under another tenant must not be returned.
  await remember([first[0]], other);
  await LedgerTransaction.deleteMany({ ...scope, rowFingerprint: first[0].rowFingerprint });
  assert.equal(duplicates(await detectDuplicates(scope, [rows[0]])), 0);
  t.diagnostic('Mixed replay: 3 excluded, 4 new. Other organization: 7 new');

  const pair = await detectDuplicates(scope, [rows[0], rows[0]]);
  assert.equal(duplicates(pair), 0);
  assert.notEqual(pair[0].rowFingerprint, pair[1].rowFingerprint);
  await remember(pair);
  const many = Array(25000).fill(rows[0]);
  const results = await detectDuplicates(scope, many);
  assert.equal(new Set(results.map(r => r.rowFingerprint)).size, 25000);
  assert.equal(duplicates(results), 2);
  await remember([results.at(-1)]);
  const next = await detectDuplicates(scope, many);
  assert.equal(duplicates(next), 3);
  assert.equal(next.at(-1).exclusionReason, 'DUPLICATE_ROW');
  t.diagnostic('Fresh pair: 2 distinct. 25,000 occurrences: matches found in first and last chunks');
});
