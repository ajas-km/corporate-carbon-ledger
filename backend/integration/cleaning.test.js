import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { CategoryMappingRule, LedgerTransaction } from '../src/models/index.js';
import { rules } from '../src/seed/rules.js';
import { parseSample } from '../src/services/ledger.js';
import { cleanLedger } from '../src/services/cleaning.js';

test('Step 4 · clean validated sample using isolated organization rules', async t => {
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
  const scope = { organizationId: new mongoose.Types.ObjectId().toHexString() };
  const other = { organizationId: new mongoose.Types.ObjectId().toHexString() };
  const sample = await parseSample({ reportingPeriod: '2026-Q3', currency: 'INR', excludeTax: true });
  const custom = { ...rules[3], keywordsOrPattern: ['FastTrack'], priority: 1 };
  await CategoryMappingRule.insertMany([...rules, { ...custom, ...other }, { ...custom, ...scope, isActive: false }]);
  const { rows } = await cleanLedger(scope, sample);
  assert.deepEqual(rows.map(r => r.cleanedAmount), [205000, 984000, 147600, 114800, 0, 180400, 90250]);
  assert.equal(rows.reduce((sum, r) => sum + r.cleanedAmount, 0), 1722050);
  assert.equal(rows.filter(r => r.isExcluded).length, 1);
  assert.equal(rows[4].exclusionReason, 'TAX_OR_DUTY');
  assert.equal(rows[4].estimatedEmissionsKgCo2e, 0);
  assert.equal(rows[4].rawAmount, 318600);
  assert.equal(rows[0].rawAmount, 250000);
  assert.equal(rows[0].taxAmount, 45000);
  t.diagnostic('Tax excluded: INV-1001 = INR 205000. Six invoices total INR 1722050. INV-1005 excluded as TAX_OR_DUTY.');
  const included = await cleanLedger(scope, { ...sample, excludeTax: false });
  assert.equal(included.rows[0].cleanedAmount, 250000);
  assert.equal(included.rows[4].exclusionReason, 'TAX_OR_DUTY');
  assert.equal((await cleanLedger(other, sample)).rows[0].exclusionReason, 'NON_EMISSION_TRANSFER');
  assert.equal(await LedgerTransaction.countDocuments(), 0);
  t.diagnostic('Tax included: INV-1001 = INR 250000. GST remittance still excluded. Organization rules isolated.');

  await LedgerTransaction.create({ ...rows[4], ...scope, batchId: new mongoose.Types.ObjectId(),
    reportingPeriod: sample.reportingPeriod });
  const replay = await cleanLedger(scope, sample);
  assert.equal(replay.rows[4].exclusionReason, 'DUPLICATE_ROW');
  assert.equal(await LedgerTransaction.countDocuments(), 1);
  const credits = await cleanLedger(scope, { ...sample, rows: [0, -5000].map(rawAmount => ({ ...sample.rows[0], rawAmount })) });
  assert.ok(credits.rows.every(r => r.reviewReason === 'ZERO_OR_NEGATIVE_SPEND' && r.cleanedAmount === 0));
  t.diagnostic('Duplicate takes priority. Zero and negative spend go to review with zero cleaned spend.');
});
