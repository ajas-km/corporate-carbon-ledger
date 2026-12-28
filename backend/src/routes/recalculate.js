import { reviewView } from '../services/reviewVisibility.js';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import mongoose from 'mongoose';
import { z } from 'zod';
import { requireCurrentActor } from '../services/access.js';
import { AuditLog, EmissionFactor, LedgerBatch, LedgerTransaction, Organization, TransactionHistory } from '../models/index.js';
import { forbidden, notFound, objectId } from '../middleware/access.js';
import { ApiError, success } from '../middleware/http.js';
import { validate } from '../validators/auth.js';
import { cleanRows } from '../services/cleaning.js';
import { classifyRows } from '../services/classification.js';
import { calculateRows, summarize } from '../services/calculation.js';
import { activeRules } from '../services/ruleMatching.js';
import { evidence } from '../services/evidence.js';

const options = z.strictObject({
  forceReclassify: z.boolean().default(false),
  reason: z.string().trim().max(400).default(''),
});
const confirmation = options.extend({
  previewId: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  confirmed: z.boolean().optional(),
});
const actionType = 'BATCH_RECALCULATED';
const manual = row => !row.isExcluded && row.mappingSource === 'MANUAL_REVIEW';
const stale = () => new ApiError(409, 'STALE_BATCH', 'The batch or calculation basis changed. Preview again.');

async function rebuild(scope, batch, rows, country, force, session) {
  const exclusions = await activeRules(scope, 'EXCLUSION', session);
  const rules = await activeRules(scope, 'CATEGORY', session);
  const factors = await EmissionFactor.find({ region: country, methodologyType: 'SPEND_BASED', isActive: true })
    .session(session).lean();
  // Stored rows already have a duplicate decision. Never compare an invoice with itself.
  const inputs = rows.map(({ vendorName, accountCode, description, rawAmount, taxAmount, currency }) => ({
    vendorName, accountCode, description, rawAmount, taxAmount, currency,
    mappedCategory: 'UNMAPPED', mappingSource: 'NONE', mappingConfidence: 0, reviewReason: 'NONE',
  }));
  const cleaned = cleanRows(inputs, batch.excludeTax, exclusions);
  const automatic = classifyRows(cleaned, rules);
  const candidates = automatic.map((candidate, i) => {
    const old = rows[i];
    if (old.isExcluded) return old;
    if (!manual(old) || force) return candidate;
    // A manual category takes priority even if an exclusion rule was added later.
    const [retained] = cleaned[i].isExcluded ? cleanRows([inputs[i]], batch.excludeTax, []) : [cleaned[i]];
    return { ...retained, mappingSource: old.mappingSource, mappedCategory: old.mappedCategory,
      mappingConfidence: old.mappingConfidence };
  });
  return calculateRows({ reportingPeriod: batch.reportingPeriod, rows: candidates }, country, factors);
}

// Normalize ObjectIds and absent optional fields before comparing rule and factor evidence.
function snapshot(row) {
  return JSON.parse(JSON.stringify({ ...evidence(row), isExcluded: row.isExcluded }));
}

export async function recalculate(req, res) {
  const preview = req.route.path.endsWith('/preview');
  const { forceReclassify, reason, previewId, confirmed } = validate(preview ? options : confirmation, req.body ?? {});
  if (forceReclassify && (!reason || (!preview && (!confirmed || !previewId)))) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Forced reclassification needs a reason, preview and explicit confirmation.');
  }
  if (confirmed === false) throw new ApiError(400, 'VALIDATION_ERROR', 'Confirmation was declined.');
  const id = objectId(req.params.batchId);
  const scope = req.scope;
  const actor = req.identity.user;
  const result = await mongoose.connection.transaction(async session => {
    await requireCurrentActor(actor, req.sessionVersion, session);
    const batch = await LedgerBatch.findOne({ ...scope, _id: id }).session(session);
    if (!batch) throw notFound();
    if (!['PARTIAL_REVIEW', 'COMPLETED'].includes(batch.status)) {
      throw new ApiError(409, 'BATCH_UNAVAILABLE', 'Only processed batches can be recalculated.');
    }
    const org = await Organization.findOne({ _id: scope.organizationId, status: 'ACTIVE' }).session(session);
    if (!org) throw forbidden();
    const rows = await LedgerTransaction.find({ ...scope, batchId: id }).sort({ rowNumber: 1, _id: 1 }).session(session).lean();
    if (!rows.length || rows.length !== batch.summary.totalRows) throw stale();
    const next = await rebuild(scope, batch, rows, org.country, forceReclassify, session);
    const summary = summarize(next);
    const status = summary.needsReviewRows ? 'PARTIAL_REVIEW' : 'COMPLETED';
    const changes = [];
    const hash = createHash('sha256').update(JSON.stringify([id, actor.id, batch.__v, batch.updatedAt, forceReclassify, reason]));
    for (const [i, old] of rows.entries()) {
      if (old.isExcluded) continue;
      const before = snapshot(old);
      const proposed = { ...old, ...next[i], classification: next[i].classification,
        emissionFactorSnapshot: next[i].emissionFactorSnapshot };
      if (manual(old) && forceReclassify) {
        Object.assign(proposed, { reviewedAt: null, reviewedBy: null, decisionReason: undefined, reviewNote: '' });
      }
      const after = snapshot(proposed);
      if (isDeepStrictEqual(before, after)) continue;
      hash.update(JSON.stringify([old._id, old.updatedAt, before, after]));
      changes.push({ old, before, after });
    }
    const token = hash.update(JSON.stringify(summary)).digest('hex');
    const impact = { batchId: id, batchCode: batch.batchCode, previous: batch.summary.toObject(), summary, status,
      changedRows: changes.length, manualRows: rows.filter(manual).length, forceReclassify, reason };
    if (preview) return { ...impact, previewId: token };
    if (previewId && previewId !== token) throw stale();
    // Share the retirement write boundary so a concurrent footprint change retries on a fresh snapshot.
    await Organization.updateOne({ _id: org._id }, { $inc: { __v: 1 } }, { session, timestamps: false });
    const audit = await new AuditLog({ ...scope, actorId: actor.id, actorRole: actor.role, actionType,
      targetCollection: 'ledger_batches', targetId: id,
      beforeSnapshot: { summary: impact.previous, status: batch.status },
      afterSnapshot: { ...impact, actorName: actor.fullName },
    }).save({ session });
    for (let start = 0; start < changes.length; start += 500) {
      const chunk = changes.slice(start, start + 500);
      const writes = chunk.map(({ old, after }) => {
        const unset = {};
        for (const key of ['classification', 'emissionFactorSnapshot', 'decisionReason']) {
          if (!(key in after) && old[key] !== undefined) unset[key] = 1;
        }
        return { updateOne: { filter: { ...scope, batchId: id, _id: old._id, updatedAt: old.updatedAt },
          update: { $set: after, $unset: unset } } };
      });
      const written = await LedgerTransaction.bulkWrite(writes, { session });
      if (written.matchedCount !== chunk.length) throw stale();
      await TransactionHistory.insertMany(chunk.map(({ old, before, after }) => ({
        ...scope, transactionId: old._id, batchId: id, invoice: old.externalTxnId || 'Row ' + old.rowNumber,
        vendor: old.vendorName, actorId: actor.id, actorName: actor.fullName, auditId: audit._id,
        action: forceReclassify ? 'FORCE_RECLASSIFY' : 'RECALCULATE', recalculationReason: reason, before, after,
      })), { session, ordered: true });
    }
    batch.set({ summary, status });
    batch.increment();
    await batch.save({ session });
    return { ...impact, auditId: audit.id };
  });
  success(req, res, reviewView(req.identity.user, result));
}

export async function recalculations(req, res) {
  const targetId = objectId(req.params.batchId);
  if (!await LedgerBatch.exists({ ...req.scope, _id: targetId })) throw notFound();
  const events = await AuditLog.find({ ...req.scope, targetId, actionType, targetCollection: 'ledger_batches' })
    .sort({ createdAt: -1, _id: -1 }).limit(5).select('createdAt afterSnapshot').lean();
  const runs = events.map(event => ({ ...event.afterSnapshot, createdAt: event.createdAt }));
  success(req, res, reviewView(req.identity.user, runs));
}
