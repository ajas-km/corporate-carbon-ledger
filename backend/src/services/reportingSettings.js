import mongoose from 'mongoose';
import { z } from 'zod';
import { AuditLog, LedgerBatch, OffsetRetirement, Organization } from '../models/index.js';
import { currencies } from '../models/fields.js';
import { forbidden } from '../middleware/access.js';
import { ApiError } from '../middleware/http.js';
import { requireCurrentActor } from './access.js';

const fields = {
  legalEntityCode: z.string().trim().max(80).regex(/^[^\u0000-\u001f\u007f]*$/, 'Use a single line.'),
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2,4}$/, 'Enter a country code of 2–4 letters.'),
  baseCurrency: z.enum(currencies),
  reportingFrameworkHint: z.enum(['BRSR_ALIGNED', 'CBAM_AWARE', 'GENERAL_GHG']),
  excludeTaxByDefault: z.boolean(),
};
export const preferenceKeys = Object.keys(fields);
export const reportingInput = z.strictObject(fields).partial().extend({
  confirmed: z.literal(true),
  reason: z.string().trim().min(1, 'Enter a reason.').max(500),
  settingsVersion: z.int().nonnegative(),
}).refine(data => preferenceKeys.some(key => Object.hasOwn(data, key)), 'Provide a reporting setting.');

function snapshot(org) {
  return Object.fromEntries(preferenceKeys.map(key => [key, org[key] ?? '']));
}

async function lockReason(org, session) {
  const budget = org.greenTreasuryBudget;
  if (budget.fiscalYear || budget.spentAmount || budget.allocatedAmount) return 'Treasury budget configured';
  const scope = { organizationId: org._id };
  if (await LedgerBatch.exists(scope).session(session)) return 'Ledger batch recorded';
  if (await OffsetRetirement.exists(scope).session(session)) return 'Simulated retirement recorded';
  return null;
}

export function reportingSettings(actor, version, input) {
  return mongoose.connection.transaction(async session => {
    await requireCurrentActor(actor, version, session);
    const org = await Organization.findOne({ _id: actor.organizationId, status: 'ACTIVE' })
      .select('+settingsVersion').session(session);
    if (!org) throw forbidden();
    const lockedBy = await lockReason(org, session);
    const before = snapshot(org);
    if (input) {
      if (input.settingsVersion !== org.settingsVersion) {
        throw new ApiError(409, 'STALE_SETTINGS', 'Settings changed. Reload settings and review the latest values.');
      }
      const changed = preferenceKeys.filter(key => Object.hasOwn(input, key) && input[key] !== before[key]);
      if (lockedBy && changed.some(key => key === 'country' || key === 'baseCurrency')) {
        throw new ApiError(409, 'REPORTING_BASIS_LOCKED', lockedBy + '. Country and base currency are locked. Reload settings.');
      }
      if (changed.length) {
        // Concurrent ingestion, budget and retirement writes touch this same organization.
        // A transaction retry reevaluates the lock and the settings version.
        for (const key of changed) org[key] = input[key];
        org.settingsVersion += 1;
        await org.save({ session });
        await new AuditLog({
          organizationId: org._id, actorId: actor.id, actorRole: actor.role, actionType: 'REPORTING_SETTINGS_UPDATED',
          targetCollection: 'organizations', targetId: org.id, reason: input.reason,
          beforeSnapshot: before, afterSnapshot: snapshot(org),
        }).save({ session });
      }
    }
    return { id: org.id, name: org.name, settingsVersion: org.settingsVersion, lockedBy, ...snapshot(org) };
  });
}
