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
for (const [role, permissions] of Object.entries(expected)) {
  test(role + ' grants match the PRD and temporary sessions have no business permissions', () => {
    assert.deepEqual(permissionsFor({ role }).sort(), [...permissions].sort());
    assert.deepEqual(permissionsFor({ role, mustChangePassword: true }), []);
  });
}
