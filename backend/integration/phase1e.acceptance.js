import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright-core';
import bcrypt from 'bcryptjs';
import { User } from '../src/models/index.js';

// Called only from the disposable replica-set browser harness.
export async function acceptanceWalkthrough(origin, storageState, rehearsal) {
  const browser = await chromium.launch({ channel: 'msedge', headless: rehearsal });
  const pages = [];
  const button = (page, name) => page.getByRole('button', { name, exact: true });
  async function open(state) {
    const page = await browser.newPage({ baseURL: origin, storageState: state, viewport: null });
    pages.push(page);
    await page.goto(state ? '/dashboard' : '/login');
    return page;
  }
  try {
    const owner = await open();
    await owner.getByText('Create a workspace').click();
    await owner.getByRole('heading', { name: 'Create a workspace' }).waitFor();
    const email = 'owner@example.org';
    const fields = { email, password: 'Demo9' + randomUUID(), fullName: 'Demo Owner', organizationName: 'Fixture Industries' };
    for (const [name, value] of Object.entries(fields)) await owner.locator('input[name="' + name + '"]').fill(value);
    await button(owner, 'Create workspace').click();
    await button(owner, 'Upload file').click();
    await owner.getByLabel('Source').selectOption('sample');
    await button(owner, 'Upload ledger').click();
    await owner.getByText('836.1695 tCO₂e', { exact: true }).waitFor();
    await button(owner, 'Treasury').click();
    await button(owner, 'Set budget').click();
    await owner.getByLabel('Allocation', { exact: true }).fill('10000');
    await owner.getByLabel('Fiscal year', { exact: true }).fill('FY2026-27');
    await button(owner, 'Save budget').click();
    await owner.getByText('Budget saved.').waitFor();
    await button(owner, 'Overview').click();
    const { organizationId } = await User.findOne({ email });
    const clients = {};
    for (const role of ['SUSTAINABILITY_ANALYST', 'TREASURY_MANAGER', 'AUDITOR_VIEWER']) {
      const password = 'Demo9' + randomUUID();
      const address = role.toLowerCase() + '@example.org';
      await User.create({ role, organizationId, email: address, fullName: 'Demo ' + role,
        passwordHash: await bcrypt.hash(password, 10), mustChangePassword: false });
      const page = clients[role] = await open();
      await page.locator('input[name=email]').fill(address);
      await page.locator('input[name=password]').fill(password);
      await button(page, 'Sign in').click();
      await page.getByRole('heading', { name: 'Spend coverage' }).waitFor();
      assert.equal(await button(page, 'Administration').count(), role === 'AUDITOR_VIEWER' ? 1 : 0);
    }
    const admin = await open(storageState);
    await button(admin, 'Administration').click();
    await button(admin, 'Platform settings').click();
    await admin.getByLabel('Review warning (days)').waitFor();
    const { SUSTAINABILITY_ANALYST: analyst, TREASURY_MANAGER: manager, AUDITOR_VIEWER: auditor } = clients;
    await analyst.locator('nav button').filter({ hasText: /^Review/ }).click();
    const invoice = analyst.locator('.ledgerRow').filter({ hasText: 'INV-1006' });
    await invoice.waitFor();
    await owner.bringToFront();
    if (!rehearsal) {
      await Promise.all(pages.map(page => page.isClosed() ? undefined : page.waitForEvent('close', { timeout: 0 })));
      return;
    }
    await invoice.click();
    const decision = analyst.getByRole('dialog');
    await decision.locator('[name=action]').selectOption('CATEGORIZE');
    await decision.locator('[name=mappedCategory]').selectOption('PROFESSIONAL_SERVICES');
    await decision.locator('[name=decisionReason]').selectOption('INVOICE_VERIFIED');
    await button(analyst, 'Preview impact').click();
    await analyst.getByText(/836.1695 → 852.4055/).waitFor();
    await button(analyst, 'Confirm decision').click();
    await analyst.getByText(/Decision saved.*852.4055/).waitFor();
    await button(manager, 'Treasury').click();
    await button(manager, 'Preview quote for Sundarbans & Coastal Mangrove Restoration').click();
    const modal = manager.getByRole('dialog');
    await modal.getByLabel('Reporting period').selectOption('2026-Q3');
    await modal.getByLabel('Quantity (tCO₂e)').fill('2');
    await button(manager, 'Calculate quote').click();
    await button(manager, 'Review simulation').click();
    await button(manager, 'Confirm simulated retirement').click();
    await modal.getByRole('heading', { name: 'Simulated retirement receipt' }).waitFor();
    await button(auditor, 'Administration').click();
    await auditor.getByText('Simulated retirement', { exact: true }).click();
    await auditor.getByText('INR 7,700.00', { exact: true }).waitFor();
    await auditor.getByText('TRANSACTION RECLASSIFIED', { exact: true }).waitFor();
    await owner.reload();
    await owner.getByText('850.4055', { exact: true }).waitFor();
    await button(owner, 'Sign out').click();
    await owner.getByText('You have signed out.').waitFor();
  } finally {
    await browser.close();
  }
}
