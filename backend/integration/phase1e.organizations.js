import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright-core';

export async function organizationWalkthrough(origin, storageState, rehearsal) {
  const browser = await chromium.launch({ channel: 'msedge', headless: rehearsal });
  try {
    const admin = await browser.newPage({ baseURL: origin, storageState, viewport: null });
    const tenant = await browser.newPage({ baseURL: origin, viewport: null });
    const button = (page, name) => page.getByRole('button', { name, exact: true });
    const click = name => button(admin, name).click();
    const heading = name => tenant.getByRole('heading', { name, exact: true }).waitFor();
    const fill = (key, value) => tenant.locator('input[name="' + key + '"]').fill(value);
    await admin.goto('/dashboard');
    await click('Administration');
    await click('Organizations');
    const platform = 'Details for Carbon Ledger Platform';
    await button(admin, platform).waitFor();
    await tenant.goto('/login');
    await tenant.getByText('Create a workspace').click();
    await heading('Create a workspace');
    if (!rehearsal) {
      await Promise.all([admin, tenant].map(page => page.waitForEvent('close', { timeout: 0 })));
      return;
    }

    const email = 'owner@example.org';
    const password = 'Demo9' + randomUUID();
    const name = 'Lifecycle Industries';
    await fill('fullName', 'Demo Owner');
    await fill('organizationName', name);
    await fill('email', email);
    await fill('password', password);
    await button(tenant, 'Create workspace').click();
    await heading('Overview');
    await button(tenant, 'Administration').click();
    assert.equal(await button(tenant, 'Organizations').count(), 0);
    const dialog = admin.getByRole('dialog', { name: 'Organization details' });
    const details = () => click('Details for ' + name);
    await click(platform);
    await dialog.getByText(/protected from suspension/).waitFor();
    assert.equal(await button(dialog, 'Suspend organization').count(), 0);
    await click('Close');
    await click('Refresh organizations');
    await details();
    await dialog.getByText(/1 active of 1/).waitFor();
    assert.ok(await button(dialog, 'Suspend organization').isDisabled());
    await dialog.getByLabel('Reason for suspension').fill('Cancelled pause');
    await click('Suspend organization');
    await click('Cancel');
    await tenant.reload();
    await heading('Overview');
    await details();
    await dialog.getByLabel('Reason for suspension').fill('Pause for review');
    await click('Suspend organization');
    await click('Confirm suspension');
    await admin.getByText(/Member sessions invalidated/).waitFor();
    await tenant.reload();
    await heading('Welcome back');
    const login = async () => {
      await fill('email', email);
      await fill('password', password);
      await button(tenant, 'Sign in').click();
    };
    await login();
    await tenant.getByText(/organization is suspended/i).first().waitFor();
    await details();
    await click('View users');
    await admin.getByText(email).waitFor();
    assert.equal(await button(admin, 'Create user').count(), 0);
    await click('Audit history');
    await admin.getByText('ORGANIZATION SUSPENDED', { exact: true }).waitFor();
    await admin.getByText('Reason · Pause for review').waitFor();
    await click('Organizations');
    await admin.setViewportSize({ width: 375, height: 812 });
    await details();
    assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth));
    await dialog.getByLabel('Reason for reactivation').fill('Review complete');
    await click('Reactivate organization');
    await click('Confirm reactivation');
    await admin.getByText(/Members must sign in again/).waitFor();
    await tenant.reload();
    await heading('Welcome back');
    await login();
    await heading('Overview');
    await button(tenant, 'Administration').click();
    await button(tenant, 'Audit history').click();
    await tenant.getByText('ORGANIZATION REACTIVATED', { exact: true }).waitFor();
    await tenant.getByText('ORGANIZATION SUSPENDED', { exact: true }).waitFor();
    assert.equal(await tenant.getByText(/Cancelled pause/).count(), 0);
  } finally {
    await browser.close();
  }
}
