import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

export async function settingsWalkthrough(origin, storageState, rehearsal) {
  const browser = await chromium.launch({ channel: 'msedge', headless: rehearsal });
  try {
    const context = await browser.newContext({ baseURL: origin, viewport: null, storageState });
    const button = (page, name) => page.getByRole('button', { name, exact: true });
    async function open() {
      const view = await context.newPage();
      await view.goto('/dashboard');
      await button(view, 'Administration').click();
      await button(view, 'Reporting settings').click();
      await view.getByLabel('Country code').waitFor();
      return view;
    }
    const page = await open();
    if (!rehearsal) {
      await page.waitForEvent('close', { timeout: 0 });
      return;
    }
    const stale = await open();
    const click = name => button(page, name).click();
    const currency = page.getByLabel('Base currency');
    const tax = page.getByLabel('Default tax treatment');
    const reason = page.getByLabel('Reason for change');
    await page.setViewportSize({ width: 375, height: 812 });
    await currency.selectOption('USD');
    await tax.selectOption('false');
    await page.getByLabel('Reporting framework hint').selectOption('GENERAL_GHG');
    await page.getByLabel(/Legal entity code/).fill('DEMO-5');
    assert.ok(await button(page, 'Review changes').isDisabled());
    await reason.fill('Update upload preferences');
    await click('Review changes');
    const dialog = page.getByRole('dialog', { name: 'Confirm reporting settings' });
    await dialog.getByText(/INR → USD/).waitFor();
    assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth));
    await click('Cancel');
    const [reloaded] = await Promise.all([
      page.waitForResponse(response => response.url().endsWith('/org/reporting-settings') && response.request().method() === 'GET'),
      click('Reload settings'),
    ]);
    assert.equal((await reloaded.json()).data.baseCurrency, 'INR');
    await page.getByRole('option', { name: 'INR', selected: true }).waitFor({ state: 'attached' });
    assert.equal(await currency.inputValue(), 'INR');
    await currency.selectOption('USD');
    await tax.selectOption('false');
    await page.getByLabel('Reporting framework hint').selectOption('GENERAL_GHG');
    await page.getByLabel(/Legal entity code/).fill('DEMO-5');
    await reason.fill('Update upload preferences');
    await click('Review changes');
    await click('Confirm changes');
    await page.getByText(/Reporting settings saved/).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await stale.getByLabel('Base currency').selectOption('EUR');
    await stale.getByLabel('Reason for change').fill('Outdated edit');
    await button(stale, 'Review changes').click();
    await button(stale, 'Confirm changes').click();
    await stale.getByText(/Settings changed/).waitFor();
    await stale.close();
    await click('My account');
    await page.getByText('Fixture Industries · IN · USD').waitFor();
    await click('Overview');
    await click('Upload file');
    assert.equal(await page.getByLabel('Batch currency').inputValue(), 'USD');
    assert.equal(await page.getByLabel('Tax treatment').inputValue(), 'false');
    await page.getByLabel('Source').selectOption('sample');
    await click('Upload ledger');
    await page.getByText('836.1695 tCO₂e').waitFor();
    await click('Administration');
    await click('Reporting settings');
    await page.getByText(/Ledger batch recorded/).waitFor();
    assert.ok(await currency.isDisabled() && await page.getByLabel('Country code').isDisabled());
    assert.ok(await tax.isEnabled());
    await click('Audit history');
    await page.getByText('REPORTING SETTINGS UPDATED', { exact: true }).waitFor();
    await page.getByText('Reason · Update upload preferences').waitFor();
    assert.equal(await page.getByText(/Outdated edit/).count(), 0);
  } finally {
    await browser.close();
  }
}
