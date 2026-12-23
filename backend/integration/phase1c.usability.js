import { queueAccessibility } from './phase1c.accessibility.js';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { Organization, User, LedgerTransaction, TransactionHistory } from '../src/models/index.js';
import { ingest } from '../src/services/ingestion.js';

const custom = fileURLToPath(new URL('../test/phase1c-custom.csv', import.meta.url));

async function fixture(task, passwordHash) {
  const org = await Organization.create({ name: 'Practice ' + task });
  const actor = await User.create({ organizationId: org.id, role: 'SUSTAINABILITY_ANALYST',
    fullName: 'Practice Analyst', email: task + '@example.org', passwordHash, mustChangePassword: false });
  if (task === 'review') {
    const csv = 'externalTxnId,txnDate,vendorName,description,rawAmount,currency\n' +
      Array.from({ length: 50 }, (_, i) => 'CASE-' + (101 + i) + ',2026-08-01,Juniper Works,Invoice ' + (i + 1) + ',1000,INR').join('\n');
    const result = await ingest({ organizationId: org.id }, actor,
      { filename: 'practice.csv', bytes: Buffer.from(csv) }, { reportingPeriod: '2026-Q3', currency: 'INR', excludeTax: true });
    assert.equal(result.summary.needsReviewRows, 50);
  }
  return actor;
}

async function resolve(page) {
  const click = name => page.getByRole('button', { name, exact: true }).click();
  const decide = async count => {
    const dialog = page.getByRole('dialog');
    await dialog.locator('[name=action]').selectOption('CATEGORIZE');
    await dialog.locator('[name=mappedCategory]').selectOption('PACKAGING');
    await dialog.locator('[name=decisionReason]').selectOption('INVOICE_VERIFIED');
    await click('Preview impact');
    await click(count === 1 ? 'Confirm decision' : 'Confirm 49 decisions');
  };
  await page.locator('.ledgerRow').first().press('Enter');
  await decide(1);
  await page.getByText(/49 transactions ·/).waitFor();
  const boxes = page.getByRole('checkbox');
  for (let i = 0; i < 25; i++) await boxes.nth(i).check();
  await click('Next');
  await page.getByText(/Page 2 of 2/).waitFor();
  await page.getByRole('checkbox').nth(24).waitFor({ state: 'detached' });
  for (let i = 0; i < 24; i++) await boxes.nth(i).check();
  await page.getByText('49 of 100 selected').waitFor();
  await click('Review selected');
  await decide(49);
}

async function baseline(page, task) {
  const click = name => page.getByRole('button', { name, exact: true }).click();
  await click(task === 'sample' ? 'Load sample ledger' : 'Upload file');
  if (task === 'custom') {
    await page.getByLabel('Year').fill('2026');
    await page.getByLabel('Reporting period').selectOption('Q3');
    await page.locator('input[type=file]').setInputFiles(custom);
  }
  await click('Upload ledger');
  await page.getByRole('heading', { name: 'Ledger upload complete' }).waitFor();
  await click('Overview');
}

// Only called inside the browser harness after temporary database setup.
export async function exercise(origin, password, passwordHash, manual) {
  for (const task of ['sample', 'custom', 'review']) {
    const actor = await fixture(task, passwordHash);
    const browser = await chromium.launch({ channel: 'msedge', headless: !manual });
    try {
      const page = await browser.newPage({ baseURL: origin, viewport: manual ? null : { width: 1366, height: 768 } });
      page.setDefaultTimeout(manual ? 30 * 60 * 1000 : 15000);
      await page.goto('/login');
      await page.locator('input[name=email]').fill(actor.email);
      await page.locator('input[name=password]').fill(password);
      const login = page.waitForRequest(r => r.url().endsWith('/auth/login'),
        { timeout: manual ? 30 * 60 * 1000 : 15000 }).then(() => performance.now());
      if (manual) console.log('Practice ' + task + ' ready. Click Sign in. ' + (task === 'custom' ? custom : ''));
      else await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      let start = await login;
      if (task === 'review') {
        if (!manual) await page.locator('nav button').filter({ hasText: /^Review/ }).click();
        await page.getByText(/50 transactions ·/).waitFor();
        if (!manual) await queueAccessibility(page);
        if (manual) console.log('Review timer started. Categorize all 50 invoices as Packaging.');
        start = performance.now();
        if (!manual) await resolve(page);
        await page.getByText('No transactions need review.', { exact: true }).waitFor();
      } else {
        if (!manual) await baseline(page, task);
        const value = task === 'sample' ? '836.1695' : '5.45';
        await page.locator('article').filter({ hasText: 'Gross estimate' }).getByText(value, { exact: true }).waitFor();
      }
      const seconds = (performance.now() - start) / 1000;
      if (task === 'review') {
        const scope = { organizationId: actor.organizationId };
        assert.equal(await LedgerTransaction.countDocuments({ ...scope, calculationStatus: 'CALCULATED', mappedCategory: 'PACKAGING' }), 50);
        assert.equal(await TransactionHistory.countDocuments(scope), 50);
      }
      console.log((manual ? 'HUMAN' : 'AUTOMATED') + ' ' + task + ' ' + seconds.toFixed(2) + ' seconds');
      if (manual) {
        console.log('Time recorded above. Close this practice window to continue.');
        await page.waitForEvent('close', { timeout: 0 });
      }
    } finally { await browser.close(); }
  }
}
