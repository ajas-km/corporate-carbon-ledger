import mongoose from 'mongoose';
import { z } from 'zod';
import { AuditLog, EmissionFactor, Organization, LedgerTransaction } from '../models/index.js';
import { forbidden } from '../middleware/access.js';
import { ApiError } from '../middleware/http.js';
import { requireCurrentActor } from './access.js';
import { disclosure } from '../config/disclosures.js';

const defaults = { reviewDays: 7, factorDays: 30, policyVersion: 0 };
export const policyKeys = Object.keys(defaults);
const days = z.int().min(1).max(365);
export const policyChange = z.strictObject({
  reviewDays: days, factorDays: days, policyVersion: z.int().nonnegative(),
  confirmed: z.literal(true), reason: z.string().trim().min(1).max(500),
});
const day = 86400000;
const utcDay = () => Math.floor(Date.now() / day) * day;

async function current() {
  const org = await Organization.findOne({ isPlatformOrg: true }).select('platformPolicy').lean();
  return org?.platformPolicy ?? defaults;
}

export async function reviewWarning(query) {
  const { reviewDays } = await current();
  // The entire import date at the threshold is overdue, regardless of time of day.
  const asOf = new Date();
  const cutoff = new Date((Math.floor(asOf.getTime() / day) - reviewDays + 1) * day);
  // Aggregations do not cast tenant and batch IDs. Match the same typed filters as the page.
  const match = LedgerTransaction.find(query).cast(LedgerTransaction);
  const groups = await LedgerTransaction.aggregate([
    { $match: match },
    { $group: {
      _id: '$reviewReason', count: { $sum: 1 },
      overdue: { $sum: { $cond: [{ $lt: ['$createdAt', cutoff] }, 1, 0] } },
    } },
    { $sort: { _id: 1 } },
  ]);
  return {
    asOf, reviewDays, cutoff, overdue: groups.reduce((sum, group) => sum + group.overdue, 0),
    reasons: groups.map(group => ({ reason: group._id ?? 'NONE', count: group.count })),
  };
}

export async function platformView() {
  const policy = await current();
  const today = utcDay();
  const window = { $gte: new Date(today), $lt: new Date(today + (policy.factorDays + 1) * day) };
  const notices = await EmissionFactor.aggregate([
    { $match: { isActive: true, $or: [{ effectiveFrom: window }, { effectiveTo: window }] } },
    { $project: { factorCode: 1, events: [
      { kind: 'Starts', date: '$effectiveFrom' }, { kind: 'Ends', date: '$effectiveTo' },
    ] } },
    { $unwind: '$events' }, { $match: { 'events.date': window } },
    { $sort: { 'events.date': 1, factorCode: 1, 'events.kind': 1 } },
    { $project: { _id: 0, factorCode: 1, kind: '$events.kind', date: '$events.date' } },
  ]);
  return { policy, notices, disclosure };
}

export function savePolicy(actor, sessionVersion, input) {
  return mongoose.connection.transaction(async session => {
    const org = await Organization.findOneAndUpdate(
      { _id: actor.organizationId, isPlatformOrg: true, status: 'ACTIVE' },
      { $inc: { __v: 1 } }, { session, timestamps: false }).select('+platformPolicy');
    if (!org || actor.role !== 'SYSTEM_ADMIN') throw forbidden();
    await requireCurrentActor(actor, sessionVersion, session);
    const before = org.platformPolicy?.toObject() ?? defaults;
    const { policyVersion, reviewDays, factorDays, reason } = input;
    if (before.policyVersion !== policyVersion) {
      throw new ApiError(409, 'STALE_POLICY', 'Platform settings changed. Reload settings and review again.');
    }
    if (before.reviewDays === reviewDays && before.factorDays === factorDays) return before;
    const after = { reviewDays, factorDays, policyVersion: policyVersion + 1 };
    await Organization.updateOne({ _id: org._id }, { $set: { platformPolicy: after } }, { session, runValidators: true });
    await new AuditLog({
      organizationId: org._id, actorId: actor.id, actorRole: actor.role, reason,
      actionType: 'PLATFORM_SETTINGS_UPDATED', targetCollection: 'organizations', targetId: org.id,
      beforeSnapshot: before, afterSnapshot: after,
    }).save({ session });
    return after;
  });
}
