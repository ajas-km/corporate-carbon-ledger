import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright-core';

export async function factorWalkthrough(origin, storageState, rehearsal) {
  const browser = await chromium.launch({ channel: 'msedge', headless: rehearsal });
  try {
    const context = await browser.newContext({ baseURL: origin, storageState, viewport: null });
    const admin = await context.newPage();
    const tenant = await browser.newPage({ baseURL: origin, viewport: null });
    const button = (page, name) => page.getByRole('button', { name, exact: true });
    const click = name => button(admin, name).click();
    const row = (page, name) => page.getByRole('article', { name, exact: true });
    const first = 'EF-IN-FREIGHT-2026-V1';
    const code = 'DEMO-FREIGHT-V2';
    const reason = 'Review freight rates';
    async function visit(page) {
      await page.goto('/dashboard');
      await button(page, 'Administration').click();
      await button(page, 'Emission factors').click();
      await row(page, first).waitFor();
    }
    await tenant.goto('/login');
    await tenant.getByText('Create a workspace').click();
    await tenant.getByRole('heading', { name: 'Create a workspace' }).waitFor();
    const values = { fullName: 'Fixture Owner', organizationName: 'Fixture Industries',
      email: 'owner@example.org', password: 'Demo9' + randomUUID() };
    for (const [name, value] of Object.entries(values)) await tenant.locator('input[name="' + name + '"]').fill(value);
    await button(tenant, 'Create workspace').click();
    await tenant.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
    await visit(tenant);
    await visit(admin);
    await admin.bringToFront();
    if (!rehearsal) {
      await Promise.all([admin, tenant].map(page => page.waitForEvent('close', { timeout: 0 })));
      return;
    }
    const fits = async () => assert.ok(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const field = name => admin.getByLabel(name, { exact: true });
    const edit = page => button(row(page, code), 'Edit availability').click();
    const review = async page => {
      await page.getByLabel('Reason for change').fill(reason);
      await button(page, 'Review changes').click();
      await button(page, 'Confirm changes').click();
    };
    await tenant.getByText('Read only', { exact: true }).waitFor();
    for (const name of ['Publish factor', 'New version', 'Edit availability']) assert.equal(await button(tenant, name).count(), 0);
    await click('Publish factor');
    await admin.getByRole('combobox', { name: 'Methodology' }).selectOption('ACTIVITY_BASED');
    await field('Activity unit').waitFor();
    await click('Discard');
    await button(row(admin, first), 'New version').click();
    await admin.getByRole('textbox', { name: 'Factor code', exact: true }).fill(code);
    await field('Version').fill('v2');
    await field('Effective from').fill('2027-01-01');
    await field('Rate (kg CO₂e per unit)').fill('0.35000000000000001');
    assert.ok(await button(admin, 'Review changes').isDisabled());
    await field('Reason for change').fill(reason);
    await click('Review changes');
    await admin.getByText(/without precision loss/).waitFor();
    await field('Rate (kg CO₂e per unit)').fill('0.35');
    await admin.setViewportSize({ width: 375, height: 812 });
    await fits();
    await click('Review changes');
    const dialog = admin.getByRole('dialog', { name: 'Confirm factor changes' });
    await dialog.getByText('0.35 kg CO₂e / INR').waitFor();
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
    await click('Cancel');
    await dialog.waitFor({ state: 'hidden' });
    await click('Review changes');
    await click('Confirm changes');
    await row(admin, code).waitFor();
    await fits();
    await row(admin, first).getByText(/open end/).waitFor();
    await tenant.getByLabel('Exact factor code').fill(code);
    await button(tenant, 'Apply filters').click();
    await row(tenant, code).getByText('0.35 kg CO₂e / INR').waitFor();
    assert.equal(await tenant.getByRole('article').count(), 1);
    const stale = await context.newPage();
    await visit(stale);
    await edit(stale);
    await edit(admin);
    await admin.getByRole('combobox', { name: 'Availability', exact: true }).selectOption('disabled');
    await review(admin);
    await row(admin, code).getByText(/Disabled/).waitFor();
    await stale.getByRole('combobox', { name: 'Availability', exact: true }).selectOption('disabled');
    await review(stale);
    await stale.getByText(/Reload the factor/).waitFor();
    await stale.close();
    await edit(admin);
    await admin.getByRole('combobox', { name: 'Availability', exact: true }).selectOption('enabled');
    await field('Effective to (inclusive, optional)').fill('2027-12-31');
    await review(admin);
    await row(admin, code).getByText(/Enabled.*2027-12-31/).waitFor();
    await field('Exact factor code').fill('MISSING');
    await click('Apply filters');
    await admin.getByText('No matching factors.').waitFor();
    await click('Clear filters');
    await row(admin, first).waitFor();
    await click('Audit history');
    await admin.getByText('FACTOR CREATED', { exact: true }).waitFor();
    assert.equal(await admin.getByText('FACTOR UPDATED', { exact: true }).count(), 2);
    assert.equal(await admin.getByText('Reason · ' + reason).count(), 3);
    await fits();
  } finally {
    await browser.close();
  }
}
