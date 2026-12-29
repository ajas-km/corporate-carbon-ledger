import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { AuditLog, Organization, User } from '../models/index.js';
import { ApiError } from '../middleware/http.js';
import { permissionsFor } from '../config/permissions.js';

// Keep missing-account checks on the same password comparison path.
const dummyHash = bcrypt.hash(randomBytes(32).toString('hex'), 12);
const invalidSession = () => new ApiError(401, 'INVALID_SESSION', 'Please sign in again.');
const badCredentials = () => new ApiError(401, 'UNAUTHORIZED', 'Email or password is incorrect.');

function checkUser(user) {
  if (user?.status === 'SUSPENDED') {
    throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Contact an administrator.');
  }
  if (user?.status !== 'ACTIVE') throw invalidSession();
}

function profile(user, org) {
  if (org?.status === 'SUSPENDED') {
    throw new ApiError(403, 'ORGANIZATION_SUSPENDED', 'This organization is suspended. Contact the platform administrator.');
  }
  if (!org || org.status !== 'ACTIVE' || (user.role === 'SYSTEM_ADMIN' && !org.isPlatformOrg)) {
    throw new ApiError(403, 'FORBIDDEN', 'Workspace unavailable. Contact an administrator.');
  }
  return {
    permissions: permissionsFor(user, org),
    user: {
      id: user.id, fullName: user.fullName, email: user.email, role: user.role,
      organizationId: org.id, mustChangePassword: user.mustChangePassword,
    },
    organization: { id: org.id, name: org.name, baseCurrency: org.baseCurrency, country: org.country },
  };
}

async function audit(session, actor, actionType, beforeSnapshot, afterSnapshot, target = actor) {
  await new AuditLog({
    organizationId: actor.organizationId, actorId: actor.id, actorRole: actor.role,
    targetCollection: target instanceof Organization ? 'organizations' : 'users',
    targetId: target.id, actionType, beforeSnapshot, afterSnapshot,
  }).save({ session });
}

export async function register(input) {
  const passwordHash = await bcrypt.hash(input.password, 12);
  return mongoose.connection.transaction(async session => {
    const org = await new Organization({
      name: input.organizationName, country: input.country, baseCurrency: input.baseCurrency,
    }).save({ session });
    const user = await new User({
      organizationId: org._id, email: input.email, fullName: input.fullName,
      role: 'ORG_ADMIN', passwordHash, mustChangePassword: false, lastLoginAt: new Date(),
    }).save({ session });
    const identity = profile(user, org);
    await audit(session, user, 'ORGANIZATION_CREATED', null, identity.organization, org);
    await audit(session, user, 'USER_REGISTERED', null, { role: user.role, status: user.status });
    return { identity, version: user.sessionVersion };
  });
}

export async function login({ email, password }) {
  const candidate = await User.findOne({ email }).select('+passwordHash');
  const matches = await bcrypt.compare(password, candidate?.passwordHash ?? await dummyHash);
  if (!candidate || !matches) throw badCredentials();

  return mongoose.connection.transaction(async session => {
    // Recheck credentials inside the transaction in case a reset raced the comparison.
    const user = await User.findOne({ _id: candidate._id, passwordHash: candidate.passwordHash }).session(session);
    checkUser(user);
    const org = await Organization.findById(user.organizationId).session(session);
    const identity = profile(user, org);
    const previous = user.lastLoginAt;
    user.lastLoginAt = new Date();
    await user.save({ session });
    await audit(session, user, 'LOGIN', { lastLoginAt: previous }, { lastLoginAt: user.lastLoginAt });
    return { identity, version: user.sessionVersion };
  });
}

export async function resolveSession(id, version) {
  const user = await User.findById(id);
  checkUser(user);
  const identity = profile(user, await Organization.findById(user.organizationId));
  if (version !== user.sessionVersion) throw invalidSession();
  return identity;
}

export async function changePassword(id, version, { currentPassword, newPassword }) {
  const candidate = await User.findById(id).select('+passwordHash');
  if (!candidate || !await bcrypt.compare(currentPassword, candidate.passwordHash)) throw badCredentials();
  const passwordHash = await bcrypt.hash(newPassword, 12);
  return mongoose.connection.transaction(async session => {
    const user = await User.findById(id).session(session);
    checkUser(user);
    if (user.sessionVersion !== version) throw invalidSession();
    const org = await Organization.findById(user.organizationId).session(session);
    const before = { mustChangePassword: user.mustChangePassword };
    user.passwordHash = passwordHash;
    user.mustChangePassword = false;
    user.sessionVersion += 1;
    user.increment(); // Invalidate any pending administrator password reissue.
    await user.save({ session });
    const identity = profile(user, org);
    await audit(session, user, 'PASSWORD_CHANGED', before, { mustChangePassword: false });
    return { identity, version: user.sessionVersion };
  });
}

export function logout(identity) {
  return audit(null, identity.user, 'LOGOUT', { signedIn: true }, { signedIn: false });
}
