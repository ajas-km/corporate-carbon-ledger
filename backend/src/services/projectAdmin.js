import mongoose from 'mongoose';
import { z } from 'zod';
import { AuditLog, OffsetProject, OffsetRetirement, Organization } from '../models/index.js';
import { currencies } from '../models/fields.js';
import { forbidden, notFound } from '../middleware/access.js';
import { ApiError } from '../middleware/http.js';
import { requireCurrentActor } from './access.js';
import { minorUnits } from './budget.js';

const line = max => z.string().trim().max(max).regex(/^[^\p{Cc}]*$/u);
const choice = key => z.enum(OffsetProject.schema.path(key).enumValues);
const quantity = z.number().nonnegative().lt(2 ** 46);
const identity = {
  projectCode: line(40).min(3).toUpperCase(),
  name: line(160).min(2),
  registry: choice('registry'),
  projectType: choice('projectType'),
  country: line(80).min(2),
  region: line(80).default(''),
  vintageYear: z.int().min(2015).max(2035),
  currency: z.enum(currencies).default('INR'),
  totalIssuedTonnes: quantity,
  description: z.string().trim().max(1000).default(''),
};
const terms = {
  pricePerTonne: quantity.min(0.01),
  availableTonnes: quantity,
  verificationStatus: choice('verificationStatus'),
  isActive: z.boolean(),
};
const confirmation = { confirmed: z.literal(true), reason: z.string().trim().min(1).max(500) };
export const createProject = z.strictObject({
  ...identity, ...terms, ...confirmation,
  verificationStatus: terms.verificationStatus.default('VERIFIED'), isActive: terms.isActive.default(true),
}).refine(p => p.availableTonnes <= p.totalIssuedTonnes,
  { path: ['availableTonnes'], message: 'Opening availability cannot exceed issuance.' });
export const editProject = z.strictObject(terms).partial().extend({
  ...confirmation, projectVersion: z.int().nonnegative(),
}).refine(p => Object.keys(terms).some(key => Object.hasOwn(p, key)), 'Provide a project change.');
export const adminProjectFilters = {
  projectCode: identity.projectCode.optional(),
  verificationStatus: terms.verificationStatus.optional(),
  isActive: z.enum(['true', 'false']).transform(value => value === 'true').optional(),
};
export const projectKeys = [...Object.keys(identity), ...Object.keys(terms), 'projectVersion'];
const local = { providerSource: 'SEED_CATALOG' };

function snapshot(project) {
  return Object.fromEntries(projectKeys.map(key => [key, project[key]]));
}

// Sum across all organizations without loading tenant records into the admin response.
// Round up any legacy fractional hundredth once, so it cannot be reissued.
async function retiredUnits(ids, session) {
  const totals = await OffsetRetirement.aggregate([
    { $match: { projectId: { $in: ids }, status: 'RETIRED' } },
    { $group: { _id: '$projectId', tonnes: { $sum: { $toDecimal: '$tonnesRetired' } } } },
    { $project: { units: { $ceil: { $multiply: ['$tonnes', 100] } } } },
  ]).session(session);
  return new Map(totals.map(row => [String(row._id), Number(row.units.toString())]));
}

function ceiling(project, retired) {
  return Math.max(0, minorUnits(project.totalIssuedTonnes) - (retired.get(project.id) ?? 0));
}

function view(project, limit) {
  return { id: project.id, ...snapshot(project), maximumAvailableTonnes: limit / 100, offsetProviderMode: 'LOCAL_MOCK' };
}

export function listLocalProjects({ page, limit, ...filters }) {
  return mongoose.connection.transaction(async session => {
    const filter = { ...local, ...filters };
    const rows = await OffsetProject.find(filter).sort({ projectCode: 1 }).skip((page - 1) * limit).limit(limit).session(session);
    const total = await OffsetProject.countDocuments(filter).session(session);
    const retired = await retiredUnits(rows.map(p => p._id), session);
    return { data: rows.map(p => view(p, ceiling(p, retired))),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }, { readConcern: { level: 'snapshot' } });
}

export function saveLocalProject(actor, sessionVersion, input, id) {
  return mongoose.connection.transaction(async session => {
    const platform = await Organization.findOneAndUpdate(
      { _id: actor.organizationId, isPlatformOrg: true, status: 'ACTIVE' },
      { $inc: { __v: 1 } }, { session, timestamps: false });
    if (!platform || actor.role !== 'SYSTEM_ADMIN') throw forbidden();
    await requireCurrentActor(actor, sessionVersion, session);
    const { confirmed, reason, projectVersion, ...values } = input;
    const project = id ? await OffsetProject.findOne({ _id: id, ...local }).session(session)
      : new OffsetProject({ ...values, ...local });
    if (!project) throw notFound();
    if (id && project.projectVersion !== projectVersion) {
      throw new ApiError(409, 'STALE_PROJECT', 'Reload the project. Its terms or inventory have changed.');
    }
    const before = id ? snapshot(project) : null;
    const cap = id ? ceiling(project, await retiredUnits([project._id], session)) : minorUnits(project.totalIssuedTonnes);
    if (id) project.set(values);
    if (minorUnits(project.availableTonnes) > cap) {
      throw new ApiError(422, 'PROJECT_STOCK_LIMIT', 'Availability exceeds issuance less successful retirements.');
    }
    if (id && !project.isModified()) return view(project, cap);
    // Retirement writes this same document and increments the same revision. On a
    // conflict MongoDB retries with a new snapshot and rechecks the revision and cap.
    if (id) project.projectVersion++;
    await project.save({ session });
    await new AuditLog({
      organizationId: platform._id, actorId: actor.id, actorRole: actor.role, reason,
      actionType: id ? 'PROJECT_UPDATED' : 'PROJECT_CREATED', targetCollection: 'offset_projects',
      targetId: project.id, beforeSnapshot: before, afterSnapshot: snapshot(project),
    }).save({ session });
    return view(project, cap);
  });
}
