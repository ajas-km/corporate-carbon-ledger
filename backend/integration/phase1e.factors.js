import assert from 'node:assert/strict';
import { LedgerTransaction } from '../src/models/index.js';

// Uses the ingestion harness's real HTTP server, seed data and disposable replica-set database.
export async function verifyFactors({ request, system, admin, rate = 0.35, show = false }) {
  const registry = '/admin/emission-factors';
  const report = (...args) => { if (show) console.log('Registry |', ...args); };
  const base = { confirmed: true, reason: 'Illustrative freight revision' };
  const publication = { ...base, factorCode: 'DEMO-FREIGHT-V2', category: 'FREIGHT_LOGISTICS',
    region: 'IN', currencyOrUnit: 'INR', factorValueKgCo2e: rate, version: 'v2',
    sourceName: 'Illustrative test data', effectiveFrom: '2026-09-30' };
  async function upload(label, period, expected) {
    const txnDate = period === '2026-10' ? '2026-10-12' : '2026-07-12';
    const { data } = await request(admin, '/ledger/batches/upload', 201, 'POST', {
      reportingPeriod: period, currency: 'INR', excludeTax: true,
      rows: [{ txnDate, vendorName: 'Freight', rawAmount: 100, externalTxnId: 'registry-' + label }],
    });
    const row = await LedgerTransaction.findOne({ batchId: data.batchId }).lean();
    const basis = row.emissionFactorSnapshot;
    report(label, period, basis.factorCode, basis.version, row.estimatedEmissionsKgCo2e, 'kg CO2e');
    assert.equal(basis.version, expected);
    assert.equal(row.estimatedEmissionsKgCo2e, expected === 'v2' ? Number((100 * rate).toFixed(6)) : 42);
    return row;
  }
  const original = await upload('original', '2026-Q3', 'v1.0');
  await request(admin, registry, 403, 'POST', publication);
  const { data: factor } = await request(system, registry, 201, 'POST', publication);
  const path = registry + '/' + factor.id;
  const lifecycle = { ...base, lifecycleVersion: 0 };
  await request(system, path, 400, 'PATCH', { ...lifecycle, factorValueKgCo2e: 1 });
  await request(system, registry, 409, 'POST', { ...publication, factorCode: 'DEMO-TIE' });
  report('Organization write 403 | publication 201 | basis edit 400 | conflicting start 409');
  await upload('before-start', '2026-07', 'v1.0');
  const revised = await upload('on-start', '2026-Q3', 'v2');
  const patch = async (changes, version) => {
    const { data } = await request(system, path, 200, 'PATCH', { ...base, lifecycleVersion: version, ...changes });
    assert.equal(data.lifecycleVersion, version + 1);
  };
  await patch({ isActive: false }, 0);
  await request(system, path, 409, 'PATCH', { ...lifecycle, isActive: true });
  await upload('disabled', '2026-Q3', 'v1.0');
  await patch({ isActive: true, effectiveTo: '2026-09-30' }, 1);
  await upload('inclusive-end', '2026-Q3', 'v2');
  await upload('after-end', '2026-10', 'v1.0');
  const earlier = (await request(admin, registry + '?factorCode=EF-IN-FREIGHT-2026-V1', 200)).data[0];
  assert.equal(earlier.effectiveTo, null);
  assert.equal(earlier.isActive, true);
  for (const row of [original, revised]) assert.deepEqual(await LedgerTransaction.findById(row._id).lean(), row);
  report('Stale edit 409 | predecessor still open | both saved rows unchanged');
  const { data: events } = await request(system, '/admin/audit-logs?targetCollection=emission_factors', 200);
  assert.equal(events.length, 3);
  for (const event of events) {
    assert.equal(event.actorId, system.id);
    assert.equal(event.factor.reason, base.reason);
    report(event.actionType, event.actorRole, event.factor.before?.isActive ?? 'new', '->',
      event.factor.after.isActive, event.factor.reason);
  }
}
