import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { AuditLog, Organization, User } from '../models/index.js';

export class SeedError extends Error {}

export async function recordCreation(doc, actor, session) {
  const snapshot = doc.toJSON();
  // Only keep account metadata in audit history.
  const afterSnapshot = doc instanceof User
    ? { organizationId: doc.organizationId, role: doc.role, status: doc.status, mustChangePassword: doc.mustChangePassword }
    : snapshot;
  await new AuditLog({
    organizationId: doc instanceof Organization ? doc._id : doc.organizationId ?? null,
    actorId: actor._id,
    actorRole: actor.role,
    actionType: 'SEED_CREATED',
    targetCollection: doc.constructor.collection.name,
    targetId: doc.id,
    afterSnapshot,
  }).save({ session });
}

export async function seedAdmin(email, password) {
  email = email?.trim().toLowerCase();
  if (!email || !password) throw new SeedError('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD.');
  if (password.length < 8 || !/[A-Z]/.test(password) || !/\d/.test(password) || bcrypt.truncates(password)) {
    throw new SeedError('Use at least 8 characters including an uppercase letter and digit, up to 72 bytes.');
  }
  const passwordHash = await bcrypt.hash(password, 12);
  return mongoose.connection.transaction(async session => {
    let org = await Organization.findOne({ isPlatformOrg: true }).session(session);
    const existing = await User.findOne({ email }).session(session);
    if (existing) {
      if (existing.role !== 'SYSTEM_ADMIN' || !org?._id.equals(existing.organizationId)) {
        throw new SeedError('Email already belongs to a different account. No changes made.');
      }
      return 0;
    }
    if (await User.exists({ role: 'SYSTEM_ADMIN' }).session(session)) {
      throw new SeedError('A system administrator already exists. Use its original email.');
    }

    const createOrg = !org;
    // Stable bootstrap identity prevents concurrent first runs creating two platform tenants.
    if (createOrg) {
      org = await new Organization({
        _id: '000000000000000000000001', name: 'Carbon Ledger Platform', isPlatformOrg: true,
      }).save({ session });
    }
    if (org.status !== 'ACTIVE') throw new SeedError('The platform organization is inactive.');
    const admin = await new User({
      organizationId: org._id, fullName: 'System Administrator', email, passwordHash,
      role: 'SYSTEM_ADMIN', mustChangePassword: true,
    }).save({ session });
    if (createOrg) await recordCreation(org, admin, session);
    await recordCreation(admin, admin, session);
    return 1;
  });
}
