import test from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { LedgerTransaction } from '../src/models/index.js';
import { prepareImportRow } from '../src/validators/importRow.js';

const batch = { organizationId: new Types.ObjectId(), _id: new Types.ObjectId(), reportingPeriod: '2026-Q3' };
const base = {
  txnDate: '2026-07-01', rowFingerprint: 'a'.repeat(64), externalTxnId: ' ABC ', vendorName: ' Demo ',
  vendorKey: 'demo', description: 'Freight', accountCode: '', currency: 'INR', rawAmount: 100, taxAmount: 0,
  cleanedAmount: 0, estimatedEmissionsKgCo2e: 0, estimatedEmissionsTonnesCo2e: 0,
  isExcluded: true, exclusionReason: 'DUPLICATE_ROW', calculationStatus: 'EXCLUDED',
};
const pending = { ...base, cleanedAmount: 100, isExcluded: false, exclusionReason: 'NONE',
  calculationStatus: 'NEEDS_REVIEW', reviewReason: 'LOW_CONFIDENCE', classification: { outcome: 'NO_MATCH' } };
const calculated = { ...pending, calculationStatus: 'CALCULATED', reviewReason: 'NONE',
  mappedCategory: 'FREIGHT_LOGISTICS', mappingSource: 'RULE_ENGINE', mappingConfidence: 0.92,
  classification: { outcome: 'MATCHED', ruleId: new Types.ObjectId().toString(), ruleName: 'Cargo',
    priority: 1, field: 'DESCRIPTION', patternType: 'KEYWORD_ANY', score: 0.92,
    scope: 'GLOBAL', ruleVersion: 0, targetCategory: 'FREIGHT_LOGISTICS' },
  estimatedEmissionsKgCo2e: 42, estimatedEmissionsTonnesCo2e: 0.042,
  emissionFactorSnapshot: { factorId: new Types.ObjectId(), factorCode: 'TEST', version: '1',
    valueKgCo2ePerUnit: 0.42, unit: 'kg_co2e_per_inr', sourceName: 'Demo' } };

test('bulk import produces the same document as Mongoose for each outcome', async () => {
  const now = new Date();
  const { score, targetCategory, ...match } = calculated.classification;
  const exclusion = { ...base, exclusionReason: 'TAX_OR_DUTY', classification: { ...match, outcome: 'EXCLUDED' } };
  for (const row of [base, pending, calculated, exclusion]) {
    const actual = prepareImportRow(row, batch, 1, now);
    const model = new LedgerTransaction({ ...row, _id: actual._id, __v: 0, createdAt: now, updatedAt: now,
      reportingPeriod: batch.reportingPeriod, batchId: batch._id, organizationId: batch.organizationId, rowNumber: 1 });
    await model.validate();
    assert.deepEqual(actual, model.toObject());
  }
});

test('bulk validation rejects inconsistent, incomplete and manual records before insertion', () => {
  for (const row of [{ ...base, isExcluded: false }, { ...pending, estimatedEmissionsKgCo2e: 1 },
    { ...base, exclusionReason: 'TAX_OR_DUTY' }, { ...base, classification: calculated.classification },
    { ...calculated, classification: { ...calculated.classification, ruleVersion: undefined } },
    { ...calculated, rawAmount: -1 }, { ...calculated, emissionFactorSnapshot: undefined },
    { ...calculated, mappingSource: 'MANUAL_REVIEW' }, { ...pending, reviewReason: 'NONE' },
    { ...calculated, mappedCategory: 'UNMAPPED' }, { ...base, rawAmount: Infinity }]) {
    assert.throws(() => prepareImportRow(row, batch, 1, new Date()), { name: 'ZodError' });
  }
});
