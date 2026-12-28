import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AuditLog, OffsetProject, OffsetRetirement, Organization } from '../src/models/index.js';

const endpoint = '/admin/projects';
const confirmation = { confirmed: true, reason: 'Review simulated supply' };
const project = {
  ...confirmation, projectCode: 'demo-10', name: 'Illustrative solar project', registry: 'SIMULATED_VERIFIED',
  projectType: 'CLEAN_ENERGY', country: 'India', vintageYear: 2025, pricePerTonne: 100,
  totalIssuedTonnes: 10, availableTonnes: 10, verificationStatus: 'PENDING_REVIEW',
};

export async function verifyProjects(t, { account, request, post, upload, meta, row, system,
  admin, finance, analyst, auditor, show = false }) {
  const report = (...args) => { if (show) console.log('Projects |', ...args); };
  const create = (body, status = 201) => post(system, endpoint, body, status);
  const patch = (item, changes, status = 200) => request(system, endpoint + '/' + item.id, status, 'PATCH',
    { ...confirmation, projectVersion: item.projectVersion, ...changes });
  const find = async code => (await request(system, endpoint + '?projectCode=' + code, 200)).data[0];
  const listed = async item => (await request(admin, '/treasury/projects', 200)).data.projects.find(p => p.projectId === item.id);
  const logs = '/admin/audit-logs?targetCollection=offset_projects&limit=100';
  async function buyer(name) {
    const org = await Organization.create({ name, greenTreasuryBudget: {
      allocatedAmount: 10000, fiscalYear: 'FY2026-27', currency: 'INR',
    } });
    const actor = await account(org, 'TREASURY_MANAGER');
    await post(actor, upload, { ...meta, rows: [{ ...row, vendorName: 'Packaging', rawAmount: 100000 }] });
    return { org, actor };
  }
  async function quote(actor, item, tonnesToRetire) {
    const input = { projectId: item.id, reportingPeriod: meta.reportingPeriod, tonnesToRetire };
    const { data } = await post(actor, '/treasury/quotes', input, 200);
    assert.ok(data.eligible);
    return { ...input, previewId: data.previewId, requestId: randomUUID(), confirmed: true };
  }
  const retire = (actor, body, status = 201) => post(actor, '/treasury/retirements', body, status);

  await t.test('project scope, local provider, original numeric precision and strict identity', async () => {
    await request(null, endpoint, 401);
    for (const actor of [admin, finance, analyst, auditor]) {
      await request(actor, endpoint, 403);
      await post(actor, endpoint, project, 403);
      await request(actor, endpoint + '/' + admin.id, 403, 'PATCH', {});
    }
    await request(system, endpoint + '?organizationId=' + admin.id, 403);
    await create({ ...project, organizationId: admin.id }, 403);
    await request(system, endpoint + '?limit=101', 400);
    const external = await OffsetProject.create({ ...project, projectCode: 'EXTERNAL-10', providerSource: 'PATCH_API' });
    assert.equal(await find(external.projectCode), undefined);
    await patch(external, { isActive: false }, 404);
    for (const invalid of [{ providerSource: 'PATCH_API' }, { availableTonnes: 11 }, { totalIssuedTonnes: -1 },
      { pricePerTonne: 0 }, { pricePerTonne: 1.001 }, { currency: 'GBP' }, { vintageYear: 2036 },
      { reason: ' ' }, { confirmed: false }, { verificationStatus: 'OTHER' }, { totalIssuedTonnes: 2 ** 46 }]) {
      await create({ ...project, ...invalid }, 400);
    }
    for (const token of ['0.0099999999999999999', '1e999', '1e-999', '10.001']) {
      await create(JSON.stringify(project).replace('"availableTonnes":10', '"availableTonnes":' + token), 400);
    }
    assert.equal(await find(project.projectCode), undefined);
    report('System administrator only | denied roles and overrides 403 | external project 404 | invalid amounts 400');
  });

  await t.test('admin lifecycle, shared stock ceiling, stale quote, replay and scoped evidence', async () => {
    const one = await buyer('Solar One');
    const two = await buyer('Solar Two');
    const created = (await create(project)).data;
    assert.equal(created.projectCode, 'DEMO-10');
    assert.equal(created.projectVersion, 0);
    assert.equal(created.offsetProviderMode, 'LOCAL_MOCK');
    assert.equal(await listed(created), undefined);
    await create({ ...project, projectCode: 'DEMO-10' }, 409);
    for (const invalid of [{}, { projectCode: 'NEW' }, { name: 'Replacement' }, { currency: 'EUR' },
      { totalIssuedTonnes: 20 }, { providerSource: 'CLOVERLY_API' }, { projectVersion: undefined, isActive: false },
      { pricePerTonne: 0.005 }, { isActive: false, reason: '' }, { isActive: false, confirmed: false }]) {
      await patch(created, invalid, 400);
    }
    const active = (await patch(created, { verificationStatus: 'VERIFIED' })).data;
    assert.equal((await listed(active)).pricePerTonne, 100);
    assert.equal((await listed(active)).maximumAvailableTonnes, undefined);
    assert.equal((await patch(created, { isActive: false }, 409)).error.code, 'STALE_PROJECT');
    const old = await quote(one.actor, active, 2.25);
    const priced = (await patch(active, { pricePerTonne: 120 })).data;
    assert.equal((await retire(one.actor, old, 409)).error.code, 'STALE_QUOTE');
    assert.equal(await OffsetRetirement.countDocuments({ projectId: created.id }), 0);
    report('DEMO-10 pending hidden | verified listed | price INR 100 to 120 | stale quote 409');
    const purchase = await quote(one.actor, priced, 2.25);
    const receipt = (await retire(one.actor, purchase)).data;
    assert.equal(receipt.totalCost, 270);
    await patch(priced, { availableTonnes: 10 }, 409);
    await retire(two.actor, await quote(two.actor, priced, 0.75));
    const current = await find(project.projectCode);
    assert.equal(current.availableTonnes, 7);
    assert.equal(current.maximumAvailableTonnes, 7);
    assert.equal((await patch(current, { availableTonnes: 7.01 }, 422)).error.code, 'PROJECT_STOCK_LIMIT');
    const reduced = (await patch(current, { availableTonnes: 4.5 })).data;
    const restored = (await patch(reduced, { availableTonnes: 7 })).data;
    assert.deepEqual((await patch(restored, { availableTonnes: 7 })).data, restored);
    report('Issued 10 | retired 2.25 + 0.75 | maximum 7 | 7.01 rejected 422 | 4.50 restored to 7');
    const pending = await quote(one.actor, restored, 1);
    const suspended = (await patch(restored, { verificationStatus: 'SUSPENDED', pricePerTonne: 150 })).data;
    assert.equal(await listed(suspended), undefined);
    assert.equal((await retire(one.actor, pending, 422)).error.code, 'PROJECT_UNAVAILABLE');
    assert.deepEqual((await retire(one.actor, purchase, 200)).data, receipt);
    assert.equal((await Organization.findById(one.org.id)).greenTreasuryBudget.spentAmount, 270);
    assert.equal(await OffsetRetirement.countDocuments({ projectId: created.id }), 2);
    const inactive = (await patch(suspended, { verificationStatus: 'VERIFIED', isActive: false })).data;
    assert.equal(await listed(inactive), undefined);
    const filtered = await request(system, endpoint + '?verificationStatus=VERIFIED&isActive=false&projectCode=demo-10&limit=1', 200);
    assert.equal(filtered.meta.pagination.total, 1);
    assert.deepEqual(filtered.data, [inactive]);
    const live = (await patch(inactive, { isActive: true })).data;
    assert.equal((await listed(live)).pricePerTonne, 150);
    const events = (await request(system, logs, 200)).data.filter(e => e.targetId === created.id);
    assert.equal(events.length, 8);
    assert.equal(events.find(e => e.actionType === 'PROJECT_CREATED').project.before, null);
    const change = events.find(e => e.project.after.verificationStatus === 'SUSPENDED');
    assert.equal(change.actorId, system.id);
    assert.equal(change.project.before.pricePerTonne, 120);
    assert.equal(change.project.after.pricePerTonne, 150);
    assert.equal(change.project.reason, confirmation.reason);
    assert.equal(change.project.simulated, true);
    assert.equal((await request(admin, logs, 200)).data.length, 0);
    assert.doesNotMatch(JSON.stringify([events, live]), /Solar One|Solar Two|requestDigest|beneficiaryName|retirementCode/);
    report('Suspended and inactive hidden | reactivated INR 150 | original INR 270 receipt replayed once without a second charge');
    report('Project audit events 8 | tenant project events 0 | immutable identity and issuance');
  });

  await t.test('D43 and D58 preserve hundredths at the upper input boundary and count only completed retirements', async () => {
    const { actor, org } = await buyer('Precision');
    const item = (await create({ ...project, projectCode: 'DEMO-PRECISION', verificationStatus: 'VERIFIED',
      availableTonnes: 70368744177663.99, totalIssuedTonnes: 70368744177663.99 })).data;
    await OffsetRetirement.create({ organizationId: org.id, projectId: item.id, executedBy: actor.id,
      reportingPeriod: meta.reportingPeriod, tonnesRetired: 1, totalCost: 100, currency: 'INR', status: 'FAILED',
      pricePerTonneSnapshot: 100, retirementCode: randomUUID(), certificateSerial: randomUUID(),
      beneficiaryName: org.name, retiredAt: new Date() });
    await retire(actor, await quote(actor, item, 0.01));
    const saved = await find(item.projectCode);
    assert.equal(saved.maximumAvailableTonnes, 70368744177663.98);
    assert.equal(saved.availableTonnes, saved.maximumAvailableTonnes);
    await patch(saved, { availableTonnes: 70368744177663.99 }, 422);
    const zero = (await patch(saved, { availableTonnes: 0 })).data;
    assert.equal(zero.availableTonnes, 0);
    const { data } = await post(actor, '/treasury/quotes',
      { projectId: item.id, reportingPeriod: meta.reportingPeriod, tonnesToRetire: 0.01 }, 200);
    assert.equal(data.hasInventory, false);
    assert.equal(data.eligible, false);
    report('Precision 0.01 preserved | failed retirement ignored | zero stock blocks checkout');
  });

  await t.test('concurrent allocation change and retirement cannot overwrite each other', async () => {
    const { org, actor } = await buyer('Concurrent');
    const item = (await create({ ...project, projectCode: 'DEMO-RACE', verificationStatus: 'VERIFIED' })).data;
    const body = await quote(actor, item, 1);
    const [edit, sale] = await Promise.all([patch(item, { availableTonnes: 8 }, null), retire(actor, body, null)]);
    const saved = await find(item.projectCode);
    assert.ok((edit.status === 200 && sale.status === 409) || (edit.status === 409 && sale.status === 201));
    const sold = sale.status === 201;
    assert.equal(saved.availableTonnes, sold ? 9 : 8);
    assert.equal(saved.projectVersion, 1);
    assert.equal(await OffsetRetirement.countDocuments({ projectId: item.id }), sold ? 1 : 0);
    assert.equal((await Organization.findById(org.id)).greenTreasuryBudget.spentAmount, sold ? 100 : 0);
    report('Concurrent edit and retirement | one committed | one conflict 409 | balances reconciled');
  });

  await t.test('failed project audit rolls back both edits and creation', async t => {
    const before = await find(project.projectCode);
    t.mock.method(AuditLog.prototype, 'save', async () => { throw new Error('forced audit failure'); });
    await patch(before, { availableTonnes: 0 }, 500);
    await create({ ...project, projectCode: 'DEMO-ROLLBACK' }, 500);
    assert.deepEqual(await find(project.projectCode), before);
    assert.equal(await find('DEMO-ROLLBACK'), undefined);
    report('Forced audit failures 500 | both writes rolled back');
  });
}
