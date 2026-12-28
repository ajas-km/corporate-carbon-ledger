import { policyKeys } from './platformSettings.js';
import { projectKeys } from './projectAdmin.js';
import { ruleKeys } from './mappingRules.js';
import { factorKeys } from './factors.js';
import { preferenceKeys } from './reportingSettings.js';

const report = ['reportingPeriod', 'format', 'recordCount', 'filters'];
const budget = ['allocatedAmount', 'spentAmount', 'remainingAmount', 'currency', 'fiscalYear'];
const retirement = ['spentAmount', 'remainingAmount', 'availableTonnes', 'remainingFootprint'];
const receipt = ['retirementCode', 'certificateSerial', 'reportingPeriod', 'tonnesRetired',
  'totalCost', 'currency', 'pricePerTonneSnapshot', 'fiscalYear'];
const balances = [...new Set([...budget, ...retirement])];

export const auditFields = [...new Set([
  'organizationId actorId actorRole actionType targetCollection targetId createdAt',
  'reason beforeSnapshot.role beforeSnapshot.status afterSnapshot.role afterSnapshot.status',
  'beforeSnapshot.mustChangePassword afterSnapshot.mustChangePassword',
  ...[...preferenceKeys, ...factorKeys, ...ruleKeys, ...projectKeys, ...policyKeys].flatMap(key => ['beforeSnapshot.' + key, 'afterSnapshot.' + key]),
  ...balances.map(key => 'beforeSnapshot.' + key),
  ...new Set([...balances, ...report, ...receipt].map(key => 'afterSnapshot.' + key)),
  'afterSnapshot.projectSnapshot.projectCode',
])].join(' ');

// Audit snapshots are mixed data. Only return the fields appropriate to this event.
function pick(snapshot, fields) {
  return Object.fromEntries(fields.filter(key => snapshot?.[key] != null).map(key => [key, snapshot[key]]));
}

export function auditView(event) {
  const { beforeSnapshot: before, afterSnapshot: after, reason, ...entry } = event.toJSON();
  if (entry.targetCollection === 'organizations' && entry.actionType === 'PLATFORM_SETTINGS_UPDATED') {
    return { ...entry, policy: { before: pick(before, policyKeys), after: pick(after, policyKeys), reason } };
  }
  if (entry.targetCollection === 'offset_projects' && ['PROJECT_CREATED', 'PROJECT_UPDATED'].includes(entry.actionType)) {
    return { ...entry, project: { simulated: true, before: before ? pick(before, projectKeys) : null,
      after: pick(after, projectKeys), reason } };
  }
  if (entry.targetCollection === 'category_mapping_rules' && ['RULE_CREATED', 'RULE_UPDATED'].includes(entry.actionType)) {
    return { ...entry, rule: { before: before ? pick(before, ruleKeys) : null, after: pick(after, ruleKeys), reason } };
  }
  if (entry.targetCollection === 'emission_factors' && ['FACTOR_CREATED', 'FACTOR_UPDATED'].includes(entry.actionType)) {
    const evidence = value => value && Object.fromEntries(factorKeys.filter(key => Object.hasOwn(value, key))
      .map(key => [key, value[key]]));
    return { ...entry, factor: { before: evidence(before), after: evidence(after), reason } };
  }
  if (entry.targetCollection === 'organizations' && entry.actionType === 'REPORTING_SETTINGS_UPDATED') {
    return { ...entry, settings: { before: pick(before, preferenceKeys), after: pick(after, preferenceKeys), reason } };
  }
  if (entry.targetCollection === 'organizations' &&
      ['ORGANIZATION_SUSPENDED', 'ORGANIZATION_REACTIVATED'].includes(entry.actionType)) {
    return { ...entry, lifecycle: { before: before?.status, after: after?.status, reason } };
  }
  if (entry.targetCollection === 'users' && ['USER_PROVISIONED', 'TEMPORARY_PASSWORD_REISSUED'].includes(entry.actionType)) {
    return { ...entry, provisioning: { ...pick(after, ['role', 'status', 'mustChangePassword']), reason } };
  }
  if (entry.actionType === 'USER_ACCESS_UPDATED' && entry.targetCollection === 'users') {
    const keys = ['role', 'status'];
    return { ...entry, access: { before: pick(before, keys), after: pick(after, keys), reason } };
  }
  if (entry.targetCollection === 'reports') return { ...entry, report: pick(after, report) };
  if (entry.actionType === 'OFFSET_RETIRED' && entry.targetCollection === 'offset_retirements') {
    return { ...entry, treasury: {
      kind: 'retirement', simulated: true, projectCode: after?.projectSnapshot?.projectCode,
      ...pick(after, receipt), before: pick(before, retirement), after: pick(after, retirement),
    } };
  }
  if (entry.actionType === 'BUDGET_UPDATED' && entry.targetCollection === 'organizations') {
    return { ...entry, treasury: {
      kind: 'budget', simulated: true, before: pick(before, budget), after: pick(after, budget),
    } };
  }
  return entry;
}
