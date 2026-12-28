import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright-core';

export async function ruleWalkthrough(origin, storageState, rehearsal) {
  const browser = await chromium.launch({ channel: 'msedge', headless: rehearsal });
  try {
    const admin = await browser.newPage({ baseURL: origin, storageState, viewport: null });
    const context = await browser.newContext({ baseURL: origin, viewport: null, timezoneId: 'Asia/Kolkata' });
    const tenant = await context.newPage();
    const button = (page, name) => page.getByRole('button', { name, exact: true });
    const click = name => button(tenant, name).click();
    const row = (page, name) => page.getByRole('article', { name, exact: true });
    const select = (page, name, value) => page.getByRole('combobox', { name, exact: true }).selectOption(value);
    const fill = (page, name, value) => page.getByRole('textbox', { name, exact: true }).fill(value);
    const local = 'Apex services';
    const global = 'Demo exclusion';
    const initial = '836.1695 tCO₂e';
    const fits = async () => assert.ok(await tenant.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    async function visit(page) {
      await button(page, 'Administration').click();
      await button(page, 'Mapping rules').click();
      await row(page, 'Payroll').waitFor();
    }
    async function confirm(page, reason) {
      await fill(page, 'Reason for change', reason);
      await button(page, 'Review changes').click();
      await button(page, 'Confirm changes').click();
    }
    await admin.goto('/dashboard');
    await visit(admin);
    await tenant.goto('/login');
    await tenant.getByText('Create a workspace').click();
    await tenant.getByRole('heading', { name: 'Create a workspace' }).waitFor();
    const values = { fullName: 'Fixture Owner', organizationName: 'Fixture Industries',
      email: 'owner@example.org', password: 'Demo9' + randomUUID() };
    for (const [name, value] of Object.entries(values)) await tenant.locator('input[name="' + name + '"]').fill(value);
    await click('Create workspace');
    await tenant.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
    await click('Upload file');
    await tenant.getByLabel('Source').selectOption('sample');
    await click('Upload ledger');
    await tenant.getByText(initial, { exact: true }).waitFor();
    await visit(tenant);
    await tenant.bringToFront();
    if (!rehearsal) {
      await Promise.all([admin, tenant].map(page => page.waitForEvent('close', { timeout: 0 })));
      return;
    }
    assert.equal(await button(row(tenant, 'Payroll'), 'Edit rule').count(), 0);
    await button(row(admin, 'Payroll'), 'Edit rule').waitFor();
    await button(admin, 'Create rule').click();
    await fill(admin, 'Rule name', global);
    await select(admin, 'Rule kind', 'EXCLUSION');
    await select(admin, 'Exclusion reason', 'NON_EMISSION_TRANSFER');
    await fill(admin, 'Patterns or codes', 'fixture transfer');
    await confirm(admin, 'Demo global exclusion');
    await row(admin, global).waitFor();
    await tenant.setViewportSize({ width: 375, height: 812 });
    await select(tenant, 'Filter by scope', 'GLOBAL');
    await row(tenant, global).getByText('Read only').waitFor();
    await fits();
    await select(tenant, 'Filter by scope', 'ORGANIZATION');
    await tenant.getByText('No matching rules.').waitFor();
    await click('Create rule');
    await fill(tenant, 'Rule name', local);
    await tenant.getByLabel('Priority', { exact: true }).fill('5');
    await select(tenant, 'Pattern type', 'REGEX');
    await fill(tenant, 'Patterns or codes', '(a)\\1');
    await select(tenant, 'Target category', 'PROFESSIONAL_SERVICES');
    assert.ok(await button(tenant, 'Review changes').isDisabled());
    await confirm(tenant, 'Test invalid pattern');
    await tenant.getByRole('alert').filter({ hasText: /unsupported RE2/ }).waitFor();
    await select(tenant, 'Pattern type', 'EXACT_CODE');
    assert.ok(await tenant.getByRole('combobox', { name: 'Match field' }).isDisabled());
    await fill(tenant, 'Patterns or codes', '5990');
    await fill(tenant, 'Reason for change', 'Route Apex invoices');
    await fits();
    await click('Review changes');
    const dialog = tenant.getByRole('dialog');
    await dialog.getByText('5990').waitFor();
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
    await click('Cancel');
    await dialog.waitFor({ state: 'hidden' });
    await click('Review changes');
    await click('Confirm changes');
    await row(tenant, local).waitFor();
    const response = await tenant.request.get('/api/v1/admin/mapping-rules?scope=ORGANIZATION');
    assert.equal(response.status(), 200);
    const { effectiveAt } = (await response.json()).data.find(rule => rule.ruleName === local);
    const stamp = 'time[datetime="' + effectiveAt + '"]';
    const utc = effectiveAt.slice(0, 19).replace('T', ' ') + ' UTC';
    assert.equal(await row(tenant, local).locator(stamp).innerText(), utc);
    await fits();
    await admin.reload();
    await visit(admin);
    assert.equal(await row(admin, local).count(), 0);
    await click('Open ledger batches →');
    await tenant.getByText(initial, { exact: true }).waitFor();
    await click('Recalculate batch');
    await click('Preview recalculation');
    await dialog.getByText(/836.1695 → 852.4055/).waitFor();
    await dialog.getByText(/Pending 1 → 0/).waitFor();
    await click('Close');
    await tenant.getByText(initial, { exact: true }).waitFor();
    await click('Recalculate batch');
    await click('Preview recalculation');
    await click('Confirm recalculation');
    await tenant.getByText(/Recalculated .*852.4055.*0 pending/).waitFor();
    await visit(tenant);
    const stale = await context.newPage();
    await stale.goto('/dashboard');
    await visit(stale);
    for (const page of [stale, tenant]) {
      await button(row(page, local), 'Edit rule').click();
      await select(page, 'Status', 'no');
    }
    await confirm(tenant, 'Disable Apex mapping');
    await row(tenant, local).getByText(/Inactive/).waitFor();
    await confirm(stale, 'Outdated edit');
    await stale.getByText(/Reload the rule/).waitFor();
    await stale.close();
    await select(tenant, 'Filter by status', 'false');
    await tenant.getByText('1 rule', { exact: true }).waitFor();
    await click('Audit history');
    await tenant.getByText('RULE CREATED', { exact: true }).waitFor();
    await tenant.getByText('RULE UPDATED', { exact: true }).waitFor();
    await tenant.getByText('Reason · Disable Apex mapping').waitFor();
    // Revision zero appears in both the creation event and the update's before snapshot.
    const original = tenant.locator('small').filter({ hasText: 'Effective ' + utc + ' · Revision 0' });
    assert.deepEqual(await original.locator(stamp).allInnerTexts(), [utc, utc]);
    assert.equal(await tenant.getByText(/Outdated edit|Test invalid pattern|Demo global exclusion/).count(), 0);
    await fits();
    await click('Mapping rules');
    await click('Open ledger batches →');
    await tenant.getByText('852.4055 tCO₂e', { exact: true }).waitFor();
    await click('Recalculate batch');
    await dialog.getByText(/836.1695 → 852.4055/).waitFor();
    await click('Preview recalculation');
    await dialog.getByText(/852.4055 → 836.1695/).waitFor();
    await click('Close');
    await click('6 calculated');
    await tenant.locator('.ledgerRow').filter({ hasText: 'INV-1006' }).click();
    await dialog.getByText(/Apex services · Priority 5/).waitFor();
    await dialog.getByText('Organization · Revision 0').first().waitFor();
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
  } finally {
    await browser.close();
  }
}
