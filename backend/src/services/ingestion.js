import { createHash, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { AuditLog, EmissionFactor, LedgerBatch, LedgerTransaction, Organization } from '../models/index.js';
import { forbidden } from '../middleware/access.js';
import { requireCurrentActor } from './access.js';
import { prepareImportRow } from '../validators/importRow.js';
import { parseLedger } from './ledger.js';
import { classifyLedger } from './classification.js';
import { calculateRows, periodEnd, summarize } from './calculation.js';

export async function ingest(scope, actor, input, settings, sessionVersion = actor.sessionVersion) {
  const fileFingerprint = createHash('sha256').update(input.bytes).digest('hex');
  const month = new Date().toISOString().slice(0, 7).replace('-', '');
  const batchCode = 'BATCH-' + month + '-' + randomBytes(8).toString('hex').toUpperCase();
  return mongoose.connection.transaction(async session => {
    // Serialize imports for this organization. A write conflict retries the whole
    // transaction on a fresh snapshot, including the lookup for prior rows.
    const org = await Organization.findOneAndUpdate(
      { _id: scope.organizationId, status: 'ACTIVE' }, { $inc: { __v: 1 } },
      { session, returnDocument: 'after', timestamps: false },
    ).lean();
    if (!org) throw forbidden();
    await requireCurrentActor(actor, sessionVersion, session);
    const parsed = parseLedger(input, settings, org);
    const { reportingPeriod, currency, excludeTax } = parsed;
    const classified = await classifyLedger(scope, parsed, session);
    const asOf = periodEnd(reportingPeriod);
    const factors = await EmissionFactor.find({
      isActive: true, region: org.country, methodologyType: 'SPEND_BASED',
      effectiveFrom: { $lte: asOf }, $or: [{ effectiveTo: null }, { effectiveTo: { $gte: asOf } }],
    }).session(session).lean();
    const rows = calculateRows(classified, org.country, factors);
    const summary = summarize(rows);
    const status = summary.needsReviewRows ? 'PARTIAL_REVIEW' : 'COMPLETED';
    const batch = await new LedgerBatch({
      ...scope, uploadedBy: actor.id, batchCode, fileName: input.filename, fileFingerprint,
      reportingPeriod, currency, excludeTax, status, summary,
    }).save({ session });
    for (let start = 0; start < rows.length; start += 1000) {
      const now = new Date();
      const chunk = rows.slice(start, start + 1000).map((row, i) => prepareImportRow(row, batch, start + i + 1, now));
      await LedgerTransaction.insertMany(chunk, { session, ordered: true, lean: true });
    }
    await new AuditLog({
      ...scope, actorId: actor.id, actorRole: actor.role, actionType: 'BATCH_UPLOADED',
      targetCollection: 'ledger_batches', targetId: batch.id,
      afterSnapshot: { batchCode, reportingPeriod, currency, excludeTax, status, summary, fileFingerprint },
    }).save({ session });
    return { batchId: batch.id, batchCode, fileName: batch.fileName, reportingPeriod, status, summary };
  });
}
