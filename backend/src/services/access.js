import mongoose from 'mongoose';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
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
  return { id, fullName, email, organizationId, role, status, lastLoginAt, mustChangePassword, accessVersion: user.__v ?? 0 };
}

// A request admitted before suspension may retry after reactivation.
export async function requireCurrentActor(actor, sessionVersion, session) {
  if (!Number.isSafeInteger(sessionVersion) || !await User.exists({
    _id: actor.id, organizationId: actor.organizationId, role: actor.role,
    status: 'ACTIVE', mustChangePassword: false, sessionVersion,
  }).session(session)) throw forbidden();
}

function accessTransaction(actor, scope, sessionVersion, operation) {
  return mongoose.connection.transaction(async session => {
    // Serialize access changes in this workspace. A count alone permits concurrent
    // transactions to each remove a different administrator from the same snapshot.
    const org = await Organization.findOneAndUpdate(
      { _id: scope.organizationId }, { $inc: { __v: 1 } }, { session, returnDocument: 'after', timestamps: false },
    );
    if (!org) throw notFound();
    if (org.status !== 'ACTIVE' || (org.isPlatformOrg && actor.role !== 'SYSTEM_ADMIN')) throw forbidden();
    await requireCurrentActor(actor, sessionVersion, session);
    return operation(session, org);
  });
}

function checkVersion(target, version) {
  if ((target.__v ?? 0) !== version) {
    throw new ApiError(409, 'STALE_ACCESS', 'Access changed since you opened this list. Refresh users and review the latest access.');
  }
}

export async function updateAccess(actor, scope, id, changes, sessionVersion) {
  return accessTransaction(actor, scope, sessionVersion, async (session, org) => {
    const target = await User.findOne({ _id: id, organizationId: org._id }).session(session);
    if (!target) throw notFound();
    if (changes.role === 'SYSTEM_ADMIN') throw forbidden();
    if (target.role === 'SYSTEM_ADMIN' &&
      (actor.role !== 'SYSTEM_ADMIN' || !org.isPlatformOrg)) throw forbidden();
    if (target.status === 'INVITED') throw forbidden();
    checkVersion(target, changes.accessVersion);

    const before = { role: target.role, status: target.status };
    const after = { role: changes.role ?? target.role, status: changes.status ?? target.status };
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
    if (before.status !== after.status && target.status === 'SUSPENDED') target.sessionVersion += 1;
    target.increment();
    await target.save({ session });
    await new AuditLog({
      organizationId: org._id, actorId: actor.id, actorRole: actor.role, actionType: 'USER_ACCESS_UPDATED',
      targetCollection: 'users', targetId: target.id, beforeSnapshot: before, afterSnapshot: after,
      reason: changes.reason,
    }).save({ session });
    return userView(target);
  });
}

export async function issueTemporaryPassword(actor, scope, sessionVersion, input, targetId = null) {
  if (input.role === 'SYSTEM_ADMIN' || targetId === actor.id) throw forbidden();
  // Hash outside the retriable transaction. Only return the secret after commit.
  const temporaryPassword = 'T9' + randomBytes(18).toString('base64url');
  const passwordHash = await bcrypt.hash(temporaryPassword, 12);
  return accessTransaction(actor, scope, sessionVersion, async (session, org) => {
    let target;
    let beforeSnapshot = null;
    if (targetId) {
      target = await User.findOne({ _id: targetId, organizationId: org._id }).session(session);
      if (!target) throw notFound();
      if (target.role === 'SYSTEM_ADMIN' || target.status !== 'ACTIVE') throw forbidden();
      checkVersion(target, input.accessVersion);
      beforeSnapshot = { mustChangePassword: target.mustChangePassword };
      target.sessionVersion += 1;
      target.increment();
    } else {
      target = new User({ organizationId: org._id, fullName: input.fullName, email: input.email, role: input.role });
    }
    target.passwordHash = passwordHash;
    target.mustChangePassword = true;
    await target.save({ session });
    await new AuditLog({
      organizationId: org._id, actorId: actor.id, actorRole: actor.role,
      actionType: targetId ? 'TEMPORARY_PASSWORD_REISSUED' : 'USER_PROVISIONED',
      targetCollection: 'users', targetId: target.id, reason: input.reason, beforeSnapshot,
      afterSnapshot: { role: target.role, status: target.status, mustChangePassword: true },
    }).save({ session });
    return { user: userView(target), temporaryPassword };
  });
}
