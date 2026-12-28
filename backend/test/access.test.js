import test from 'node:test';
import assert from 'node:assert/strict';
import { permissionsFor } from '../src/config/permissions.js';

const read = ['organization.read', 'ledger.read', 'analytics.read', 'reports.export', 'treasury.read'];
const submit = [...read, 'ledger.upload', 'ledger.review', 'treasury.quote'];
const finance = [...submit, 'treasury.budget', 'treasury.retire'];
const manage = [...finance, 'ledger.recalculate', 'factors.read', 'rules.manage', 'users.manage', 'audit.read', 'audit.export', 'reportingSettings.manage'];
const expected = {
  SYSTEM_ADMIN: [...manage, 'projects.manage', 'factors.manage', 'organizations.manage', 'platformSettings.manage'],
  ORG_ADMIN: manage,
  TREASURY_MANAGER: finance,
  SUSTAINABILITY_ANALYST: [...submit, 'ledger.recalculate'],
  AUDITOR_VIEWER: [...read, 'audit.read', 'audit.export'],
  UNKNOWN: [],
};
test('D65-B restricts only reserved administration and audit grants in the platform organization', () => {
  for (const [role, permissions] of Object.entries(expected)) {
    const platform = { isPlatformOrg: true };
    const allowed = permissions.filter(p => role === 'SYSTEM_ADMIN' ||
      !['users.manage', 'audit.read', 'audit.export'].includes(p));
    assert.deepEqual(permissionsFor({ role }, platform).sort(), allowed.sort());
    assert.deepEqual(permissionsFor({ role, mustChangePassword: true }, platform), []);
    assert.deepEqual(permissionsFor({ role }, { isPlatformOrg: false }).sort(), [...permissions].sort());
  }
});
for (const [role, permissions] of Object.entries(expected)) {
  test(role + ' grants match the PRD and temporary sessions have no business permissions', () => {
    assert.deepEqual(permissionsFor({ role }).sort(), [...permissions].sort());
    assert.deepEqual(permissionsFor({ role, mustChangePassword: true }), []);
  });
}
