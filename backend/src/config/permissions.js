import { roles } from '../models/fields.js';

const platform = ['SYSTEM_ADMIN'];
const admins = [...platform, 'ORG_ADMIN'];
const treasury = [...admins, 'TREASURY_MANAGER'];
const analysts = [...admins, 'SUSTAINABILITY_ANALYST'];
const contributors = [...treasury, 'SUSTAINABILITY_ANALYST'];

// A missing permission always denies access. Session management is separate.
const grants = {
  'organization.read': roles,
  'organizations.manage': platform,
  'reportingSettings.manage': admins,
  'platformSettings.manage': platform,
  'ledger.read': roles,
  'ledger.upload': contributors,
  'ledger.review': contributors,
  'ledger.recalculate': analysts,
  'analytics.read': roles,
  'reports.export': roles,
  'treasury.read': roles,
  'treasury.quote': contributors,
  'treasury.budget': treasury,
  'treasury.retire': treasury,
  'factors.read': admins,
  'factors.manage': platform,
  'projects.manage': platform,
  'rules.manage': admins,
  'users.manage': admins,
  'audit.export': [...admins, 'AUDITOR_VIEWER'],
  'audit.read': [...admins, 'AUDITOR_VIEWER'],
};

const reserved = new Set(['users.manage', 'audit.read', 'audit.export']);

export function permissionsFor(user, organization) {
  if (user.mustChangePassword) return [];
  // D65-B applies to the authenticated workspace, never a client-supplied tenant selector.
  const restricted = organization?.isPlatformOrg && user.role !== 'SYSTEM_ADMIN';
  return Object.keys(grants).filter(key => grants[key].includes(user.role) && !(restricted && reserved.has(key)));
}
