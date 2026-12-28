import { isDeepStrictEqual } from 'node:util';
import mongoose from 'mongoose';
import { z } from 'zod';
import { AuditLog, CategoryMappingRule, Organization } from '../models/index.js';
import { categories, exclusions } from '../models/fields.js';
import { forbidden, notFound } from '../middleware/access.js';
import { ApiError } from '../middleware/http.js';
import { validate } from '../validators/auth.js';
import { requireCurrentActor } from './access.js';
import { compilePattern } from './ruleMatching.js';
import { normalizeText } from './duplicates.js';

const fields = {
  ruleName: z.string().trim().min(2).max(120),
  ruleKind: z.enum(['CATEGORY', 'EXCLUSION']),
  priority: z.int().min(1).max(10000),
  matchField: z.enum(['VENDOR_AND_DESC', 'VENDOR_NAME', 'DESCRIPTION', 'ACCOUNT_CODE']),
  patternType: z.enum(['KEYWORD_ANY', 'REGEX', 'EXACT_CODE']),
  keywordsOrPattern: z.array(z.string().trim().min(1).max(120)).min(1).max(50),
  targetCategory: z.enum(categories).optional(),
  exclusionReason: z.enum(exclusions).optional(),
  confidenceScore: z.number().min(0).max(1),
  isActive: z.boolean(),
};
const defaults = {
  priority: 100, ruleKind: 'CATEGORY', matchField: 'VENDOR_AND_DESC',
  patternType: 'KEYWORD_ANY', confidenceScore: 0.9, isActive: true,
};
const confirmation = { confirmed: z.literal(true), reason: z.string().trim().min(1).max(500) };
const partial = z.strictObject(fields).partial();
export const createRule = partial.extend(confirmation);
export const patchRule = partial.extend({ ...confirmation, ruleVersion: z.int().nonnegative() })
  .refine(data => Object.keys(fields).some(key => Object.hasOwn(data, key)), 'Supply at least one rule field.');
export const ruleFilters = {
  ruleKind: fields.ruleKind.optional(),
  scope: z.enum(['GLOBAL', 'ORGANIZATION']).optional(),
  isActive: z.enum(['true', 'false']).transform(value => value === 'true').optional(),
};

// Validate the complete candidate on both paths, including patterns inherited by a PATCH.
const definition = z.strictObject(fields).superRefine((data, ctx) => {
  const issue = (key, message) => ctx.addIssue({ code: 'custom', path: [key], message });
  const category = data.ruleKind === 'CATEGORY';
  if (category !== !!data.targetCategory) issue('targetCategory', 'Only category rules require a target category.');
  if (category === !!data.exclusionReason) issue('exclusionReason', 'Only exclusions require an exclusion reason.');
  if (data.patternType === 'EXACT_CODE' && data.matchField !== 'ACCOUNT_CODE') {
    issue('matchField', 'Exact codes require the account code field.');
  }
  data.keywordsOrPattern.forEach((value, index) => {
    if (data.patternType === 'REGEX') {
      try { compilePattern(value); }
      catch (err) {
        if (err.code !== 'UNSAFE_REGEX') throw err;
        ctx.addIssue({ code: 'custom', path: ['keywordsOrPattern', index], message: 'Invalid or unsupported RE2 pattern.' });
      }
    } else if (data.patternType === 'KEYWORD_ANY' && !normalizeText(value)) {
      issue('keywordsOrPattern', 'Each keyword must contain searchable text.');
    }
  });
});

export const ruleKeys = [...Object.keys(fields), 'scope', 'ruleVersion', 'effectiveAt'];
function values(rule) {
  return Object.fromEntries(Object.keys(fields).filter(key => rule[key] != null)
    .map(key => [key, key === 'keywordsOrPattern' ? [...rule[key]] : rule[key]]));
}
function snapshot(rule) {
  // Rule edits take effect on save. Availability dates belong to factors.
  return { ...values(rule), scope: rule.organizationId ? 'ORGANIZATION' : 'GLOBAL',
    ruleVersion: rule.ruleVersion, effectiveAt: rule.updatedAt };
}
function view(rule, platform) {
  return { id: rule.id, ...snapshot(rule), editable: platform === !rule.organizationId };
}

export async function listRules(actor, { page, limit, scope, ...filter }) {
  const platform = actor.role === 'SYSTEM_ADMIN';
  if (platform && scope === 'ORGANIZATION') throw forbidden();
  filter.organizationId = platform || scope === 'GLOBAL' ? null :
    scope === 'ORGANIZATION' ? actor.organizationId : { $in: [null, actor.organizationId] };
  // Exclusions first. Within each kind, local wins ties, then the lowest record ID.
  const [rows, total] = await Promise.all([
    CategoryMappingRule.find(filter).sort({ ruleKind: -1, priority: 1, organizationId: -1, _id: 1 })
      .skip((page - 1) * limit).limit(limit),
    CategoryMappingRule.countDocuments(filter),
  ]);
  return { data: rows.map(rule => view(rule, platform)), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export function saveRule(actor, sessionVersion, input, id) {
  const platform = actor.role === 'SYSTEM_ADMIN';
  const organizationId = platform ? null : actor.organizationId;
  return mongoose.connection.transaction(async session => {
    // Serialize with access changes and recheck the caller on transaction retries.
    const org = await Organization.findOneAndUpdate(
      { _id: actor.organizationId, status: 'ACTIVE', ...(platform && { isPlatformOrg: true }) },
      { $inc: { __v: 1 } }, { session, timestamps: false });
    if (!org || (!platform && actor.role !== 'ORG_ADMIN')) throw forbidden();
    await requireCurrentActor(actor, sessionVersion, session);
    const rule = id ? await CategoryMappingRule.findOne({ _id: id, organizationId }).session(session)
      : new CategoryMappingRule({ organizationId, createdBy: actor.id });
    if (!rule) throw notFound();
    if (id && rule.ruleVersion !== input.ruleVersion) {
      throw new ApiError(409, 'STALE_RULE', 'Reload the rule and review the latest changes.');
    }
    const before = id ? snapshot(rule) : null;
    const current = id ? values(rule) : defaults;
    const changes = values(input);
    const merged = { ...current, ...changes };
    if (changes.ruleKind && changes.ruleKind !== current.ruleKind) {
      const obsolete = changes.ruleKind === 'CATEGORY' ? 'exclusionReason' : 'targetCategory';
      if (!Object.hasOwn(changes, obsolete)) delete merged[obsolete];
    }
    const next = validate(definition, merged);
    if (id && isDeepStrictEqual(current, next)) return view(rule, platform);
    rule.set({ ...next, targetCategory: next.targetCategory, exclusionReason: next.exclusionReason });
    if (id) rule.ruleVersion++;
    await rule.save({ session });
    await new AuditLog({
      organizationId: org._id, actorId: actor.id, actorRole: actor.role, reason: input.reason,
      actionType: id ? 'RULE_UPDATED' : 'RULE_CREATED', targetCollection: 'category_mapping_rules',
      targetId: rule.id, beforeSnapshot: before, afterSnapshot: snapshot(rule),
    }).save({ session });
    return view(rule, platform);
  });
}
