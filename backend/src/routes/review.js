import mongoose from 'mongoose';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { AuditLog, EmissionFactor, LedgerBatch, LedgerTransaction, Organization, TransactionHistory } from '../models/index.js';
import { categories } from '../models/fields.js';
import { forbidden, notFound, objectId } from '../middleware/access.js';
import { ApiError, success } from '../middleware/http.js';
import { validate } from '../validators/auth.js';
import { calculateRows, summarize } from '../services/calculation.js';

const decision = z.strictObject({
  action: z.enum(['CATEGORIZE', 'EXCLUDE', 'DEFER']),
  mappedCategory: z.enum(categories).optional(),
  decisionReason: z.enum(LedgerTransaction.schema.path('decisionReason').enumValues),
  reviewNote: z.string().trim().max(400).default(''),
  updatedAt: z.iso.datetime(),
});
const commit = decision.extend({ previewId: z.string().regex(/^[a-f0-9]{64}$/) });
function invalid(message) { throw new ApiError(400, 'VALIDATION_ERROR', message); }
function stale() { throw new ApiError(409, 'STALE_REVIEW', 'The data changed. Reopen the transaction and preview again.'); }

function evidence(row) {
  const { mappedCategory, mappingSource, mappingConfidence, classification, calculationStatus,
    reviewReason, exclusionReason, decisionReason, reviewNote, reviewedAt, reviewedBy,
    emissionFactorSnapshot, estimatedEmissionsKgCo2e, estimatedEmissionsTonnesCo2e, cleanedAmount, currency } = row;
  return { mappedCategory, mappingSource, mappingConfidence, classification, calculationStatus,
    reviewReason, exclusionReason, decisionReason, reviewNote, reviewedAt, reviewedBy,
    emissionFactorSnapshot, estimatedEmissionsKgCo2e, estimatedEmissionsTonnesCo2e, cleanedAmount, currency };
}

async function propose(row, input, country, session) {
  const { action, mappedCategory, decisionReason, reviewNote } = input;
  if (row.isExcluded || !['CALCULATED', 'NEEDS_REVIEW'].includes(row.calculationStatus)) invalid('This row is not reviewable.');
  if ((action === 'CATEGORIZE') !== Boolean(mappedCategory)) invalid('Choose a category only for categorization.');
  if ((decisionReason === 'OTHER' || action === 'DEFER') && !reviewNote) invalid('Enter an explanation.');
  if (action === 'DEFER') {
    if (row.calculationStatus !== 'NEEDS_REVIEW') invalid('Only pending transactions can be deferred.');
    return;
  }
  row.set({ mappingSource: 'MANUAL_REVIEW', mappingConfidence: 1, classification: undefined,
    emissionFactorSnapshot: undefined, reviewReason: 'NONE' });
  if (action === 'EXCLUDE') {
    row.set({ isExcluded: true, calculationStatus: 'EXCLUDED', mappedCategory: 'UNMAPPED',
      exclusionReason: row.rawAmount <= 0 ? 'ZERO_OR_NEGATIVE_SPEND' : 'MANUAL_EXCLUSION',
      estimatedEmissionsKgCo2e: 0, estimatedEmissionsTonnesCo2e: 0 });
    return;
  }
  if (row.rawAmount <= 0) invalid('Zero or negative spend cannot be categorized.');
  const factors = await EmissionFactor.find({ category: mappedCategory, region: country, isActive: true }).session(session).lean();
  const [result] = calculateRows({ reportingPeriod: row.reportingPeriod,
    rows: [{ mappedCategory, currency: row.currency, cleanedAmount: row.cleanedAmount }] }, country, factors);
  if (result.calculationStatus !== 'CALCULATED') invalid('No unique applicable factor for this category, currency and period.');
  row.set(result);
}

export async function review(req, res) {
  const save = req.method === 'PATCH';
  const { previewId, ...input } = validate(save ? commit : decision, req.body);
  const scope = req.scope;
  const actor = req.identity.user;
  const id = objectId(req.params.txnId);
  const result = await mongoose.connection.transaction(async session => {
    const row = await LedgerTransaction.findOne({ ...scope, _id: id }).session(session);
    if (!row) throw notFound();
    if (row.updatedAt.toISOString() !== input.updatedAt) stale();
    const batch = await LedgerBatch.findOne({ ...scope, _id: row.batchId }).session(session);
    if (!batch) throw notFound();
    const org = await Organization.findOne({ _id: scope.organizationId, status: 'ACTIVE' }).session(session);
    if (!org) throw forbidden();
    const before = evidence(row.toObject());
    await propose(row, input, org.country, session);
    row.set({ decisionReason: input.decisionReason, reviewNote: input.reviewNote, reviewedBy: actor.id });
    const rows = await LedgerTransaction.find({ ...scope, batchId: batch._id })
      .select('currency rawAmount cleanedAmount calculationStatus isExcluded exclusionReason estimatedEmissionsKgCo2e')
      .sort({ rowNumber: 1, _id: 1 }).session(session).lean();
    const summary = summarize(rows.map(item => item._id.equals(row._id) ? row : item));
    const status = summary.needsReviewRows ? 'PARTIAL_REVIEW' : 'COMPLETED';
    const after = evidence(row.toObject());
    const token = createHash('sha256').update(JSON.stringify([id, actor.id, input, batch.updatedAt, after, summary])).digest('hex');
    const impact = { before, after, summary, status, previousTonnes: batch.summary.estimatedEmissionsTonnesCo2e };
    if (!save) return { ...impact, previewId: token };
    if (previewId !== token) stale();
    row.reviewedAt = new Date();
    await row.save({ session });
    batch.set({ summary, status });
    // Even a deferral must serialize against a simultaneous decision on this batch.
    batch.increment();
    await batch.save({ session });
    const saved = evidence(row.toObject());
    const audit = await new AuditLog({ ...scope, actorId: actor.id, actorRole: actor.role,
      actionType: { CATEGORIZE: 'TRANSACTION_RECLASSIFIED', EXCLUDE: 'TRANSACTION_EXCLUDED',
        DEFER: 'TRANSACTION_DEFERRED' }[input.action],
      targetCollection: 'ledger_transactions', targetId: id, beforeSnapshot: before, afterSnapshot: saved,
    }).save({ session });
    await new TransactionHistory({ ...scope, transactionId: id, batchId: batch._id,
      invoice: row.externalTxnId || 'Row ' + row.rowNumber, vendor: row.vendorName, action: input.action,
      actorId: actor.id, actorName: actor.fullName, auditId: audit._id, before, after: saved,
    }).save({ session });
    return { ...impact, after: saved, transaction: row, auditId: audit.id };
  });
  success(req, res, result);
}

export async function history(req, res) {
  const { page } = validate(z.strictObject({ page: z.coerce.number().int().min(1).max(1000000).default(1) }), req.query);
  const limit = 25;
  const [records, total] = await Promise.all([
    TransactionHistory.find(req.scope).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    TransactionHistory.countDocuments(req.scope),
  ]);
  success(req, res, records, 200, { page, limit, total, totalPages: Math.ceil(total / limit) });
}
