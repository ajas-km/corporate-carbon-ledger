import mongoose from 'mongoose';
import { AuditLog, Organization, User } from '../models/index.js';
import { forbidden, notFound } from '../middleware/access.js';
import { ApiError } from '../middleware/http.js';

const fields = 'name country baseCurrency status isPlatformOrg createdAt +statusVersion';

function summary(org) {
  const { id, name, country, baseCurrency, status, isPlatformOrg, createdAt, statusVersion = 0 } = org;
  return { id, name, country, baseCurrency, status, isPlatformOrg, createdAt, statusVersion };
}

export async function organizations({ page, limit }) {
  const [rows, total] = await Promise.all([
    Organization.find().select(fields).sort({ name: 1, _id: 1 }).skip((page - 1) * limit).limit(limit),
    Organization.countDocuments(),
  ]);
  return { data: rows.map(summary), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function organizationDetail(id) {
  const org = await Organization.findById(id).select(fields);
  if (!org) throw notFound();
  const [members, activeMembers] = await Promise.all([
    User.countDocuments({ organizationId: id }),
    User.countDocuments({ organizationId: id, status: 'ACTIVE' }),
  ]);
  return { ...summary(org), members, activeMembers };
}

export function setOrganizationStatus(actor, sessionVersion, id, { status, reason, statusVersion }) {
  return mongoose.connection.transaction(async session => {
    // Access changes also lock the platform organization. Recheck the caller on retries.
    const platform = await Organization.findOneAndUpdate(
      { _id: actor.organizationId, isPlatformOrg: true, status: 'ACTIVE' },
      { $inc: { __v: 1 } }, { session, timestamps: false },
    );
    if (!platform || !await User.exists({ _id: actor.id, organizationId: platform._id, role: 'SYSTEM_ADMIN',
      status: 'ACTIVE', mustChangePassword: false, sessionVersion }).session(session)) throw forbidden();
    const org = await Organization.findById(id).select(fields).session(session);
    if (!org) throw notFound();
    if (org.isPlatformOrg || org.status === 'ARCHIVED') throw forbidden();
    if (statusVersion !== (org.statusVersion ?? 0) || status === org.status) {
      throw new ApiError(409, 'STALE_ORGANIZATION', 'Organization status changed. Close and reopen the details to review it.');
    }
    const beforeSnapshot = { status: org.status };
    const suspend = status === 'SUSPENDED';
    // Writing the organization serializes this transition with tenant business writes.
    const updated = await Organization.findByIdAndUpdate(id,
      { $set: { status }, $inc: { statusVersion: 1 } },
      { session, returnDocument: 'after', runValidators: true }).select(fields);
    if (suspend) {
      await User.updateMany({ organizationId: id }, { $inc: { sessionVersion: 1, __v: 1 } },
        { session, timestamps: false });
    }
    await new AuditLog({
      organizationId: id, actorId: actor.id, actorRole: actor.role, targetCollection: 'organizations',
      targetId: id, actionType: suspend ? 'ORGANIZATION_SUSPENDED' : 'ORGANIZATION_REACTIVATED',
      reason, beforeSnapshot, afterSnapshot: { status },
    }).save({ session });
    return summary(updated);
  });
}
