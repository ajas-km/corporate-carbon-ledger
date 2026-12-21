import mongoose from 'mongoose';
import { AuditLog, Organization, User } from '../models/index.js';
import { forbidden, notFound } from '../middleware/access.js';
import { ApiError } from '../middleware/http.js';

export async function scopedRecord(Model, scope, id) {
  const result = await Model.findOne({ _id: id, organizationId: scope.organizationId }).lean();
  if (!result) throw notFound();
  return result;
}

export function userView(user) {
  const { id, fullName, email, organizationId, role, status, lastLoginAt, mustChangePassword } = user;
  return { id, fullName, email, organizationId, role, status, lastLoginAt, mustChangePassword };
}

export async function updateAccess(actor, scope, id, changes) {
  return mongoose.connection.transaction(async session => {
    // Serialize access changes in this workspace. A count alone permits concurrent
    // transactions to each remove a different administrator from the same snapshot.
    const org = await Organization.findOneAndUpdate(
      { _id: scope.organizationId }, { $inc: { __v: 1 } }, { session, returnDocument: 'after', timestamps: false },
    );
    if (!org) throw notFound();
    const current = await User.findOne({ _id: actor.id, organizationId: actor.organizationId,
      role: actor.role, status: 'ACTIVE', mustChangePassword: false }).session(session);
    if (!current) throw forbidden();
    const target = await User.findOne({ _id: id, organizationId: org._id }).session(session);
    if (!target) throw notFound();
    if ((target.role === 'SYSTEM_ADMIN' || changes.role === 'SYSTEM_ADMIN') &&
      (actor.role !== 'SYSTEM_ADMIN' || !org.isPlatformOrg)) throw forbidden();

    const before = { role: target.role, status: target.status };
    const after = { ...before, ...changes };
    const protectedRole = org.isPlatformOrg ? 'SYSTEM_ADMIN' : 'ORG_ADMIN';
    if (before.role === protectedRole && before.status === 'ACTIVE' &&
        (after.role !== protectedRole || after.status !== 'ACTIVE')) {
      const other = await User.exists({ organizationId: org._id, _id: { $ne: target._id },
        role: protectedRole, status: 'ACTIVE' }).session(session);
      if (!other) throw new ApiError(409, 'LAST_ADMIN_PROTECTED', 'Keep at least one active administrator.');
    }

    if (before.role === after.role && before.status === after.status) return userView(target);
    target.role = after.role;
    target.status = after.status;
    if (target.status === 'SUSPENDED') target.sessionVersion += 1;
    await target.save({ session });
    await new AuditLog({
      organizationId: org._id, actorId: actor.id, actorRole: actor.role, actionType: 'USER_ACCESS_UPDATED',
      targetCollection: 'users', targetId: target.id, beforeSnapshot: before, afterSnapshot: after,
    }).save({ session });
    return userView(target);
  });
}
