import { Schema, model } from 'mongoose';
import { amount, categories, choice, currency, exclusions, optionalText, period, reference, text, zero } from './fields.js';

const snapshot = new Schema({
  factorId: reference('EmissionFactor'),
  factorCode: text,
  effectiveFrom: Date,
  effectiveTo: Date,
  version: text,
  valueKgCo2ePerUnit: amount,
  unit: text,
  sourceName: text,
}, { _id: false });

function manual() { return this.mappingSource === 'MANUAL_REVIEW'; }

const schema = new Schema({
  organizationId: { ...reference('Organization'), index: true },
  batchId: { ...reference('LedgerBatch'), index: true },
  reportingPeriod: period,
  rowNumber: { type: Number, min: 1, max: 25000 },
  classification: {
    type: new Schema({
      outcome: choice(['MATCHED', 'BELOW_THRESHOLD', 'NO_MATCH', 'EXCLUDED']),
      ruleVersion: { type: Number, min: 0 }, scope: String, targetCategory: String,
      ruleId: reference('CategoryMappingRule', false), ruleName: String, priority: Number,
      score: Number, field: String, patternType: String,
    }, { _id: false }),
  },
  externalTxnId: optionalText,
  rowFingerprint: { ...text, match: /^[a-f0-9]{64}$/i },
  txnDate: { type: Date, required: true },
  vendorName: text,
  vendorKey: { ...text, lowercase: true },
  description: optionalText,
  accountCode: optionalText,
  rawAmount: { type: Number, required: true, validate: Number.isFinite },
  taxAmount: zero,
  cleanedAmount: amount,
  currency,
  isExcluded: { type: Boolean, required: true, default: false },
  exclusionReason: choice(['NONE', ...exclusions, 'MANUAL_EXCLUSION', 'DUPLICATE_ROW', 'ZERO_OR_NEGATIVE_SPEND',
    'SUPPRESSED_BY_ACTIVITY_DATA'], 'NONE'),
  reviewReason: choice(['NONE', 'ZERO_OR_NEGATIVE_SPEND', 'CURRENCY_MISMATCH',
    'LOW_CONFIDENCE', 'NO_MATCHING_FACTOR', 'AMBIGUOUS_FACTOR'], 'NONE'),
  mappedCategory: choice([...categories, 'UNMAPPED'], 'UNMAPPED'),
  mappingConfidence: { ...zero, max: 1 },
  mappingSource: choice(['RULE_ENGINE', 'MANUAL_REVIEW', 'DEFAULT_FALLBACK', 'NONE'], 'NONE'),
  calculationStatus: choice(['CALCULATED', 'NEEDS_REVIEW', 'EXCLUDED', 'ERROR'], 'NEEDS_REVIEW'),
  emissionFactorSnapshot: {
    type: snapshot,
    set: value => value && Object.keys(value).length === 0 ? undefined : value,
    required() { return this.calculationStatus === 'CALCULATED'; },
  },
  estimatedEmissionsKgCo2e: zero,
  estimatedEmissionsTonnesCo2e: zero,
  dataQualityTier: choice(['TIER_1_SPEND_ESTIMATE', 'TIER_2_REFINED_SPEND',
    'TIER_3_ACTIVITY_OVERRIDE'], 'TIER_1_SPEND_ESTIMATE'),
  reviewedBy: { ...reference('User', false), required: manual },
  reviewedAt: { type: Date, default: null, required: manual },
  // Keep the human rationale distinct from the automated queue trigger.
  decisionReason: {
    type: String,
    enum: ['INVOICE_VERIFIED', 'FINANCE_CONFIRMED', 'INCORRECT_CLASSIFICATION',
      'VENDOR_SERVICE_VERIFIED', 'ACCOUNTING_CORRECTION', 'OTHER'],
    required: manual,
  },
  reviewNote: { ...optionalText, maxLength: 400, required() { return this.decisionReason === 'OTHER'; } },
}, { timestamps: true, collection: 'ledger_transactions' });

schema.pre('validate', function () {
  const excluded = this.calculationStatus === 'EXCLUDED';
  if (excluded !== this.isExcluded || excluded !== (this.exclusionReason !== 'NONE')) {
    this.invalidate('exclusionReason', 'Exclusion status, flag and reason must agree');
  }
  if (this.calculationStatus === 'CALCULATED') {
    if (this.rawAmount <= 0 || this.mappedCategory === 'UNMAPPED') {
      this.invalidate('calculationStatus', 'Calculation requires positive spend and a category');
    }
  } else if (this.estimatedEmissionsKgCo2e || this.estimatedEmissionsTonnesCo2e) {
    this.invalidate('calculationStatus', 'Only calculated rows can contribute emissions');
  }
});
schema.index({ organizationId: 1, batchId: 1, calculationStatus: 1 });
schema.index({ organizationId: 1, mappedCategory: 1 });
schema.index({ organizationId: 1, vendorKey: 1 });
schema.index({ organizationId: 1, reportingPeriod: 1, calculationStatus: 1 });
schema.index({ organizationId: 1, rowFingerprint: 1 });
schema.index({ organizationId: 1, txnDate: -1 });

export const LedgerTransaction = model('LedgerTransaction', schema);
