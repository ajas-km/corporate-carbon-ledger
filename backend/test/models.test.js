import test from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import {
  Organization, User, LedgerBatch, LedgerTransaction, EmissionFactor, CategoryMappingRule,
  OffsetProject, OffsetRetirement, AuditLog,
} from '../src/models/index.js';

const organizationId = new Types.ObjectId();
const row = {
  organizationId, batchId: new Types.ObjectId(), reportingPeriod: '2026-Q3',
  vendorName: 'Apex Global Supply', vendorKey: 'apex global supply', txnDate: new Date(),
  rowFingerprint: 'a'.repeat(64), rawAmount: 220000, taxAmount: 39600, cleanedAmount: 180400,
};

async function invalid(doc, ...fields) {
  await assert.rejects(doc.validate(), error => {
    assert.equal(error.name, 'ValidationError');
    for (const field of fields) assert.ok(error.errors[field], field + ' should fail validation');
    return true;
  });
}

test('tenant references and credential defaults', async () => {
  for (const Model of [User, LedgerBatch, LedgerTransaction, OffsetRetirement]) {
    await invalid(new Model(), 'organizationId');
  }
  const user = new User({ organizationId, fullName: 'Demo Analyst', email: ' Analyst@Example.org ', passwordHash: 'fixture' });
  await user.validate();
  assert.equal(user.email, 'analyst@example.org');
  assert.equal(user.mustChangePassword, true);
  assert.equal(user.toJSON().passwordHash, undefined);
  assert.equal(user.role, 'SUSTAINABILITY_ANALYST');
  user.role = 'UNKNOWN';
  await invalid(user, 'role');
});

test('treasury limits and default currency', async () => {
  const org = new Organization({ name: 'Demo', baseCurrency: 'EUR' });
  await org.validate();
  assert.equal(org.greenTreasuryBudget.currency, 'EUR');
  org.greenTreasuryBudget.spentAmount = 1;
  await invalid(org, 'greenTreasuryBudget.spentAmount');
  await invalid(new OffsetProject({ totalIssuedTonnes: 10, availableTonnes: 11 }), 'availableTonnes');
  await invalid(new OffsetRetirement({ tonnesRetired: 0 }), 'tonnesRetired');
});

test('monthly and quarterly periods stay distinct, invalid boundaries fail', async () => {
  const batch = new LedgerBatch({ organizationId, uploadedBy: new Types.ObjectId(), fileName: 'sample.csv',
    batchCode: 'BATCH-1', reportingPeriod: '2026-09', excludeTax: false });
  await batch.validate();
  assert.equal(batch.summary.calculatedRows, 0);
  for (const value of ['2026-Q5', '2026-00', '2026-13', '2026']) {
    batch.reportingPeriod = value;
    await invalid(batch, 'reportingPeriod');
  }
  await new LedgerTransaction({ ...row, emissionFactorSnapshot: {} }).validate();
});

test('rule conditions separate classification from exclusion', async () => {
  const rule = new CategoryMappingRule({ ruleName: 'GST', keywordsOrPattern: ['2190'], patternType: 'EXACT_CODE' });
  await invalid(rule, 'targetCategory', 'matchField');
  rule.ruleKind = 'EXCLUSION';
  rule.matchField = 'ACCOUNT_CODE';
  await invalid(rule, 'exclusionReason');
  rule.exclusionReason = 'TAX_OR_DUTY';
  await rule.validate();
  assert.equal(rule.organizationId, null);
  rule.keywordsOrPattern = [];
  rule.confidenceScore = 1.1;
  await invalid(rule, 'keywordsOrPattern', 'confidenceScore');
});

test('manual exclusions require actor, time, rationale and notes for Other', async () => {
  const item = new LedgerTransaction({ ...row, mappingSource: 'MANUAL_REVIEW', calculationStatus: 'EXCLUDED',
    isExcluded: true, exclusionReason: 'NON_EMISSION_TRANSFER' });
  await invalid(item, 'decisionReason', 'reviewedBy', 'reviewedAt');
  Object.assign(item, { reviewedBy: new Types.ObjectId(), reviewedAt: new Date(), decisionReason: 'OTHER', reviewNote: ' ' });
  await invalid(item, 'reviewNote');
  item.reviewNote = 'Internal transfer';
  await item.validate();
  item.exclusionReason = 'NONE';
  await invalid(item, 'exclusionReason');
});

test('only calculated rows with a category, positive spend and factor evidence can contribute', async () => {
  const item = new LedgerTransaction({ ...row, estimatedEmissionsKgCo2e: 16236, estimatedEmissionsTonnesCo2e: 16.236 });
  await invalid(item, 'calculationStatus');
  item.calculationStatus = 'CALCULATED';
  await invalid(item, 'calculationStatus', 'emissionFactorSnapshot');
  item.mappedCategory = 'PROFESSIONAL_SERVICES';
  item.emissionFactorSnapshot = { factorId: new Types.ObjectId(), factorCode: 'EF-1', version: 'v1',
    valueKgCo2ePerUnit: 0.09, unit: 'kg_co2e_per_inr', sourceName: 'Illustrative' };
  await item.validate();
  item.rawAmount = -1;
  await invalid(item, 'calculationStatus');
});

test('factor validity windows and audit actor are required', async () => {
  await invalid(new EmissionFactor({ effectiveFrom: '2026-02-01', effectiveTo: '2026-01-01',
    category: 'UNMAPPED', factorValueKgCo2e: -1 }), 'effectiveTo', 'category', 'factorValueKgCo2e');
  await invalid(new AuditLog(), 'actorId', 'actorRole');
});
