import mongoose from 'mongoose';
import { z } from 'zod';
import { currencies } from '../models/fields.js';
import { AuditLog, Organization, User } from '../models/index.js';
import { forbidden, notFound } from '../middleware/access.js';
import { ApiError } from '../middleware/http.js';

const treasuryNumbers = new Set(['allocatedAmount', 'tonnesToRetire', 'pricePerTonne', 'availableTonnes',
  'totalIssuedTonnes', 'vintageYear', 'projectVersion']);

// Compare the original JSON token before accepting a rounded JavaScript number.
export function treasuryReviver(key, value, context) {
  if (!treasuryNumbers.has(key) || typeof value !== 'number') return value;
  const token = context?.source;
  if (!token || !/^\d{1,14}(?:\.\d{1,2})?$/.test(token)) return null;
  return minorUnits(token) === minorUnits(value) ? value : null;
}

export function minorUnits(amount) {
  // Older model records can contain fractions of a cent. Round those for display only.
  if (typeof amount === 'number' && !/^\d+(?:\.\d{1,2})?$/.test(String(amount))) return Math.round(amount * 100);
  const [whole, fraction = ''] = String(amount).split('.');
  return Number(whole + fraction.padEnd(2, '0'));
}

export const budgetInput = z.strictObject({
  allocatedAmount: z.number().nonnegative().lt(2 ** 46),
  currency: z.enum(currencies),
  fiscalYear: z.string().trim().regex(/^FY[1-9]\d{3}-\d{2}$/)
    .refine(year => (Number(year.slice(2, 6)) + 1) % 100 === Number(year.slice(-2)),
      'Use consecutive years such as FY2026-27.'),
});

export function budgetView({ allocatedAmount = 0, spentAmount = 0, currency, fiscalYear } = {}) {
  const balance = minorUnits(allocatedAmount) - minorUnits(spentAmount);
  return { allocatedAmount, spentAmount, currency, fiscalYear, remainingAmount: Math.max(0, balance) / 100 };
}

export async function updateBudget(actor, scope, input, sessionVersion) {
  return mongoose.connection.transaction(async session => {
    const org = await Organization.findOne({ _id: scope.organizationId, status: 'ACTIVE' }).session(session);
    if (!org) throw notFound();
    const current = await User.exists({ _id: actor.id, organizationId: org._id, role: actor.role,
      status: 'ACTIVE', mustChangePassword: false, sessionVersion }).session(session);
    if (!current) throw forbidden();

    const before = budgetView(org.greenTreasuryBudget);
    if (input.allocatedAmount < before.spentAmount) {
      throw new ApiError(422, 'BUDGET_BELOW_SPENT', 'Allocation cannot be below the amount already spent.');
    }
    if (before.spentAmount > 0 && (input.currency !== before.currency || input.fiscalYear !== before.fiscalYear)) {
      throw new ApiError(422, 'BUDGET_LOCKED', 'Currency and fiscal year cannot change after spending begins.');
    }
    if (Object.entries(input).every(([key, value]) => before[key] === value)) return before;
    org.greenTreasuryBudget = { ...input, spentAmount: before.spentAmount };
    await org.save({ session });
    const after = budgetView(org.greenTreasuryBudget);
    await new AuditLog({
      organizationId: org._id, actorId: actor.id, actorRole: actor.role, actionType: 'BUDGET_UPDATED',
      targetCollection: 'organizations', targetId: org.id, beforeSnapshot: before, afterSnapshot: after,
    }).save({ session });
    return after;
  });
}
