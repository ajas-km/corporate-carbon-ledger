import test from 'node:test';
import assert from 'node:assert/strict';
import { auditView } from '../src/services/auditView.js';

test('Treasury audit hides unrelated fields and preserves missing historical balances', () => {
  const entry = { actionType: 'OFFSET_RETIRED', targetCollection: 'offset_retirements' };
  const event = { toJSON: () => ({ ...entry, beforeSnapshot: { spentAmount: 0, privateNote: 'private' },
    afterSnapshot: { spentAmount: 100, beneficiaryName: 'private', retirementReason: 'private',
      projectSnapshot: { projectCode: 'OLD', name: 'private' } } }) };
  const { treasury } = auditView(event);
  assert.deepEqual(treasury, { kind: 'retirement', simulated: true, projectCode: 'OLD',
    before: { spentAmount: 0 }, after: { spentAmount: 100 } });
  entry.targetCollection = 'users';
  assert.deepEqual(auditView(event), entry);
});

test('Report filter evidence omits unrelated nested fields', () => {
  const event = { toJSON: () => ({ targetCollection: 'reports', actionType: 'REPORT_GENERATED',
    afterSnapshot: { filters: { mappedCategory: 'PACKAGING', vendorKey: 'supplier', privateNote: 'hidden' } } }) };
  assert.deepEqual(auditView(event).report.filters, { mappedCategory: 'PACKAGING', vendorKey: 'supplier' });
});

test('Report audit retains its own metadata without treasury snapshots', () => {
  const event = { toJSON: () => ({ targetCollection: 'reports', beforeSnapshot: null,
    afterSnapshot: { format: 'csv', recordCount: 5, spentAmount: 500, retirementCode: 'hidden' } }) };
  assert.deepEqual(auditView(event), { targetCollection: 'reports', report: { format: 'csv', recordCount: 5 } });
});
