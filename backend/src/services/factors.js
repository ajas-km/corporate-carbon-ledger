import mongoose from 'mongoose';
import { z } from 'zod';
import { AuditLog, EmissionFactor, Organization } from '../models/index.js';
import { categories, currencies } from '../models/fields.js';
import { forbidden, notFound } from '../middleware/access.js';
import { ApiError } from '../middleware/http.js';
import { requireCurrentActor } from './access.js';

const confirmation = { confirmed: z.literal(true), reason: z.string().trim().min(1).max(500) };
const line = max => z.string().trim().min(1).max(max).regex(/^[^\u0000-\u001f\u007f]+$/);
const day = z.iso.date().transform(value => new Date(value));
const basis = {
  factorCode: line(60).min(3).toUpperCase(),
  category: z.enum(categories),
  methodologyType: z.enum(['SPEND_BASED', 'ACTIVITY_BASED']).default('SPEND_BASED'),
  region: line(16).min(2).toUpperCase(),
  currencyOrUnit: line(24),
  factorValueKgCo2e: z.number().nonnegative().lt(2 ** 46),
  version: line(24),
  sourceName: line(160).min(2),
  effectiveFrom: day,
};
const lifecycle = { isActive: z.boolean(), effectiveTo: day.nullable() };
export const factorKeys = [...Object.keys(basis), ...Object.keys(lifecycle), 'lifecycleVersion'];
export const publishFactor = z.strictObject({
  ...basis, ...confirmation, isActive: lifecycle.isActive.default(true), effectiveTo: lifecycle.effectiveTo.default(null),
}).refine(f => f.methodologyType !== 'SPEND_BASED' || currencies.includes(f.currencyOrUnit),
  { path: ['currencyOrUnit'], message: 'Use a supported currency for spend-based factors.' });
export const editFactor = z.strictObject(lifecycle).partial().extend({
  ...confirmation, lifecycleVersion: z.int().nonnegative(),
}).refine(f => f.isActive !== undefined || f.effectiveTo !== undefined, 'Provide a lifecycle change.');

function snapshot(factor) {
  return Object.fromEntries(factorKeys.map(key => [key, factor[key]]));
}

export async function listFactors({ page, limit, ...filter }) {
  const [records, total] = await Promise.all([
    EmissionFactor.find(filter).sort({ effectiveFrom: -1, factorCode: 1 }).skip((page - 1) * limit).limit(limit),
    EmissionFactor.countDocuments(filter),
  ]);
  return { data: records.map(f => ({ id: f.id, ...snapshot(f) })),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export function saveFactor(actor, sessionVersion, input, id) {
  return mongoose.connection.transaction(async session => {
    // All registry writers touch the same platform record before checking for ties.
    const platform = await Organization.findOneAndUpdate(
      { isPlatformOrg: true }, { $inc: { __v: 1 } }, { sort: { _id: 1 }, session, timestamps: false });
    if (!platform || platform.status !== 'ACTIVE' || !platform._id.equals(actor.organizationId) ||
        actor.role !== 'SYSTEM_ADMIN') throw forbidden();
    await requireCurrentActor(actor, sessionVersion, session);
    const { reason, confirmed, lifecycleVersion, ...values } = input;
    const factor = id ? await EmissionFactor.findById(id).session(session)
      : new EmissionFactor({ ...values, createdBy: actor.id });
    if (!factor) throw notFound();
    const before = id ? snapshot(factor) : null;
    if (id) {
      if (factor.lifecycleVersion !== lifecycleVersion) {
        throw new ApiError(409, 'STALE_FACTOR', 'Reload the factor and review the latest lifecycle.');
      }
      factor.set(values);
      if (!factor.isModified()) return { id, ...before };
      factor.lifecycleVersion++;
    }
    if (factor.effectiveTo && factor.effectiveTo < factor.effectiveFrom) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'End date precedes start date.');
    }
    const { category, region, methodologyType, currencyOrUnit, effectiveFrom } = factor;
    if (factor.isActive && await EmissionFactor.exists({
      _id: { $ne: factor._id }, category, region, methodologyType, currencyOrUnit, effectiveFrom, isActive: true,
    }).session(session)) {
      throw new ApiError(409, 'FACTOR_CONFLICT', 'An active factor already has this basis and start date.');
    }
    await factor.save({ session });
    const after = snapshot(factor);
    await new AuditLog({
      organizationId: platform._id, actorId: actor.id, actorRole: actor.role, reason,
      actionType: id ? 'FACTOR_UPDATED' : 'FACTOR_CREATED', targetCollection: 'emission_factors',
      targetId: factor.id, beforeSnapshot: before, afterSnapshot: after,
    }).save({ session });
    return { id: factor.id, ...after };
  });
}
