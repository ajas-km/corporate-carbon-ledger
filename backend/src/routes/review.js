import { reviewView } from '../services/reviewVisibility.js';
import { evidence } from '../services/evidence.js';
import mongoose from 'mongoose';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { requireCurrentActor } from '../services/access.js';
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

function propose(row, input, country, factors) {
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
  const [result] = calculateRows({ reportingPeriod: row.reportingPeriod,
    rows: [{ mappedCategory, currency: row.currency, cleanedAmount: row.cleanedAmount }] }, country, factors);
  if (result.calculationStatus !== 'CALCULATED') invalid('No unique applicable factor for this category, currency and period.');
  row.set(result);
}

const bulk = decision.omit({ updatedAt: true }).extend({
  action: z.enum(['CATEGORIZE', 'EXCLUDE']),
  txnIds: z.array(z.string().regex(/^[a-f0-9]{24}$/i).toLowerCase()).min(1).max(100),
  versions: z.array(z.iso.datetime()).min(1).max(100),
});
const bulkCommit = bulk.extend({ previewId: commit.shape.previewId });

export function review(req, res) {
  const save = req.method === 'PATCH';
  const { previewId, updatedAt, ...input } = validate(save ? commit : decision, req.body);
  return processReview(req, res, { input, previewId, ids: [objectId(req.params.txnId)], versions: [updatedAt], multiple: false });
}

export function bulkReview(req, res) {
  const save = !req.route.path.endsWith('/preview');
  const { previewId, txnIds, versions, ...input } = validate(save ? bulkCommit : bulk, req.body);
  if (new Set(txnIds).size !== txnIds.length || versions.length !== txnIds.length) {
    invalid('Select distinct transactions with one version per transaction.');
  }
  return processReview(req, res, { input, previewId, ids: txnIds, versions, multiple: true });
}

async function processReview(req, res, { input, previewId, ids, versions, multiple }) {
  const scope = req.scope;
  const actor = req.identity.user;
  const result = await mongoose.connection.transaction(async session => {
    await requireCurrentActor(actor, req.sessionVersion, session);
    const selected = await LedgerTransaction.find({ ...scope, _id: { $in: ids } }).session(session);
    if (selected.length !== ids.length) throw notFound();
    const byId = new Map(selected.map(row => [row.id, row]));
    const ordered = ids.map(id => byId.get(id));
    const first = ordered[0];
    if (ordered.some(row => !row.batchId.equals(first.batchId))) invalid('Select transactions from one batch.');
    if (ordered.some((row, i) => row.updatedAt.toISOString() !== versions[i])) stale();
    const batch = await LedgerBatch.findOne({ ...scope, _id: first.batchId }).session(session);
    if (!batch) throw notFound();
    const org = await Organization.findOne({ _id: scope.organizationId, status: 'ACTIVE' }).session(session);
    if (!org) throw forbidden();
    const factors = input.mappedCategory ? await EmissionFactor.find({
      category: input.mappedCategory, region: org.country, isActive: true,
    }).session(session).lean() : [];
    const changes = ordered.map(row => {
      const before = evidence(row.toObject());
      try {
        propose(row, input, org.country, factors);
      } catch (err) {
        if (multiple && err instanceof ApiError) invalid('Row ' + row.rowNumber + ' · ' + err.message);
        throw err;
      }
      row.set({ decisionReason: input.decisionReason, reviewNote: input.reviewNote, reviewedBy: actor.id });
      return { transactionId: row.id, invoice: row.externalTxnId || 'Row ' + row.rowNumber,
        before, after: evidence(row.toObject()) };
    });
    const rows = await LedgerTransaction.find({ ...scope, batchId: batch._id })
      .select('currency rawAmount cleanedAmount calculationStatus isExcluded exclusionReason estimatedEmissionsKgCo2e')
      .sort({ rowNumber: 1, _id: 1 }).session(session).lean();
    const summary = summarize(rows.map(item => byId.get(String(item._id)) ?? item));
    const status = summary.needsReviewRows ? 'PARTIAL_REVIEW' : 'COMPLETED';
    const token = createHash('sha256').update(JSON.stringify([
      multiple, actor.id, versions, input, batch.updatedAt, batch.__v, changes, summary,
    ])).digest('hex');
    const impact = { summary, status, previousTonnes: batch.summary.estimatedEmissionsTonnesCo2e,
      ...(multiple ? { changes, count: ids.length } : changes[0]) };
    if (!previewId) return { ...impact, previewId: token };
    if (previewId !== token) stale();
    // Share the retirement write boundary so a concurrent footprint change retries on a fresh snapshot.
    await Organization.updateOne({ _id: org._id }, { $inc: { __v: 1 } }, { session, timestamps: false });

    const now = new Date();
    for (const [i, row] of ordered.entries()) {
      row.reviewedAt = now;
      await row.save({ session });
      changes[i].after = evidence(row.toObject());
    }
    batch.set({ summary, status });
    batch.increment();
    await batch.save({ session });
    const snapshots = key => changes.map(change => ({ transactionId: change.transactionId, ...change[key] }));
    const audit = await new AuditLog({ ...scope, actorId: actor.id, actorRole: actor.role,
      actionType: multiple ? 'BULK_' + input.action : {
        CATEGORIZE: 'TRANSACTION_RECLASSIFIED', EXCLUDE: 'TRANSACTION_EXCLUDED', DEFER: 'TRANSACTION_DEFERRED',
      }[input.action],
      targetCollection: multiple ? 'ledger_batches' : 'ledger_transactions',
      targetId: multiple ? batch.id : first.id,
      beforeSnapshot: multiple ? snapshots('before') : changes[0].before,
      afterSnapshot: multiple ? snapshots('after') : changes[0].after,
    }).save({ session });
    for (const [i, change] of changes.entries()) {
      await new TransactionHistory({ ...scope, ...change, batchId: batch._id,
        vendor: ordered[i].vendorName, action: input.action, actorId: actor.id,
        actorName: actor.fullName, auditId: audit._id,
      }).save({ session });
    }
    return { ...impact, auditId: audit.id, ...(multiple ? { updatedCount: ids.length } :
      { after: changes[0].after, transaction: first }) };
  });
  success(req, res, reviewView(req.identity.user, result));
}

export async function history(req, res) {
  const { page, limit } = validate(z.strictObject({
    page: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().max(1000000)).default(1),
    limit: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().max(100)).default(25),
  }), req.query);
  const [records, total] = await Promise.all([
    TransactionHistory.find(req.scope).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    TransactionHistory.countDocuments(req.scope),
  ]);
  success(req, res, reviewView(req.identity.user, records), 200, { page, limit, total, totalPages: Math.ceil(total / limit) });
}
