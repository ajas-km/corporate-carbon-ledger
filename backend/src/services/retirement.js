import { createHash, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { permissionsFor } from '../config/permissions.js';
import { forbidden } from '../middleware/access.js';
import { ApiError } from '../middleware/http.js';
import { AuditLog, OffsetRetirement, Organization, User } from '../models/index.js';
import { minorUnits } from './budget.js';
import { offsetProvider } from './offsetProvider.js';
import { evaluateQuote, quoteInput } from './quote.js';

export const retirementInput = quoteInput.extend({
  confirmed: z.literal(true),
  requestId: z.uuid().toLowerCase(),
  previewId: z.string().regex(/^[a-f0-9]{64}$/),
  beneficiaryName: z.string().trim().max(160)
    .refine(value => value.length !== 1, 'Use at least two characters or leave the beneficiary blank.').default(''),
  retirementReason: z.string().trim().max(300).default(''),
});

const suffix = () => randomBytes(12).toString('hex').toUpperCase();
const stale = () => new ApiError(409, 'STALE_QUOTE', 'Terms changed. Preview and confirm again.');

function receipt(record) {
  const { _id, projectId, projectSnapshot, fiscalYear, offsetProviderMode = 'LOCAL_MOCK', retirementCode,
    certificateSerial, reportingPeriod, tonnesRetired, pricePerTonneSnapshot, totalCost,
    currency, status, beneficiaryName, retirementReason, retiredAt } = record;
  return {
    retirementId: _id, projectId, projectSnapshot, fiscalYear, offsetProviderMode, retirementCode,
    certificateSerial, reportingPeriod, tonnesRetired, pricePerTonneSnapshot, totalCost,
    currency, status, beneficiaryName, retirementReason, retiredAt,
    notice: 'Simulation only. No real purchase, registry retirement, credit ownership or compliance claim.',
  };
}

export async function executeRetirement(actor, version, scope, input) {
  const key = { organizationId: scope.organizationId, executedBy: actor.id, requestId: input.requestId };
  const requestDigest = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  return mongoose.connection.transaction(async session => {
    const user = await User.findOne({ _id: actor.id, organizationId: scope.organizationId,
      role: actor.role, status: 'ACTIVE', sessionVersion: version }).session(session).lean();
    if (!user || !permissionsFor(user).includes('treasury.retire')) throw forbidden();

    // Check for a committed retry before evaluating balances changed by the first request.
    const previous = await OffsetRetirement.findOne(key).session(session).lean();
    if (previous) {
      if (previous.requestDigest !== requestDigest) {
        throw new ApiError(409, 'REQUEST_ID_REUSED', 'This request ID belongs to a different confirmation.');
      }
      return { receipt: receipt(previous), replay: true };
    }

    const { quote, org, project } = await evaluateQuote(scope, input, session, true);
    if (actor.role === 'SYSTEM_ADMIN' && !org.isPlatformOrg) throw forbidden();
    if (!quote.withinFootprint) throw new ApiError(422, 'OFFSET_EXCEEDS_FOOTPRINT', 'Quantity exceeds the remaining footprint.');
    if (!quote.hasInventory) throw new ApiError(422, 'INSUFFICIENT_INVENTORY', 'Insufficient simulated inventory.');
    if (!quote.isAffordable) throw new ApiError(422, 'INSUFFICIENT_BUDGET', 'Insufficient treasury budget.');
    if (quote.previewId !== input.previewId) throw stale();

    const budget = org.greenTreasuryBudget;
    const spentAmount = (minorUnits(budget.spentAmount) + minorUnits(quote.totalCost)) / 100;
    // Every retirement writes the same organization as imports, reviews and recalculations.
    // Concurrent changes cause MongoDB to retry the entire callback, including all eligibility checks.
    const updated = await Organization.updateOne({
      _id: org._id, status: 'ACTIVE', 'greenTreasuryBudget.spentAmount': budget.spentAmount,
      'greenTreasuryBudget.allocatedAmount': { $gte: spentAmount },
    }, { $set: { 'greenTreasuryBudget.spentAmount': spentAmount } }, { session, runValidators: true });
    if (updated.modifiedCount !== 1) throw stale();
    await offsetProvider.retire(project, quote, session);

    const { registry } = quote.projectSnapshot;
    const retiredAt = new Date();
    const record = await new OffsetRetirement({
      ...key, requestDigest, projectId: project._id, fiscalYear: budget.fiscalYear,
      projectSnapshot: quote.projectSnapshot,
      offsetProviderMode: quote.offsetProviderMode, reportingPeriod: quote.reportingPeriod,
      retirementCode: 'RET-' + retiredAt.toISOString().slice(0, 7).replace('-', '') + '-' + suffix(),
      certificateSerial: 'CERT-' + registry + '-' + retiredAt.getUTCFullYear() + '-' + suffix(),
      status: 'RETIRED', retiredAt, tonnesRetired: quote.tonnesToRetire,
      pricePerTonneSnapshot: quote.pricePerTonne, totalCost: quote.totalCost, currency: quote.currency,
      beneficiaryName: input.beneficiaryName || org.name, retirementReason: input.retirementReason,
    }).save({ session });
    const result = receipt(record.toObject());
    await new AuditLog({
      organizationId: org._id, actorId: actor.id, actorRole: user.role, actionType: 'OFFSET_RETIRED',
      targetCollection: 'offset_retirements', targetId: record.id,
      beforeSnapshot: { availableTonnes: project.availableTonnes, spentAmount: budget.spentAmount,
        remainingAmount: quote.budgetRemaining, remainingFootprint: quote.remainingUnoffsetTonnes },
      afterSnapshot: { ...result, availableTonnes: quote.availableTonnesAfter, spentAmount,
        remainingAmount: quote.budgetRemainingAfter, remainingFootprint: quote.remainingUnoffsetTonnesAfter },
    }).save({ session });
    return { receipt: result, replay: false };
  }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
}

// Keep historical filter choices independent of the live catalog and current ledger.
export async function retirementHistory(scope, { projectId, reportingPeriod, page, limit }, audit) {
  const organizationId = new mongoose.Types.ObjectId(scope.organizationId);
  const filter = {};
  if (projectId) filter.projectId = new mongoose.Types.ObjectId(projectId);
  if (reportingPeriod) filter.reportingPeriod = reportingPeriod;
  const [result] = await OffsetRetirement.aggregate([
    { $match: { organizationId, status: 'RETIRED' } },
    { $sort: { retiredAt: -1, _id: -1 } },
    { $facet: {
      records: [{ $match: filter }, { $skip: (page - 1) * limit }, { $limit: limit }],
      count: [{ $match: filter }, { $count: 'total' }],
      projects: [
        { $group: { _id: '$projectId', name: { $first: '$projectSnapshot.name' },
          code: { $first: '$projectSnapshot.projectCode' } } },
        { $sort: { name: 1, _id: 1 } },
      ],
      periods: [{ $group: { _id: '$reportingPeriod' } }, { $sort: { _id: -1 } }],
    } },
  ]);
  const total = result.count[0]?.total ?? 0;
  const logs = audit && result.records.length ? await AuditLog.find({
    organizationId, actionType: 'OFFSET_RETIRED', targetCollection: 'offset_retirements',
    targetId: { $in: result.records.map(r => String(r._id)) },
  }).select('targetId').lean() : [];
  const evidence = new Map(logs.map(log => [log.targetId, log._id]));
  const records = result.records.map(r => ({
    ...receipt(r), ...(audit && { actorId: r.executedBy, auditId: evidence.get(String(r._id)) }),
  }));
  return {
    data: { records, projects: result.projects, periods: result.periods.map(p => p._id) },
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}
