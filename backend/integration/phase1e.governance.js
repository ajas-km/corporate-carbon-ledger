import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright-core';
import { AuditLog, LedgerTransaction, EmissionFactor } from '../src/models/index.js';

export async function governanceWalkthrough(origin, storageState, rehearsal) {
  const browser = await chromium.launch({ channel: 'msedge', headless: rehearsal });
  try {
    const admin = await browser.newPage({ baseURL: origin, storageState, viewport: null });
    const tenant = await browser.newPage({ baseURL: origin, viewport: null });
    const button = (page, name) => page.getByRole('button', { name, exact: true });
    const click = name => button(admin, name).click();
    const review = () => tenant.locator('nav button').filter({ hasText: /^Review/ }).click();
    const policy = '/api/v1/admin/platform-settings';
    await tenant.goto('/login');
    await tenant.getByText('Create a workspace').click();
    const values = { fullName: 'Fixture Owner', organizationName: 'Fixture Industries',
      email: 'owner@example.org', password: 'Demo9' + randomUUID() };
    for (const [key, value] of Object.entries(values)) await tenant.locator('input[name="' + key + '"]').fill(value);
    await button(tenant, 'Create workspace').click();
    await button(tenant, 'Upload file').click();
    await tenant.getByLabel('Source').selectOption('sample');
    await button(tenant, 'Upload ledger').click();
    await tenant.getByText('836.1695 tCO₂e', { exact: true }).waitFor();

    // Only the disposable browser database. Set dates relative to today's UTC boundaries.
    const day = 86400000;
    const today = Math.floor(Date.now() / day) * day;
    const date = offset => new Date(today + offset * day);
    const row = await LedgerTransaction.findOne({ calculationStatus: 'NEEDS_REVIEW' });
    await LedgerTransaction.collection.updateOne({ _id: row._id }, { $set: { createdAt: new Date(date(-6) - 1) } });
    const { category, currencyOrUnit, factorValueKgCo2e, sourceName } = await EmissionFactor.findOne();
    for (const isActive of [true, false]) {
      await EmissionFactor.create({ category, currencyOrUnit, factorValueKgCo2e, sourceName, region: 'ZZ',
        factorCode: isActive ? 'NOTICE-DEMO' : 'NOTICE-INACTIVE', version: 'demo', isActive,
        effectiveFrom: date(10), effectiveTo: date(30) });
    }
    await button(tenant, 'Administration').click();
    await button(tenant, 'Mapping rules').waitFor();
    assert.equal(await button(tenant, 'Platform settings').count(), 0);
    await review();
    await tenant.getByText('1 overdue · 1 pending').waitFor();
    await tenant.getByText('1 No qualifying category rule').waitFor();
    await tenant.getByText('Overdue · Pending for 7 days').waitFor();
    await admin.goto('/dashboard');
    await click('Administration');
    await click('Platform settings');
    await admin.getByText(/NOTICE-DEMO · Ends/).waitFor();
    await admin.bringToFront();
    if (!rehearsal) {
      await Promise.all([admin, tenant].map(page => page.waitForEvent('close', { timeout: 0 })));
      return;
    }
    await tenant.setViewportSize({ width: 375, height: 812 });
    await tenant.locator('.ledgerRow').filter({ hasText: 'INV-1006' }).click();
    await tenant.getByRole('dialog').getByText(/Pending for 7 days · Imported/).waitFor();
    await tenant.keyboard.press('Escape');
    await tenant.getByLabel('Search', { exact: true }).fill('missing-invoice');
    await button(tenant, 'Apply filters').click();
    await tenant.getByText('0 overdue · 0 pending').waitFor();
    await tenant.getByText('Search · missing-invoice').waitFor();
    assert.equal(await tenant.getByRole('list', { name: 'Pending by review reason' }).count(), 0);
    await button(tenant, 'Reset').click();
    await tenant.getByText('1 overdue · 1 pending').waitFor();
    assert.ok(await tenant.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const change = { reviewDays: 8, factorDays: 10, confirmed: true, policyVersion: 0, reason: 'Check warnings' };
    assert.equal((await tenant.request.get(policy)).status(), 403);
    assert.equal((await tenant.request.patch(policy, { headers: { origin }, data: change })).status(), 403);
    for (const bad of [{ confirmed: false }, { reason: ' ' }, { factorDays: 0 }, { reviewDays: 1.5 },
      { factorDays: 366 }, { calculationThreshold: 0 }]) {
      assert.equal((await admin.request.patch(policy, { headers: { origin }, data: { ...change, ...bad } })).status(), 400);
    }
    const read = async () => (await (await admin.request.get(policy)).json()).data;
    const initial = await read();
    assert.deepEqual(initial.policy, { reviewDays: 7, factorDays: 30, policyVersion: 0 });
    assert.deepEqual(initial.notices.filter(n => n.factorCode.startsWith('NOTICE-')).map(n => n.kind), ['Starts', 'Ends']);
    await admin.setViewportSize({ width: 375, height: 812 });
    await admin.getByLabel('Review warning (days)').fill('8');
    await admin.getByLabel('Factor notice (days)').fill('10');
    assert.ok(await button(admin, 'Review changes').isDisabled());
    await admin.getByLabel('Reason for change').fill(change.reason);
    await click('Review changes');
    await click('Cancel');
    await click('Review changes');
    assert.ok(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await click('Confirm changes');
    await admin.getByText('Platform settings saved.').waitFor();
    await admin.getByText(/NOTICE-DEMO · Starts/).waitFor();
    assert.equal(await admin.getByText(/NOTICE-DEMO · Ends/).count(), 0);
    assert.equal((await admin.request.patch(policy, { headers: { origin }, data: change })).status(), 409);
    assert.equal((await admin.request.patch(policy, { headers: { origin }, data: { ...change, policyVersion: 1 } })).status(), 200);
    assert.equal(await AuditLog.countDocuments({ actionType: 'PLATFORM_SETTINGS_UPDATED' }), 1);
    await button(tenant, 'Review History').click();
    await button(tenant, 'Needs Review').click();
    await tenant.getByText('0 overdue · 1 pending').waitFor();
    await tenant.getByText('Pending for 7 days', { exact: true }).waitFor();
    await button(tenant, 'Overview').click();
    await tenant.getByText(/Disclosure v1\.0\.0 · Internal demo only/).waitFor();
    await click('Audit history');
    await admin.getByText('Reason · Check warnings').waitFor();
    await admin.getByText('Review warning · 7 → 8 days').waitFor();
    await admin.getByText('Factor notice · 30 → 10 days').waitFor();
  } finally {
    await browser.close();
  }
}
