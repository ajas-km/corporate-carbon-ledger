import { auditWalkthrough } from './phase1e.audit.js';
import { governanceWalkthrough } from './phase1e.governance.js';
import { projectWalkthrough } from './phase1e.catalog.js';
import { ruleWalkthrough } from './phase1e.mapping.js';
import { factorWalkthrough } from './phase1e.registry.js';
import { accessibility, treasuryLayout } from './phase1c.accessibility.js';
import { provisionWalkthrough } from './phase1e.provision.js';
import { organizationWalkthrough } from './phase1e.organizations.js';
import { settingsWalkthrough } from './phase1e.settings.js';
import { exercise } from './phase1c.usability.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { authConfig } from '../src/config/auth.js';
import { seedAdmin } from '../src/seed/admin.js';
import { seedCatalog } from '../src/seed/catalog.js';
import * as models from '../src/models/index.js';

const frontend = fileURLToPath(new URL('../../frontend/', import.meta.url));
const webRequire = createRequire(join(frontend, 'package.json'));

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}

// Build a separate copy so its API rewrite cannot point the normal app at test data.
async function buildWeb(dir, api) {
  for (const entry of ['src', 'public', 'next.config.mjs', 'tsconfig.json', 'package.json']) {
    await cp(join(frontend, entry), join(dir, entry), { recursive: true });
  }
  process.env.API_INTERNAL_URL = api;
  process.env.NEXT_TELEMETRY_DISABLED = '1';
  process.env.NODE_ENV = 'production';
  await promisify(execFile)(process.execPath, [webRequire.resolve('next/dist/bin/next'), 'build'], {
    cwd: dir, windowsHide: true, timeout: 120000,
  });
  const app = webRequire('next')({ dev: false, dir });
  await app.prepare();
  return app;
}

const scenario = process.argv.includes('--preview-audit') ? 'TC-08 factor update and simulated retirement audit' :
  'Phases 1A–1E · Edge → Next.js rewrite → Express → Docker replica set';
test(scenario, async t => {
  const db = 'ledger_test_' + randomUUID().replaceAll('-', '');
  await mongoose.connect('mongodb://127.0.0.1:27018/' + db + '?replicaSet=rs0&directConnection=true',
    { serverSelectionTimeoutMS: 5000 });
  t.after(async () => {
    try {
      assert.equal(mongoose.connection.name, db);
      await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });
  await Promise.all(Object.values(models).map(Model => Model.init()));
  const password = 'Local9' + randomUUID();
  const adminEmail = 'admin@example.org';
  await seedAdmin(adminEmail, password);
  await seedCatalog(adminEmail);
  const scratch = join(frontend, '.local');
  await mkdir(scratch, { recursive: true });
  const dir = await mkdtemp(join(scratch, 'phase1a-'));
  const web = createServer();
  let app, browser, api;
  try {
    const origin = await listen(web);
    const config = authConfig({ CORS_ORIGIN: origin, JWT_SECRET: randomUUID() });
    api = createServer(createApp(async () => {
      const hello = await mongoose.connection.db.admin().command({ hello: 1 });
      assert.ok(hello.isWritablePrimary && hello.setName === 'rs0');
    }, config));
    app = await buildWeb(dir, await listen(api));
    web.on('request', app.getRequestHandler());

    if (process.argv.includes('--usability')) {
      await exercise(origin, password, await bcrypt.hash(password, 10), true);
      return;
    }
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const page = await browser.newPage({ baseURL: origin, viewport: { width: 1280, height: 800 } });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const fill = (name, value) => page.locator('input[name="' + name + '"]').fill(value);
    const click = name => page.getByRole('button', { name, exact: true }).click();
    const heading = name => page.getByRole('heading', { name, exact: true }).waitFor();
    const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const manualAccess = process.argv.includes('--preview-access');
    const manualAdmin = manualAccess || process.argv.includes('--preview-admin');
    async function previewRole() {
      if (!manualAdmin) return;
      const rehearsal = process.argv.includes('--rehearse');
      const preview = await chromium.launch({ channel: 'msedge', headless: rehearsal });
      try {
        const view = await preview.newPage({ baseURL: origin, viewport: null,
          storageState: await page.context().storageState() });
        await view.goto('/dashboard');
        await view.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
        const role = await page.locator('.top span').innerText();
        assert.equal(await view.locator('.top span').innerText(), role);
        t.diagnostic('Administration preview opened for ' + role);
        if (!rehearsal) await view.waitForEvent('close', { timeout: 0 });
      } finally {
        await preview.close();
      }
    }
    const signIn = async (email, secret) => {
      await fill('email', email);
      await fill('password', secret);
      await click('Sign in');
    };
    const signOut = async () => {
      await click('Sign out');
      await heading('Welcome back');
      await page.getByText('You have signed out.').waitFor();
      assert.ok(!(await page.context().cookies()).some(c => c.name === 'accessToken'));
    };

    await page.goto('/status');
    await page.getByText('Connected', { exact: true }).nth(1).waitFor();
    await page.goto('/dashboard');
    await heading('Welcome back');
    const registry = process.argv.includes('--preview-registry');
    const mapping = process.argv.includes('--preview-mapping');
    const catalogPreview = process.argv.includes('--preview-catalog');
    const governance = process.argv.includes('--preview-governance');
    const auditPreview = process.argv.includes('--preview-audit');
    const acceptance = process.argv.includes('--preview-acceptance');
    if (acceptance || auditPreview || governance || catalogPreview || mapping || registry || process.argv.includes('--preview-organizations')) {
      await signIn(adminEmail, password);
      await heading('Change your password');
      const replacement = 'New9' + randomUUID();
      await fill('currentPassword', password);
      await fill('newPassword', replacement);
      await fill('confirm', replacement);
      await click('Update password');
      await heading('Overview');
      const walkthrough = acceptance ? (await import('./phase1e.acceptance.js')).acceptanceWalkthrough :
        auditPreview ? auditWalkthrough : governance ? governanceWalkthrough : catalogPreview ? projectWalkthrough : mapping ? ruleWalkthrough : registry ? factorWalkthrough : organizationWalkthrough;
      await walkthrough(origin, await page.context().storageState(), process.argv.includes('--rehearse'));
      return;
    }
    await page.getByText('Create a workspace').click();
    await heading('Create a workspace');
    await fill('fullName', 'Test Owner');
    await fill('organizationName', 'Fixture Industries');
    await fill('email', 'owner@example.org');
    await fill('password', password);
    await click('Create workspace');
    await heading('Overview');
    const cookie = (await page.context().cookies()).find(c => c.name === 'accessToken');
    assert.ok(cookie?.httpOnly && cookie.sameSite === 'Lax');
    await page.reload();
    await heading('Overview');
    await heading('Start your emissions estimate');
    if (process.argv.includes('--preview-settings')) {
      await settingsWalkthrough(origin, await page.context().storageState(), process.argv.includes('--rehearse'));
      return;
    }
    if (process.argv.includes('--preview-provision')) {
      await provisionWalkthrough(origin, await page.context().storageState(), process.argv.includes('--rehearse'));
      return;
    }
    const owner = await models.User.findOne({ email: 'owner@example.org' });
    const employee = await models.User.create({ role: 'SUSTAINABILITY_ANALYST', fullName: 'Alex Morgan',
      email: 'alex@example.org', passwordHash: await bcrypt.hash(randomUUID(), 10),
      organizationId: owner.organizationId, mustChangePassword: false });
    if (manualAccess) {
      console.log('Temporary organization ID for access review:', String(owner.organizationId));
      await previewRole();
      await signOut();
      await signIn(adminEmail, password);
      await heading('Change your password');
      const replacement = 'New9' + randomUUID();
      await fill('currentPassword', password);
      await fill('newPassword', replacement);
      await fill('confirm', replacement);
      await click('Update password');
      await heading('Overview');
      await previewRole();
      return;
    }
    await previewRole();
    await click('Administration');
    const editor = page.getByRole('dialog', { name: 'Edit user access' });
    const editAlex = () => click('Edit access for alex@example.org');
    const reason = editor.getByLabel('Reason for change');
    const reviewChange = async () => {
      await reason.fill('Review team responsibilities');
      await click('Review change');
    };
    const confirmChange = async () => {
      await reviewChange();
      await click('Confirm change');
      await editor.waitFor({ state: 'hidden' });
    };
    await editAlex();
    assert.equal(await editor.locator('option[value="SYSTEM_ADMIN"]').count(), 0);
    await editor.getByRole('combobox', { name: 'Role', exact: true }).selectOption('AUDITOR_VIEWER');
    assert.ok(await editor.getByRole('button', { name: 'Review change' }).isDisabled());
    await reviewChange();
    await click('Cancel');
    assert.equal(await models.AuditLog.countDocuments({ targetId: employee.id }), 0);
    const staleTab = await browser.newPage({ baseURL: origin, storageState: await page.context().storageState() });
    await staleTab.goto('/dashboard');
    await staleTab.getByRole('button', { name: 'Administration' }).click();
    await staleTab.getByRole('button', { name: 'Edit access for alex@example.org' }).click();
    await editAlex();
    await editor.getByRole('combobox', { name: 'Role', exact: true }).selectOption('AUDITOR_VIEWER');
    await confirmChange();
    await staleTab.getByRole('combobox', { name: 'Account status' }).selectOption('SUSPENDED');
    await staleTab.getByLabel('Reason for change').fill('Outdated change');
    await staleTab.getByRole('button', { name: 'Review change' }).click();
    await staleTab.getByRole('button', { name: 'Confirm change' }).click();
    await staleTab.getByText(/Access changed since/).waitFor();
    await staleTab.close();
    for (const status of ['SUSPENDED', 'ACTIVE']) {
      await editAlex();
      await editor.getByRole('combobox', { name: 'Account status' }).selectOption(status);
      await confirmChange();
    }
    await click('Edit access for owner@example.org');
    await editor.getByRole('combobox', { name: 'Account status' }).selectOption('SUSPENDED');
    await reviewChange();
    await click('Confirm change');
    await editor.getByText(/Keep at least one active administrator/).waitFor();
    await page.keyboard.press('Escape');
    await click('Audit history');
    await page.getByText('Reason · Review team responsibilities').first().waitFor();
    assert.equal(await models.AuditLog.countDocuments({ targetId: employee.id }), 3);
    t.diagnostic('Step 2 access changes, cancellation, stale tab, last admin and audit passed');
    await click('Treasury');
    const catalog = page.getByRole('region', { name: 'Simulated project catalog' });
    await catalog.getByText('3 projects', { exact: true }).waitFor();
    await catalog.getByRole('combobox', { name: 'Registry' }).selectOption('GOLD_STANDARD');
    await catalog.getByRole('combobox', { name: 'Project type' }).selectOption('CLEAN_COOKSTOVES');
    await catalog.getByLabel('Country').fill('india');
    const maxPrice = catalog.getByLabel('Max price per tonne');
    await maxPrice.fill('950');
    await click('Apply filters');
    await catalog.getByText('1 project', { exact: true }).waitFor();
    await catalog.getByText('Rural Improved Clean Cookstoves Initiative').waitFor();
    await catalog.locator('summary').click();
    await catalog.getByText(/Vintage year 2025/).waitFor();
    await maxPrice.fill('-1');
    await click('Apply filters');
    await catalog.getByRole('alert').waitFor();
    await maxPrice.fill('949');
    await click('Apply filters');
    await catalog.getByText(/No matching projects/).waitFor();
    await click('Reset filters');
    await catalog.getByText('3 projects', { exact: true }).waitFor();
    assert.equal(await maxPrice.inputValue(), '');
    await page.route('**/api/v1/treasury/projects', route => route.fulfill({
      status: 503, json: { success: false, error: { message: 'Catalog unavailable' } },
    }), { times: 1 });
    await click('Apply filters');
    await click('Retry catalog');
    await catalog.getByText('3 projects', { exact: true }).waitFor();
    await treasuryLayout(page, 'Treasury catalog and history');
    await click('Set budget');
    await treasuryLayout(page, 'Budget editor');
    await page.getByLabel('Allocation').fill('100.123');
    await page.getByLabel('Fiscal year').fill('FY2026-27');
    await click('Save budget');
    await page.getByText(/up to two decimals/).waitFor();
    await click('Cancel');
    await click('Set budget');
    await page.getByLabel('Allocation').fill('500000.25');
    await page.getByLabel('Fiscal year').fill('FY2026-27');
    await click('Save budget');
    await page.getByText('Budget saved.').waitFor();
    await page.getByText(/5,00,000.25/).first().waitFor();
    await fits();
    await click('Administration');
    await click('Audit history');
    const budgetEvent = page.locator('details').filter({ hasText: 'Simulated budget update' }).first();
    await budgetEvent.locator('summary').press('Enter');
    await budgetEvent.getByText('INR 5,00,000.25', { exact: true }).first().waitFor();
    await fits();
    await click('Overview');
    await click('Load sample ledger');
    await page.getByText(/7 illustrative invoices/).waitFor();
    await click('Overview');
    await click('Upload file');
    const select = (label, value) => page.getByLabel(label).selectOption(value);
    const picker = page.locator('input[type=file]');
    const chooseFile = (name, size = 12) => picker.setInputFiles({
      name, mimeType: 'application/octet-stream', buffer: Buffer.alloc(size),
    });
    await page.getByLabel('Year').fill('2024');
    await select('Reporting period', 'February');
    await page.getByText('2024-02 · 1 February – 29 February 2024').waitFor();
    await select('Reporting period', 'Q4');
    await page.getByText('2024-Q4 · 1 October – 31 December 2024').waitFor();
    assert.equal(await page.getByLabel('Batch currency').inputValue(), 'INR');
    assert.equal(await page.getByLabel('Tax treatment').inputValue(), 'true');
    await select('Batch currency', 'EUR');
    await select('Tax treatment', 'false');
    await chooseFile('bad.txt');
    await page.getByText('Choose a CSV or JSON file.').waitFor();
    await chooseFile('large.csv', 10 * 1024 * 1024 + 1);
    await page.getByText('Choose a file up to 10 MB.').waitFor();
    await chooseFile('demo.JSON');
    await page.getByText('demo.JSON').waitFor();
    assert.equal(await page.locator('.upload').getByRole('alert').count(), 0);
    await click('Upload ledger');
    await page.getByText('Malformed JSON. Check quotes, brackets and commas.').waitFor();
    await click('Clear file');
    assert.equal(await page.getByText('demo.JSON').count(), 0);
    await select('Source', 'sample');
    await page.getByText(/2026-Q3 .*30 September 2026 .*INR .*Exclude tax/).waitFor();
    await click('Clear sample');
    assert.equal(await page.getByLabel('Batch currency').inputValue(), 'EUR');
    await select('Source', 'sample');
    await click('Upload ledger');
    await heading('Ledger upload complete');
    await page.locator('nav .queueCount').filter({ hasText: /^\s*1$/ }).waitFor();
    await page.getByText('836.1695 tCO₂e').waitFor();
    const response = await page.request.get('/api/v1/analytics/overview?reportingPeriod=2026-Q3');
    assert.equal(response.status(), 200);
    const overview = (await response.json()).data;
    assert.equal(overview.emissions.grossEstimatedTonnesCo2e, 836.1695);
    assert.equal(overview.ledgerHealth.spendCoveragePercent, 89.52);
    assert.equal(overview.ledgerHealth.needsReviewTransactions, 1);
    t.diagnostic('Authenticated overview through the Next.js proxy reconciles with the sample');
    await page.getByText(/89\.52%/).waitFor();
    await click('Overview');
    await page.getByText('1 transaction needs review').waitFor();
    await page.getByText('836.1695', { exact: true }).first().waitFor();
    await page.getByText('89.52%', { exact: true }).waitFor();
    await page.getByText(/₹1,80,400.00 unresolved/).waitFor();
    await fits();
    await select('Reporting period', '2026-09');
    await heading('No transactions in this period');
    await page.route('**/api/v1/analytics/overview?reportingPeriod=latest', route =>
      route.fulfill({ status: 503, json: { success: false, error: { message: 'Overview temporarily unavailable' } } }),
      { times: 1 });
    await click('Show latest period');
    await page.getByText(/Overview temporarily unavailable/).waitFor();
    await click('Retry');
    await heading('Spend coverage');
    await select('Reporting period', '2026-Q3');
    await click('Review transactions →');
    await heading('Review queue');
    assert.equal(await page.getByLabel('Reporting period').inputValue(), '2026-Q3');
    await click('Overview');
    await heading('Spend coverage');
    assert.equal(await page.getByLabel('Reporting period').inputValue(), '2026-Q3');
    const ranked = page.getByRole('region', { name: 'Ranked contributors' });
    await ranked.getByText('80.02%').first().waitFor();
    await ranked.getByText('100.00%').last().waitFor();
    await page.locator('.recharts-line-curve').waitFor();
    await page.locator('.recharts-bar-rectangle').first().click();
    const breakdown = page.getByRole('dialog').filter({ hasText: 'Close breakdown' });
    await breakdown.getByText(/6,69,120 kg/).waitFor();
    await breakdown.locator('.ledgerRow').filter({ hasText: 'INV-1002' }).click();
    await heading('Transaction details');
    await click('Close');
    await click('Close breakdown');
    await click('Hotspots');
    await click('Vendors');
    await ranked.getByRole('button', { name: /Bharat Steel/ }).press('Enter');
    await breakdown.getByText(/INV-1002/).waitFor();
    assert.equal(await breakdown.locator('.ledgerRow').count(), 1);
    await click('Close breakdown');
    assert.equal(await page.getByLabel('Reporting period').inputValue(), '2026-Q3');
    await page.getByLabel('Show vendors').selectOption('25');
    await ranked.getByText('80.02%').first().waitFor();
    await fits();
    await click('Overview');
    await click('Compare periods');
    await page.getByText(/Only like periods/).waitFor();
    await click('Overview');
    await click('Inspect transactions →');
    await heading('Transactions');
    assert.equal(await page.getByLabel('Reporting period').inputValue(), '2026-Q3');
    await click('Upload');
    await page.getByLabel('Year').fill('2026');
    await select('Reporting period', 'Q3');
    await select('Batch currency', 'INR');
    await select('Reporting period', 'Q4');
    await picker.setInputFiles(fileURLToPath(new URL('../src/seed/sample_ledger_2026_q3.csv', import.meta.url)));
    await click('Upload ledger');
    await page.getByText(/Row 7 .*txnDate.*outside/).waitFor();
    await select('Reporting period', 'Q3');
    await picker.setInputFiles(fileURLToPath(new URL('../src/seed/sample_ledger_2026_q3.csv', import.meta.url)));
    await click('Upload ledger');
    await page.getByText('7 duplicate rows excluded from emissions.').waitFor();
    await page.getByText(/N\/A — No eligible spend/).waitFor();
    await click('Prepare another upload');
    await picker.setInputFiles(fileURLToPath(new URL('../test/grouped-ledger.json', import.meta.url)));
    await click('Upload ledger');
    await page.getByText('USD spend coverage').waitFor();
    await page.getByText('INR spend coverage').waitFor();
    t.diagnostic('Sample, CSV replay, malformed JSON and mixed-currency JSON uploads passed');
    await click('All 2 rows');
    await page.getByText(/2 transactions · File order/).waitFor();
    await click('Batches');
    await heading('Batch history');
    await page.getByText(/3 batches · Newest/).waitFor();
    await select('Status', 'PARTIAL_REVIEW');
    await click('Apply filters');
    await page.getByText(/2 batches · Newest/).waitFor();
    await click('5 calculated');
    await page.getByText(/5 transactions · File order/).waitFor();
    await page.getByLabel('Vendor', { exact: true }).fill('FastTrack');
    await click('Apply filters');
    const freight = page.locator('.ledgerRow').filter({ hasText: 'INV-1001' });
    await freight.click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText(/0\.42 kg CO₂e/).waitFor();
    await dialog.getByText(/86100 kg CO₂e/).waitFor();
    await dialog.getByText('2026-01-01 to open end').waitFor();
    await dialog.getByText(/Freight & Cargo Carriers/).waitFor();
    await dialog.getByText('Global · Revision 0').waitFor();
    await dialog.getByText(/^Rule ID · [a-f0-9]{24}$/).waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await page.getByLabel('Vendor', { exact: true }).inputValue(), 'FastTrack');
    await click('Reset');
    await page.locator('.ledgerRow').filter({ hasText: 'INV-1005' }).click();
    await dialog.getByText('Exclusion rule', { exact: true }).waitFor();
    await dialog.getByText(/GST\/VAT Liability/).waitFor();
    await dialog.getByText('Global · Revision 0').waitFor();
    assert.equal(await dialog.getByText('Rule confidence').count(), 0);
    await click('Close');
    await page.locator('.ledgerRow').filter({ hasText: 'INV-1006' }).click();
    await dialog.getByText(/No category rule matched/).waitFor();
    await click('Close');
    await click('All batches');
    await page.getByLabel('Search', { exact: true }).fill('no-such-invoice');
    await click('Apply filters');
    await page.getByText(/No matches/).waitFor();
    await click('Reset');
    await page.getByText(/16 transactions/).waitFor();
    t.diagnostic('History, count drill-down, factor evidence, review reason, empty state and filter restoration passed');
    await fits();
    await page.locator('nav button').filter({ hasText: /^Review/ }).click();
    await heading('Review queue');
    const pending = page.locator('.ledgerRow').filter({ hasText: 'INV-1006' });
    await pending.first().waitFor();
    const code = await pending.first().locator('small').nth(1).innerText();
    await page.getByLabel('Batch code', { exact: true }).fill(code);
    await page.getByLabel('Search', { exact: true }).fill('INV-1006');
    await click('Apply filters');
    await page.getByText(/1 transaction ·/).waitFor();
    await pending.click();
    await dialog.getByText(/Imported /).waitFor();
    await dialog.locator('[name=action]').selectOption('DEFER');
    await dialog.locator('[name=decisionReason]').selectOption('OTHER');
    await dialog.locator('[name=reviewNote]').fill('Waiting for invoice');
    await click('Preview impact');
    await click('Confirm decision');
    await page.getByText(/Decision saved.*836.1695/).waitFor();
    await click('Review History');
    await page.getByText(/Waiting for invoice/).waitFor();
    await click('Needs Review');
    await pending.click();
    await dialog.locator('[name=action]').selectOption('CATEGORIZE');
    await dialog.locator('[name=mappedCategory]').selectOption('PROFESSIONAL_SERVICES');
    await dialog.locator('[name=decisionReason]').selectOption('INVOICE_VERIFIED');
    await click('Preview impact');
    await dialog.getByText(/836.1695 → 852.4055/).waitFor();
    await click('Confirm decision');
    await page.getByText(/Decision saved.*852.4055/).waitFor();
    await page.getByText(/No matches/).waitFor();
    await click('Review History');
    await heading('Review History');
    await click('Needs Review');
    assert.equal(await page.getByLabel('Search', { exact: true }).inputValue(), 'INV-1006');
    await fits();
    await click('Ledger');
    await click('Batches');
    const sampleCard = page.locator('.batchCard').filter({ hasText: code });
    const recalc = sampleCard.getByRole('button', { name: 'Recalculate batch' });
    await recalc.click();
    await click('Preview recalculation');
    await dialog.getByText(/852.4055 → 852.4055/).waitFor();
    await click('Confirm recalculation');
    await page.getByText(/Recalculated .*0 rows changed/).waitFor();
    await recalc.click();
    await dialog.getByText(/852.4055 → 852.4055/).waitFor();
    await dialog.getByLabel('Recalculation mode').selectOption('force');
    await click('Preview recalculation');
    await dialog.getByRole('alert').waitFor();
    await dialog.getByLabel('Reason for reclassification').fill('Check automatic classification');
    await click('Preview recalculation');
    await dialog.getByText(/852.4055 → 836.1695/).waitFor();
    await click('Confirm forced reclassification');
    await page.getByText(/Recalculated .*836.1695.*1 pending/).waitFor();
    await page.locator('nav button').filter({ hasText: /^Review/ }).click();
    await click('Review History');
    await page.getByText('Check automatic classification').waitFor();
    t.diagnostic('Standard and forced recalculation, reason requirement and history passed');
    const fixtureOrg = await models.Organization.findOne({ name: 'Fixture Industries' });
    fixtureOrg.greenTreasuryBudget = { fiscalYear: 'FY2026-27', allocatedAmount: 1500000, spentAmount: 312000, currency: 'INR' };
    await fixtureOrg.save();
    await models.OffsetRetirement.create({
      organizationId: fixtureOrg.id, projectId: new mongoose.Types.ObjectId(),
      executedBy: (await models.User.findOne({ email: 'owner@example.org' })).id,
      retirementCode: randomUUID(), certificateSerial: randomUUID(), reportingPeriod: '2026-Q3',
      tonnesRetired: 100, pricePerTonneSnapshot: 100, totalCost: 10000, currency: 'INR',
      beneficiaryName: 'Illustrative fixture', retiredAt: new Date(),
    });
    await click('Overview');
    await heading('Spend coverage');
    await select('Reporting period', '');
    await page.getByText('736.1695', { exact: true }).waitFor();
    await page.getByText('836.1695', { exact: true }).waitFor();
    await page.getByText('₹11,88,000.00', { exact: true }).waitFor();
    await page.getByRole('progressbar', { name: 'USD spend coverage' }).waitFor();
    await page.getByRole('progressbar', { name: 'INR spend coverage' }).waitFor();
    await fits();
    await ranked.getByRole('button', { name: /Raw materials/ }).waitFor();
    await page.locator('.recharts-line-curve').waitFor();
    if (process.env.CHECK_OVERVIEW) await page.screenshot({ path: join(frontend, '.local', 'overview.png'), fullPage: true });
    t.diagnostic('Overview period navigation, mixed coverage, retirement and fiscal budget passed');
    let retirementRequests = 0;
    let separateBudgetReads = 0;
    page.on('request', req => {
      if (req.url().endsWith('/org/current')) separateBudgetReads++;
    });
    page.on('request', req => {
      if (req.method() === 'POST' && req.url().endsWith('/treasury/retirements')) retirementRequests++;
    });
    const quoteButton = catalog.getByRole('button', { name: /Preview quote for Sundarbans/ });
    const modal = page.getByRole('dialog');
    const quantity = modal.getByLabel('Quantity (tCO₂e)');
    const quotePeriod = modal.getByLabel('Reporting period');
    const calculate = async value => {
      await quantity.fill(value);
      await modal.getByRole('button', { name: 'Calculate quote' }).click();
    };
    await click('Treasury');
    await quoteButton.press('Enter');
    await page.getByText('₹11,88,000.00', { exact: true }).waitFor();
    assert.equal(separateBudgetReads, 0);
    await modal.waitFor();
    await page.keyboard.press('Tab');
    assert.ok(await modal.evaluate(el => el.contains(document.activeElement)));
    const latestPeriod = await quotePeriod.locator('option').nth(1).textContent();
    assert.ok(latestPeriod);
    assert.equal(await quotePeriod.inputValue(), latestPeriod);
    await calculate('1000000.01');
    await modal.getByText(/at most 1,000,000/).waitFor();
    await quotePeriod.selectOption('2026-Q3');
    await calculate('0.001');
    await modal.getByText(/Enter at least/).waitFor();
    await calculate('4000');
    for (const warning of [/exceeds project inventory/, /exceeds the available budget/, /exceeds the remaining footprint/]) {
      await modal.getByText(warning).waitFor();
    }
    assert.equal(await modal.getByText('Review simulation').count(), 0);
    await treasuryLayout(page, 'Blocked quote');
    await calculate('50');
    await modal.getByText(/Simulated cost.*57,500/).waitFor();
    await modal.getByText(/686.1695/).waitFor();
    await quotePeriod.selectOption('');
    assert.equal(await modal.getByText(/Simulated cost/).count(), 0);
    await quotePeriod.selectOption('2026-Q3');
    // Simulate a catalog edit after opening the dialog but before requesting a fresh quote.
    const original = await models.OffsetProject.findOneAndUpdate({ projectCode: 'PRJ-VCS-2041' },
      { name: 'Updated mangrove project' }, { returnDocument: 'before' });
    await calculate('50');
    await modal.getByText(/Project details changed/).waitFor();
    await click('Review simulation');
    await modal.getByText('Updated mangrove project · PRJ-VCS-2041').waitFor();
    await models.OffsetProject.updateOne({ _id: original._id }, { name: original.name });
    await treasuryLayout(page, 'Confirmation');
    assert.equal(await modal.getByLabel('Beneficiary').inputValue(), fixtureOrg.name);
    await modal.getByLabel('Beneficiary').fill(' X ');
    assert.ok(await modal.getByRole('button', { name: 'Confirm simulated retirement' }).isDisabled());
    await modal.getByLabel('Beneficiary').fill('XY');
    await modal.getByLabel('Reason (optional)').fill('Preview only');
    assert.ok(await modal.getByRole('button', { name: 'Confirm simulated retirement' }).isEnabled());
    await click('Back to quote');
    await quantity.fill('20');
    assert.equal(await modal.getByText('Review simulation').count(), 0);
    await click('Cancel');
    await modal.waitFor({ state: 'hidden' });
    // Use a separate browser context on the temporary server. No production/demo session is reused.
    const manualTreasury = process.argv.includes('--preview-treasury');
    const walkthrough = await chromium.launch({ channel: 'msedge', headless: !manualTreasury });
    try {
      const view = await walkthrough.newPage({ baseURL: origin, viewport: null,
        storageState: await page.context().storageState() });
      await view.goto('/dashboard');
      await view.getByRole('button', { name: 'Treasury', exact: true }).click();
      await view.getByLabel('Reporting period').selectOption('2026-Q3');
      await view.getByText('736.1695 tCO₂e', { exact: true }).waitFor();
      await view.getByRole('button', { name: /Preview quote for Sundarbans/ }).waitFor();
      if (manualTreasury) {
        await view.waitForEvent('close', { timeout: 0 });
        return;
      }
    } finally {
      await walkthrough.close();
    }
    await click('Administration');
    await heading('Administration');
    await page.getByRole('button', { name: 'Users & access', pressed: true }).waitFor();
    await page.getByText('owner@example.org').waitFor();
    assert.equal(await page.getByText(adminEmail).count(), 0);
    await click('Audit history');
    await page.getByText('USER REGISTERED', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Users & access' }).press('Enter');
    await page.getByText('owner@example.org').waitFor();
    assert.equal(await page.getByText('USER REGISTERED', { exact: true }).count(), 0);
    await signOut();
    await page.goto('/dashboard');
    await heading('Welcome back');
    t.diagnostic('Organization registration, session restore, team, audit and logout passed');

    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(adminEmail, password);
    await heading('Change your password');
    await fits();
    await page.goto('/dashboard');
    await heading('Change your password');
    const updated = 'New9' + randomUUID();
    await fill('currentPassword', password);
    await fill('newPassword', updated);
    await fill('confirm', password);
    await click('Update password');
    await page.getByText('The new passwords do not match.').waitFor();
    await fill('confirm', updated);
    await click('Update password');
    await heading('Overview');
    await previewRole();
    await click('Administration');
    await page.getByText(adminEmail).waitFor();
    await page.getByText(/Organization scope/).click();
    await page.getByLabel('Organization ID').fill(String(owner.organizationId));
    await click('Apply scope');
    await editAlex();
    await fits();
    await click('Cancel');
    await click('Reporting settings');
    await page.getByRole('region', { name: 'Organization reporting settings' })
      .getByRole('heading', { name: 'Carbon Ledger Platform' }).waitFor();
    await click('Users & access');
    await page.getByText(/Organization scope/).click();
    await click('Return to platform');
    await page.getByText(adminEmail).waitFor();
    await fits();
    await click('Audit history');
    await page.getByRole('region', { name: 'Audit history' }).getByText('SEED CREATED', { exact: true }).first().waitFor();
    await fits();
    await signOut();
    await signIn(adminEmail, password);
    await page.getByText('Email or password is incorrect.').waitFor();
    await signIn(adminEmail, updated);
    await heading('Overview');
    await signOut();
    t.diagnostic('System administrator first login, password replacement and old credential rejection passed');

    const org = await models.Organization.findOne({ name: 'Fixture Industries' });
    const passwordHash = await bcrypt.hash(password, 10);
    for (const role of ['AUDITOR_VIEWER', 'TREASURY_MANAGER', 'SUSTAINABILITY_ANALYST']) {
      const email = role.toLowerCase() + '@example.org';
      await models.User.create({ role, fullName: 'Test User', email, passwordHash,
        organizationId: org.id, mustChangePassword: false });
      await signIn(email, password);
      await heading('Overview');
      await fits();
      await heading('Spend coverage');
      await page.getByText('736.1695', { exact: true }).waitFor();
      await fits();
      if (role === 'AUDITOR_VIEWER') {
        await page.getByRole('button', { name: 'View review queue →' }).waitFor();
        await click('Hotspots');
        await click('Vendors');
        await page.locator('.recharts-bar-rectangle').first().waitFor();
        await ranked.getByRole('button', { name: /Bharat Steel/ }).click();
        await breakdown.getByText(/INV-1002/).waitFor();
        await fits();
        assert.equal(await breakdown.evaluate(node => node.scrollWidth <= node.clientWidth), true);
        await click('Close breakdown');
        await fits();
        if (process.env.CHECK_OVERVIEW) await page.screenshot({ path: join(frontend, '.local', 'overview-mobile.png'), fullPage: true });
      }
      const nav = await page.locator('nav').innerText();
      assert.ok(!nav.includes('Team') && !nav.includes('Audit history'));
      assert.equal(nav.includes('Administration'), role === 'AUDITOR_VIEWER');
      await previewRole();
      if (manualAdmin) {
        await signOut();
        continue;
      }
      await click('Treasury');
      await heading('Green treasury budget');
      await catalog.getByText('3 projects', { exact: true }).waitFor();
      await catalog.locator('summary').first().click();
      await catalog.getByText(/Vintage year/).first().waitFor();
      await fits();
      if (role === 'AUDITOR_VIEWER') {
        assert.equal(await catalog.getByRole('button', { name: /Preview quote/ }).count(), 0);
      } else {
        await quoteButton.click();
        await quotePeriod.selectOption('2026-Q3');
        await calculate('50');
        await modal.getByText(/Simulated cost.*57,500/).waitFor();
        if (role === 'TREASURY_MANAGER') {
          await click('Review simulation');
          await modal.getByLabel('Beneficiary').fill('Illustrative beneficiary');
        } else {
          await modal.getByText(/quote previews only/).waitFor();
          assert.equal(await modal.getByText('Review simulation').count(), 0);
        }
        assert.ok(await modal.evaluate(el => el.scrollWidth <= el.clientWidth));
        await page.keyboard.press('Escape');
        await modal.waitFor({ state: 'hidden' });
        assert.equal(retirementRequests, 0);
        assert.equal(await models.OffsetRetirement.countDocuments({ organizationId: fixtureOrg.id }), 1);
      }
      if (role === 'TREASURY_MANAGER') {
        await click('Edit budget');
        assert.ok(await page.getByRole('combobox', { name: 'Currency' }).isDisabled());
        assert.ok(await page.getByLabel('Fiscal year').isDisabled());
        await page.getByLabel('Allocation').fill('1');
        await click('Save budget');
        await page.getByText(/cannot be less than spending/).waitFor();
        await fits();
        await click('Cancel');
      } else {
        await page.getByText(/read-only access to this budget/).waitFor();
        assert.equal(await page.getByRole('button', { name: /Edit budget|Set budget/ }).count(), 0);
      }
      assert.ok(nav.includes('Ledger'));
      assert.ok(nav.includes('Review'));
      await page.locator('nav button').filter({ hasText: /^Review/ }).click();
      await heading('Review queue');
      await page.locator('.ledgerRow').first().waitFor();
      assert.equal((await page.locator('.selectableRow input').count()) > 0, role !== 'AUDITOR_VIEWER');
      await page.locator('.ledgerRow').first().click();
      await page.getByRole('dialog').getByText(/Imported /).waitFor();
      assert.equal(await page.getByText('Review actions', { exact: true }).count(), role === 'AUDITOR_VIEWER' ? 0 : 1);
      await fits();
      await click('Close');
      if (role === 'AUDITOR_VIEWER') {
        await click('Ledger');
        await heading('Batch history');
        assert.equal(await page.getByRole('button', { name: 'Upload', exact: true }).count(), 0);
        assert.equal(await page.getByRole('button', { name: 'Recalculate batch' }).count(), 0);
        await sampleCard.getByRole('button', { name: 'Recalculation history' }).click();
        await dialog.getByText(/Forced reclassification/).waitFor();
        await fits();
        await click('Close');
        await click('7 excluded');
        await page.locator('.ledgerRow').filter({ hasText: 'INV-1005' }).click();
        await page.getByRole('dialog').getByText(/Duplicate of an earlier transaction/).waitFor();
        await fits();
        await click('Close');
        await fits();
        await click('Administration');
        await heading('Audit history');
        assert.equal(await page.getByRole('button', { name: 'Offset projects' }).count(), 0);
        assert.equal(await page.getByRole('button', { name: 'Mapping rules' }).count(), 0);
        assert.equal(await page.getByRole('button', { name: 'Emission factors' }).count(), 0);
        assert.equal(await page.getByRole('button', { name: 'Reporting settings' }).count(), 0);
        assert.equal(await page.getByRole('button', { name: 'Users & access' }).count(), 0);
        await page.getByText('USER REGISTERED', { exact: true }).waitFor();
        await fits();
      } else {
        await click('Ledger');
        await chooseFile('transaction'.repeat(10) + '.csv');
        await page.getByText(/transactiontransaction/).waitFor();
        await fits();
        await select('Source', 'sample');
        await click('Upload ledger');
        await heading('Ledger upload complete');
        if (role === 'SUSTAINABILITY_ANALYST') {
          await click('Transactions');
          await page.getByText('Page 1 of 2', { exact: false }).waitFor();
          await click('Next');
          await page.getByText('Page 2 of 2', { exact: false }).waitFor();
          assert.equal(await page.locator('.ledgerRow').count(), 5);
          await click('Previous');
          await page.getByText('Page 1 of 2', { exact: false }).waitFor();
          await page.locator('.ledgerNav').getByRole('button', { name: 'Upload', exact: true }).click();
          await page.getByLabel('Year').fill('2026');
          await select('Reporting period', 'Q3');
          await picker.setInputFiles(fileURLToPath(new URL('../test/bulk-review.csv', import.meta.url)));
          await click('Upload ledger');
          await heading('Ledger upload complete');
          await page.locator('nav button').filter({ hasText: /^Review/ }).click();
          const check = n => page.getByRole('checkbox', { name: 'Select BULK-' + n }).check();
          await check(301);
          await check(302);
          await fits();
          await click('Review selected');
          await dialog.locator('[name=action]').selectOption('CATEGORIZE');
          await dialog.locator('[name=mappedCategory]').selectOption('PACKAGING');
          await dialog.locator('[name=decisionReason]').selectOption('INVOICE_VERIFIED');
          await click('Preview impact');
          await dialog.getByText(/0 → 0.75 tCO₂e/).waitFor();
          await fits();
          await click('Confirm 2 decisions');
          await page.getByText(/2 decisions saved.*0.75/).waitFor();
          await page.getByRole('checkbox', { name: 'Select BULK-301' }).waitFor({ state: 'detached' });
          await check(303);
          await check(304);
          await click('Review selected');
          assert.equal(await dialog.locator('option[value=CATEGORIZE]').count(), 0);
          await dialog.locator('[name=action]').selectOption('EXCLUDE');
          await dialog.locator('[name=decisionReason]').selectOption('ACCOUNTING_CORRECTION');
          await click('Preview impact');
          await click('Confirm 2 decisions');
          await page.getByText(/2 decisions saved.*0 pending/).waitFor();
          t.diagnostic('Bulk categorization and mixed credit exclusion passed on mobile');
          const zero = await page.request.post('/api/v1/ledger/batches/upload', {
            headers: { origin }, data: { reportingPeriod: '2026-10', currency: 'INR', excludeTax: true,
              rows: [{ txnDate: '2026-10-01', vendorName: 'Tax fixture', accountCode: '2190', rawAmount: 100 }] },
          });
          assert.equal(zero.status(), 201);
          await click('Overview');
          await page.getByText('No eligible spend').waitFor();
          await page.getByText('No calculated transactions in this period.').waitFor();
          await page.getByText('No pending reviews').waitFor();
          const gross = page.getByRole('region', { name: 'Emissions balance' }).locator('strong').first();
          assert.equal(await gross.innerText(), '0');
          await click('View batches →');
          await heading('Batch history');
          assert.equal(await page.getByLabel('Reporting period').inputValue(), '2026-10');
          const comparisonUpload = await page.request.post('/api/v1/ledger/batches/upload', {
            headers: { origin }, data: { reportingPeriod: '2026-Q4', currency: 'INR', excludeTax: true,
              rows: [{ txnDate: '2026-11-01', vendorName: 'North supplier', description: 'Packaging', rawAmount: 100 }] },
          });
          assert.equal(comparisonUpload.status(), 201);
        }
        await fits();
      }
      await signOut();
      t.diagnostic(role + ' mobile permissions passed');
    }
    if (manualAdmin) return;
    await signIn('auditor_viewer@example.org', password);
    await click('Compare periods');
    await heading('Contributors');
    assert.equal(await page.getByLabel('Baseline period').inputValue(), '2026-Q3');
    assert.equal(await page.getByLabel('Comparison period').inputValue(), '2026-Q4');
    await page.getByText('Compare with caution').waitFor();
    await fits();
    await click('Packaging 2026-Q4 invoices');
    await breakdown.locator('.ledgerRow').first().click();
    await heading('Transaction details');
    assert.equal(await page.getByText('Review actions', { exact: true }).count(), 0);
    await click('Close');
    await click('Close breakdown');
    await page.setViewportSize({ width: 1280, height: 800 });
    await click('⇄ Swap');
    await heading('Contributors');
    assert.equal(await page.getByLabel('Baseline period').inputValue(), '2026-Q4');
    await click('Vendors');
    await page.getByRole('button', { name: /Bharat Steel.*2026-Q3 invoices/ }).press('Enter');
    await breakdown.getByText(/INV-1002/).waitFor();
    await click('Close breakdown');
    await fits();
    await page.getByLabel('Comparison period').selectOption('2026-10');
    await page.getByText(/Only like periods/).waitFor();
    t.diagnostic('AC-11 mobile auditor, desktop swap, both invoice scopes and month isolation passed');
    await click('Overview');
    await heading('Spend coverage');
    await select('Reporting period', '2026-Q3');
    await click('Export reports →');
    await heading('Report preview · 2026-Q3');
    await fits();
    const reportEvents = () => models.AuditLog.countDocuments({ targetCollection: 'reports' });
    const prior = await reportEvents();
    const standard = page.locator('section').filter({ hasText: 'Standard emissions report' });
    const auditReport = page.locator('section').filter({ hasText: 'Audit evidence report' });
    await auditReport.getByText('JSON', { exact: true }).click();
    await page.getByRole('dialog').getByText(/reviewer identities/).waitFor();
    await click('Cancel');
    assert.equal(await reportEvents(), prior);
    const saveReport = async (section, format, filename) => {
      await section.getByText(format, { exact: true }).click();
      const file = page.waitForEvent('download');
      await click('Confirm download');
      const saved = await file;
      assert.equal(saved.suggestedFilename(), filename);
      assert.equal(await saved.failure(), null);
      await saved.delete();
    };
    await saveReport(auditReport, 'JSON', 'carbon-audit-2026-Q3.json');
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByLabel('Category', { exact: true }).selectOption('RAW_MATERIALS_METALS');
    await page.getByText(/Offsets are not allocated/).waitFor();
    assert.equal(await page.getByText(/Simulated offset coverage/).count(), 0);
    await fits();
    await saveReport(standard, 'CSV package (.zip)', 'carbon-standard-2026-Q3.zip');
    await saveReport(standard, 'Single CSV', 'carbon-standard-2026-Q3.csv');
    assert.equal(await reportEvents(), prior + 3);
    await click('Administration');
    await page.getByText('AUDIT REPORT GENERATED', { exact: true }).waitFor();
    await page.getByText(/2026-Q3 · RAW_MATERIALS_METALS · ZIP/).waitFor();
    await fits();
    t.diagnostic('Reports desktop and mobile downloads, scoped preview, confirmation, cancel and audit passed');
    await accessibility(page, t);

    // Leave the auditor's latest dashboard open while another session adds a quarter.
    await click('Overview');
    await select('Reporting period', 'latest');
    await heading('Spend coverage');
    const analyst = await browser.newPage({ baseURL: origin });
    await analyst.goto('/dashboard');
    await analyst.locator('input[name=email]').fill('sustainability_analyst@example.org');
    await analyst.locator('input[name=password]').fill(password);
    await analyst.getByRole('button', { name: 'Sign in' }).click();
    await analyst.locator('nav button').filter({ hasText: /^Review/ }).click();
    await analyst.getByRole('button', { name: 'Review History' }).click();
    await analyst.getByText(/Reviewer restricted/).first().waitFor();
    const added = await analyst.request.post('/api/v1/ledger/batches/upload', {
      headers: { origin }, data: { reportingPeriod: '2027-Q1', currency: 'INR', excludeTax: true, rows: [
        { txnDate: '2027-01-02', vendorName: 'Tiny Co', description: 'Packaging', rawAmount: 0.1 },
        { txnDate: '2027-01-03', vendorName: 'North supplier', description: 'Unmapped', rawAmount: 100 },
      ] },
    });
    assert.equal(added.status(), 201);
    await click('Export reports →');
    await heading('Report preview · 2026-Q4');
    assert.equal(await page.getByLabel('Reporting period').inputValue(), '2026-Q4');
    await click('Overview');
    await page.getByText('0.000025', { exact: true }).first().waitFor();
    await click('Reports');
    await heading('Report preview · 2027-Q1');
    assert.equal(await page.getByLabel('Reporting period').inputValue(), 'latest');
    await click('Hotspots');
    await select('Reporting period', '');
    await click('Export reports →');
    await heading('Report preview · All time');
    await click('Compare periods');
    await heading('Contributors');
    await click('Vendors');
    await page.getByText(/Incomplete · unresolved invoices/).first().waitFor();
    await fits();
    t.diagnostic('D38–D41 · restricted history, tiny emissions, unresolved supplier, pinned latest and all time passed');
    assert.deepEqual(errors, []);

    if (!process.argv.some(arg => arg.startsWith('--preview-'))) {
      await exercise(origin, password, passwordHash, false);
    }

    // Reuse disposable sessions only. Exercise the two-window walkthrough headlessly in CI.
    {
      const reports = process.argv.includes('--preview-reports');
      const corrections = process.argv.includes('--preview-corrections');
      const interactive = corrections || reports || process.argv.includes('--preview-comparison');
      const preview = await chromium.launch({ channel: 'msedge', headless: !interactive });
      try {
        const view = await preview.newPage({ baseURL: origin, viewport: null,
          storageState: await page.context().storageState() });
        await view.goto('/dashboard');
        await view.getByRole('button', { name: reports ? 'Reports' : 'Compare periods', exact: true }).click();
        await view.getByRole('heading', { name: reports ? 'Standard emissions report' : 'Contributors', exact: true }).waitFor();
        if (process.argv.includes('--preview-comparison')) {
          await view.getByLabel('Comparison period').selectOption('2026-Q4');
        }
        if (corrections || !interactive) {
          await view.getByRole('button', { name: 'Vendors', exact: true }).click();
          const operational = await preview.newPage({ baseURL: origin, viewport: null,
            storageState: await analyst.context().storageState() });
          await operational.goto('/dashboard');
          await operational.locator('nav button').filter({ hasText: /^Review/ }).click();
          await operational.getByRole('button', { name: 'Review History' }).click();
          await operational.getByText(/Reviewer restricted/).first().waitFor();
          await view.getByText(/Incomplete · unresolved invoices/).first().waitFor();
        }
        if (interactive) await view.waitForEvent('close', { timeout: 0 });
      } finally {
        await preview.close();
      }
    }
    // Exercise execution only after the fixed Phase 1C and preview fixtures have been verified.
    await signOut();
    await signIn('treasury_manager@example.org', password);
    await heading('Overview');
    await page.setViewportSize({ width: 375, height: 812 });
    await click('Treasury');
    await quoteButton.click();
    await quotePeriod.selectOption('2026-Q3');
    await calculate('50');
    await click('Review simulation');
    await modal.getByLabel('Reason (optional)').fill('Mobile simulation');
    // Lose the first successful response. The same request must recover the original receipt.
    await page.route('**/api/v1/treasury/retirements', async route => {
      const actual = await route.fetch();
      assert.equal(actual.status(), 201);
      await route.fulfill({ status: 503, json: { success: false, error: { message: 'Response unavailable' } } });
    }, { times: 1 });
    await click('Confirm simulated retirement');
    await modal.getByText(/result is unknown/).waitFor();
    assert.ok(await modal.getByLabel('Beneficiary').isDisabled());
    await click('Retry same confirmation');
    await heading('Simulated retirement receipt');
    await modal.getByText('Mobile simulation').waitFor();
    await treasuryLayout(page, 'Receipt');
    t.diagnostic('Treasury keyboard entry and five views at 360, 390, 768, 1366 and 1920 px passed');
    const serial = await modal.getByText(/^CERT-VERRA_VCS-/).innerText();
    assert.ok(await modal.evaluate(el => el.scrollWidth <= el.clientWidth));
    await click('Close receipt');
    assert.equal(retirementRequests, 2);
    assert.equal(await models.OffsetRetirement.countDocuments({ organizationId: fixtureOrg.id }), 2);
    await catalog.getByText('3,150 tCO₂e').waitFor();
    await page.getByText('₹11,30,500.00', { exact: true }).waitFor();
    await fits();
    assert.equal(await page.getByRole('button', { name: 'Administration' }).count(), 0);
    await click('Overview');
    // The analyst added 0.75 tCO2e in bulk review after the manual preview fixture.
    const balance = page.getByRole('region', { name: 'Emissions balance' });
    await balance.waitFor();
    assert.match(await balance.innerText(), /686[.]9195/);
    await balance.getByText('836.9195', { exact: true }).waitFor();
    await balance.getByText('150', { exact: true }).waitFor();
    assert.equal(await page.getByLabel('Reporting period').inputValue(), '2026-Q3');
    await click('Export reports →');
    await heading('Report preview · 2026-Q3');
    await page.getByText('686.9195 tCO₂e', { exact: true }).waitFor();
    await page.getByText('17.92% of gross', { exact: true }).waitFor();
    await page.getByText('₹11,30,500.00', { exact: true }).waitFor();
    await fits();
    await page.getByLabel('Category', { exact: true }).selectOption('RAW_MATERIALS_METALS');
    await page.getByText(/Offsets are not allocated/).waitFor();
    assert.equal(await page.getByText(/Simulated offset coverage/).count(), 0);
    assert.equal(await page.getByText(/Current organization budget remaining/).count(), 0);
    await page.reload();
    await click('Treasury');
    const history = page.getByRole('region', { name: 'Retirement history' });
    await history.getByLabel('History period').selectOption('2026-Q3');
    const projectOption = history.locator('option').filter({ hasText: 'PRJ-VCS-2041' });
    await history.getByLabel('History project').selectOption(await projectOption.getAttribute('value'));
    await history.getByRole('button', { name: /View receipt/ }).click();
    await modal.getByText(serial).waitFor();
    await click('Close receipt');
    assert.deepEqual(errors, []);
    await page.setViewportSize({ width: 1280, height: 800 });
    await quoteButton.click();
    await quotePeriod.selectOption('2026-Q3');
    // Mutate only the disposable fixture after review, then exercise the real confirmation endpoint.
    const projectKey = { projectCode: 'PRJ-VCS-2041' };
    const retirementState = async () => ({
      budget: (await models.Organization.findById(fixtureOrg.id).lean()).greenTreasuryBudget,
      inventory: (await models.OffsetProject.findOne(projectKey).lean()).availableTonnes,
      receipts: await models.OffsetRetirement.countDocuments({ organizationId: fixtureOrg.id }),
      audits: await models.AuditLog.countDocuments({ organizationId: fixtureOrg.id, actionType: 'OFFSET_RETIRED' }),
    });
    const reviewQuote = async tonnes => {
      await calculate(tonnes);
      await click('Review simulation');
      await heading('Confirm simulated retirement');
    };
    const rejectChangedTerms = async (status, code, explanation) => {
      const before = await retirementState();
      const response = page.waitForResponse(r => r.request().method() === 'POST' &&
        r.url().endsWith('/treasury/retirements'));
      await click('Confirm simulated retirement');
      const rejected = await response;
      assert.equal(rejected.status(), status);
      assert.equal((await rejected.json()).error.code, code);
      await heading('Preview quote');
      const alert = modal.getByRole('alert');
      await alert.filter({ hasText: /Calculate a fresh quote/ }).waitFor();
      assert.match(await alert.innerText(), explanation);
      assert.equal(await modal.getByRole('button', { name: /Review simulation|Confirm simulated retirement|Retry same confirmation/ }).count(), 0);
      assert.deepEqual(await retirementState(), before);
    };
    const staleTerms = () => rejectChangedTerms(409, 'STALE_QUOTE', /Terms changed/);
    const updateBudget = async allocatedAmount => {
      const response = await page.request.patch('/api/v1/org/treasury-budget', {
        headers: { origin }, data: { allocatedAmount, fiscalYear: 'FY2026-27', currency: 'INR' },
      });
      assert.equal(response.status(), 200);
    };
    await reviewQuote('0.01');
    await models.OffsetProject.updateOne(projectKey, { pricePerTonne: 1200 });
    await staleTerms();
    await reviewQuote('0.01');
    await modal.getByText(/Simulated cost.*12[.]00/).waitFor();
    await models.OffsetProject.updateOne(projectKey, { isActive: false });
    await rejectChangedTerms(422, 'PROJECT_UNAVAILABLE', /no longer eligible/);
    await models.OffsetProject.updateOne(projectKey, { isActive: true, pricePerTonne: 1150 });
    await reviewQuote('0.01');
    await updateBudget(1510000);
    await staleTerms();
    const rejectedState = await retirementState();
    await click('Cancel');
    await modal.waitFor({ state: 'hidden' });
    await page.getByText('₹11,40,500.00', { exact: true }).waitFor();
    assert.deepEqual(await retirementState(), rejectedState);
    await quoteButton.click();
    await quotePeriod.selectOption('2026-Q3');
    await reviewQuote('0.01');
    await updateBudget(369500);
    await rejectChangedTerms(422, 'INSUFFICIENT_BUDGET', /Insufficient treasury budget/);
    await updateBudget(1500000);
    await reviewQuote('0.01');
    await click('Confirm simulated retirement');
    await heading('Simulated retirement receipt');
    await modal.getByText(/INR.*11[.]50/).waitFor();
    await click('Close receipt');
    assert.equal(await models.OffsetRetirement.countDocuments({ organizationId: fixtureOrg.id }), 3);
    assert.deepEqual(errors, []);
    // Both corrections occur between preview and confirmation. The second exhausts the footprint.
    await quoteButton.click();
    await quotePeriod.selectOption('2026-Q3');
    for (const externalTxnId of ['INV-1002', 'INV-1001']) {
      await reviewQuote('1');
      const txn = await models.LedgerTransaction.findOne({ organizationId: fixtureOrg.id, reportingPeriod: '2026-Q3',
        externalTxnId, calculationStatus: 'CALCULATED', isExcluded: false });
      const path = '/api/v1/ledger/transactions/' + txn.id + '/review';
      const decision = { action: 'EXCLUDE', updatedAt: txn.updatedAt.toISOString(), decisionReason: 'ACCOUNTING_CORRECTION' };
      const impact = await page.request.post(path + '/preview', { headers: { origin }, data: decision });
      assert.equal(impact.status(), 200);
      const corrected = await page.request.patch(path, { headers: { origin },
        data: { ...decision, previewId: (await impact.json()).data.previewId } });
      assert.equal(corrected.status(), 200);
      if (externalTxnId === 'INV-1002') await staleTerms();
      else await rejectChangedTerms(422, 'OFFSET_EXCEEDS_FOOTPRINT', /exceeds the remaining footprint/);
    }
    await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'hidden' });
    t.diagnostic('1D-R4 changed price, availability, budget and footprint blocked six confirmations without deductions, receipts or retirement audits');
    const warning = page.getByText(/2026-Q3 · 68.3105 tCO₂e above gross/);
    await warning.waitFor();
    t.diagnostic('Treasury refreshed after Cancel on budget rejection and Escape on footprint rejection');
    await click('Overview');
    await warning.waitFor();
    await balance.getByText('0', { exact: true }).waitFor();
    await click('Export reports →');
    await warning.waitFor();
    await page.getByText('183.61% of gross', { exact: true }).waitFor();
    t.diagnostic('1D-R3 Treasury snapshot and normal, filtered and excess coverage passed');
    await click('Treasury');
    await warning.waitFor();
    await fits();
    assert.deepEqual(errors, []);
    await signOut();
    await signIn('auditor_viewer@example.org', password);
    await heading('Overview');
    await click('Administration');
    const auditEvent = page.locator('details').filter({ hasText: serial });
    await auditEvent.locator('summary').click();
    await auditEvent.getByText(serial, { exact: true }).waitFor();
    await auditEvent.getByText('INR 11,30,500.00', { exact: true }).waitFor();
    await auditEvent.getByText('686.9195 tCO₂e', { exact: true }).waitFor();
    await treasuryLayout(page, 'Simulated retirement audit');
    await fits();
    t.diagnostic('1D-R2 budget and retirement audit disclosure, permissions and historical balances passed');
    t.diagnostic('Step 9 period handoff, preview, filtered budgets and D48 correction warnings passed');
    t.diagnostic('Step 8 mobile confirmation, lost-response retry, refreshed balances and filtered receipt after reload passed');
  } finally {
    await browser?.close();
    web.close();
    web.closeAllConnections();
    api?.close();
    api?.closeAllConnections();
    await app?.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});
