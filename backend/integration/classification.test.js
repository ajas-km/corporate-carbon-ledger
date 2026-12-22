import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { CategoryMappingRule, LedgerTransaction } from '../src/models/index.js';
import { rules } from '../src/seed/rules.js';
import { parseSample } from '../src/services/ledger.js';
import { classifyLedger } from '../src/services/classification.js';

test('Step 5 · rule-based classification with isolated organizations', async t => {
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
  const batch = await parseSample({ reportingPeriod: '2026-Q3', currency: 'INR', excludeTax: true });
  const custom = { ruleKind: 'CATEGORY', ruleName: 'Local override', priority: 10, keywordsOrPattern: ['cargo'],
    confidenceScore: 0.75, targetCategory: 'PACKAGING' };
  await CategoryMappingRule.insertMany([...rules, { ...custom, ...scope, isActive: false }, { ...custom, ...other }]);
  const { rows } = await classifyLedger(scope, batch);
  assert.deepEqual(rows.map(r => r.mappedCategory ?? r.exclusionReason), [
    'FREIGHT_LOGISTICS', 'RAW_MATERIALS_METALS', 'PACKAGING', 'CLOUD_IT_SERVICES',
    'TAX_OR_DUTY', 'UNMAPPED', 'BUSINESS_TRAVEL',
  ]);
  const mapped = rows.filter(r => r.mappingSource === 'RULE_ENGINE');
  assert.deepEqual(mapped.map(r => r.mappingConfidence), [0.92, 0.90, 0.88, 0.86, 0.85]);
  assert.equal(mapped.reduce((sum, r) => sum + r.cleanedAmount, 0), 1541650);
  assert.equal(rows[4].calculationStatus, 'EXCLUDED');
  assert.equal(rows[5].reviewReason, 'LOW_CONFIDENCE');
  assert.equal(rows[5].classification.outcome, 'NO_MATCH');
  assert.equal(rows[5].cleanedAmount, 180400);
  assert.deepEqual((await classifyLedger(scope, batch)).rows, rows);
  t.diagnostic('Sample: 5 classified, INV-1005 excluded, INV-1006 needs review. Classified spend INR 1541650.');
  const local = await classifyLedger(other, batch);
  assert.equal(local.rows[0].mappedCategory, 'PACKAGING');
  assert.equal(local.rows[0].classification.ruleName, 'Local override');
  await CategoryMappingRule.create({ ...custom, ...other, priority: 1, confidenceScore: 0.74 });
  const low = await classifyLedger(other, batch);
  assert.equal(low.rows[0].classification.outcome, 'BELOW_THRESHOLD');
  assert.equal(low.rows[0].calculationStatus, 'NEEDS_REVIEW');
  assert.equal(await LedgerTransaction.countDocuments(), 0);
  t.diagnostic('Organization wins tied priority. 0.75 accepted. First match at 0.74 requires review.');
});
