import { Types } from 'mongoose';
import { z } from 'zod';
import { LedgerTransaction } from '../models/LedgerTransaction.js';
import { categories, currencies, exclusions, period } from '../models/fields.js';

// Only server-generated, first-import rows are allowed here. Review edits still
// use document validation. Lean insertMany does no casting or validation itself.
const id = z.instanceof(Types.ObjectId);
const text = z.string().trim().min(1);
const amount = z.number().nonnegative();
const score = z.number().min(0).max(1);
const match = {
  ruleId: z.string().regex(/^[a-f0-9]{24}$/i).transform(s => new Types.ObjectId(s)),
  ruleName: text, priority: z.int().positive(), ruleVersion: z.int().nonnegative(),
  scope: z.enum(['GLOBAL', 'ORGANIZATION']), field: text, patternType: text,
};
const rule = z.discriminatedUnion('outcome', [
  z.strictObject({ outcome: z.literal('NO_MATCH') }),
  z.strictObject({ ...match, outcome: z.literal('EXCLUDED') }),
  z.strictObject({ ...match, outcome: z.enum(['MATCHED', 'BELOW_THRESHOLD']), score, targetCategory: z.enum(categories) }),
]);
const factor = z.strictObject({
  effectiveFrom: z.date().optional(), effectiveTo: z.date().nullable().optional(),
  factorId: id, factorCode: text, version: text, valueKgCo2ePerUnit: amount, unit: text, sourceName: text,
});
const imported = z.strictObject({
  organizationId: id, batchId: id, reportingPeriod: z.string().regex(period.match),
  rowNumber: z.int().min(1).max(25000), rowFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  txnDate: z.iso.date().transform(s => new Date(s)), vendorName: text, vendorKey: text.toLowerCase(),
  externalTxnId: z.string().trim(), description: z.string().trim(), accountCode: z.string().trim(),
  rawAmount: z.number(), taxAmount: amount, cleanedAmount: amount, currency: z.enum(currencies),
  isExcluded: z.boolean(), exclusionReason: z.enum(['NONE', 'DUPLICATE_ROW', ...exclusions]),
  reviewReason: z.enum(LedgerTransaction.schema.path('reviewReason').enumValues).default('NONE'),
  classification: rule.optional(), mappedCategory: z.enum(['UNMAPPED', ...categories]).default('UNMAPPED'),
  mappingConfidence: score.default(0), mappingSource: z.enum(['RULE_ENGINE', 'NONE']).default('NONE'),
  calculationStatus: z.enum(['EXCLUDED', 'NEEDS_REVIEW', 'CALCULATED']),
  emissionFactorSnapshot: factor.optional(), estimatedEmissionsKgCo2e: amount, estimatedEmissionsTonnesCo2e: amount,
}).refine(row => {
  const excluded = row.calculationStatus === 'EXCLUDED';
  if (exclusions.includes(row.exclusionReason) !== (row.classification?.outcome === 'EXCLUDED')) return false;
  if (row.exclusionReason === 'DUPLICATE_ROW' && row.classification) return false;
  if (row.isExcluded !== excluded || excluded !== (row.exclusionReason !== 'NONE')) return false;
  if ((row.calculationStatus === 'NEEDS_REVIEW') !== (row.reviewReason !== 'NONE')) return false;
  if (row.calculationStatus === 'CALCULATED') {
    return row.rawAmount > 0 && row.mappedCategory !== 'UNMAPPED' && !!row.emissionFactorSnapshot &&
      row.mappingSource === 'RULE_ENGINE' && row.classification?.outcome === 'MATCHED';
  }
  return !row.emissionFactorSnapshot && !row.estimatedEmissionsKgCo2e && !row.estimatedEmissionsTonnesCo2e;
});

export function prepareImportRow(row, batch, rowNumber, now) {
  const document = imported.parse({
    ...row, organizationId: batch.organizationId, batchId: batch._id, reportingPeriod: batch.reportingPeriod, rowNumber,
  });
  LedgerTransaction.applyDefaults(document);
  return { ...document, createdAt: now, updatedAt: now, __v: 0 };
}
