import { Schema, model } from 'mongoose';
import { choice, currency, period, reference, text, uniqueCode, zero } from './fields.js';

const count = { ...zero, max: 25000, validate: Number.isInteger };
const schema = new Schema({
  organizationId: reference('Organization'),
  uploadedBy: reference('User'),
  batchCode: uniqueCode,
  fileName: text,
  fileFingerprint: { type: String, match: /^[a-f0-9]{64}$/ },
  reportingPeriod: period,
  currency,
  excludeTax: { type: Boolean, required: true },
  status: choice(['UPLOADED', 'PROCESSING', 'COMPLETED', 'PARTIAL_REVIEW', 'FAILED'], 'UPLOADED'),
  summary: {
    totalRows: count,
    excludedRows: count,
    calculatedRows: count,
    needsReviewRows: count,
    duplicateRows: count,
    spendByCurrency: { type: [new Schema({
      currency, grossSpendAmount: { type: Number, required: true, validate: Number.isFinite },
      eligibleSpendAmount: zero, calculatedSpendAmount: zero,
      coveragePercent: { type: Number, min: 0, max: 100, default: null },
    }, { _id: false })], default: undefined },
    grossSpendAmount: { type: Number, default: 0, validate: v => v === null || Number.isFinite(v) },
    eligibleSpendAmount: { type: Number, min: 0, default: 0 },
    calculatedSpendAmount: { type: Number, min: 0, default: 0 },
    estimatedEmissionsKgCo2e: zero,
    estimatedEmissionsTonnesCo2e: zero,
  },
  errorLog: [String],
}, { timestamps: true, collection: 'ledger_batches' });
schema.index({ organizationId: 1, reportingPeriod: 1 });
schema.index({ organizationId: 1, createdAt: -1 });

export const LedgerBatch = model('LedgerBatch', schema);
