import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { chromium } from 'playwright-core';

function fixturePassword() {
  let value;
  do {
    value = randomBytes(24).toString('base64url');
  } while (!/[A-Z]/.test(value) || !/\d/.test(value));
  return value;
}

// Separate browser contexts and real first-login sessions in the disposable platform workspace.
async function platformMembers(browser, admin, origin, button) {
  const pages = [];
  for (const role of ['ORG_ADMIN', 'AUDITOR_VIEWER']) {
    const email = role.toLowerCase() + '@example.org';
    const created = await admin.request.post('/api/v1/admin/users', {
      headers: { origin }, data: { fullName: 'Platform ' + role, role, email },
    });
    assert.equal(created.status(), 201);
    const { temporaryPassword } = (await created.json()).data;
    const page = await browser.newPage({ baseURL: origin, viewport: null });
    pages.push(page);
    const login = await page.request.post('/api/v1/auth/login', {
      headers: { origin }, data: { email, password: temporaryPassword },
    });
    assert.equal(login.status(), 200);
    const changed = await page.request.post('/api/v1/auth/change-password', {
      headers: { origin }, data: { currentPassword: temporaryPassword, newPassword: fixturePassword() },
    });
    assert.equal(changed.status(), 200);
    await page.goto('/dashboard');
    await button(page, 'Reports').click();
    await page.getByRole('heading', { name: 'Standard emissions report' }).waitFor();
    assert.equal(await page.getByRole('heading', { name: 'Audit evidence report' }).count(), 0);
    if (role === 'ORG_ADMIN') {
      await button(page, 'Administration').click();
      await button(page, 'Reporting settings').waitFor();
      for (const label of ['Users & access', 'Audit history']) assert.equal(await button(page, label).count(), 0);
    } else {
      assert.equal(await button(page, 'Administration').count(), 0);
    }
    for (const path of ['admin/users', 'admin/audit-logs', 'audit/export?format=json']) {
      assert.equal((await page.request.get('/api/v1/' + path)).status(), 403);
    }
  }
  return pages;
}

export async function auditWalkthrough(origin, storageState, rehearsal) {
  const browser = await chromium.launch({ channel: 'msedge', headless: rehearsal });
  try {
    const admin = await browser.newPage({ baseURL: origin, storageState, viewport: null });
    const tenant = await browser.newPage({ baseURL: origin, viewport: null });
    const button = (page, name) => page.getByRole('button', { name, exact: true });
    const click = name => button(admin, name).click();
    const buy = name => button(tenant, name).click();
    await tenant.goto('/login');
    await tenant.getByText('Create a workspace').click();
    const values = { fullName: 'Fixture Owner', organizationName: 'Fixture Industries',
      email: 'owner@example.org', password: fixturePassword() };
    for (const [key, value] of Object.entries(values)) await tenant.locator('input[name="' + key + '"]').fill(value);
    await buy('Create workspace');
    await buy('Upload file');
    await tenant.getByLabel('Source').selectOption('sample');
    await buy('Upload ledger');
    await tenant.getByText('836.1695 tCO₂e', { exact: true }).waitFor();
    const pending = await tenant.request.get('/api/v1/ledger/transactions?calculationStatus=NEEDS_REVIEW');
    const [invoice] = (await pending.json()).data;
    const review = '/api/v1/ledger/transactions/' + invoice._id + '/review';
    const explanation = 'Awaiting itemized invoice from Apex';
    const decision = { action: 'DEFER', decisionReason: 'OTHER', reviewNote: explanation, updatedAt: invoice.updatedAt };
    const preview = await tenant.request.post(review + '/preview', { headers: { origin }, data: decision });
    assert.equal(preview.status(), 200);
    const deferred = await tenant.request.patch(review, { headers: { origin },
      data: { ...decision, previewId: (await preview.json()).data.previewId } });
    assert.equal(deferred.status(), 200);
    await buy('Treasury');
    await buy('Set budget');
    await tenant.getByLabel('Allocation', { exact: true }).fill('10000');
    await tenant.getByLabel('Fiscal year', { exact: true }).fill('FY2026-27');
    await buy('Save budget');
    await tenant.getByText('Budget saved.').waitFor();

    // TC-08 exercises both real application paths in the same disposable database.
    await admin.goto('/dashboard');
    await click('Administration');
    await click('Emission factors');
    const code = 'EF-IN-FREIGHT-2026-V1';
    const factorRow = admin.getByRole('article', { name: code, exact: true });
    await button(factorRow, 'Edit availability').click();
    await admin.getByRole('combobox', { name: 'Availability', exact: true }).selectOption('disabled');
    await admin.getByLabel('Reason for change').fill('Review freight baseline');
    await click('Review changes');
    await click('Confirm changes');
    await factorRow.getByText(/Disabled/).waitFor();
    await buy('Preview quote for Sundarbans & Coastal Mangrove Restoration');
    const modal = tenant.getByRole('dialog');
    await modal.getByLabel('Reporting period').selectOption('2026-Q3');
    await modal.getByLabel('Quantity (tCO₂e)').fill('2');
    await buy('Calculate quote');
    await buy('Review simulation');
    await buy('Confirm simulated retirement');
    await modal.getByRole('heading', { name: 'Simulated retirement receipt' }).waitFor();
    await buy('Close receipt');
    await buy('Administration');
    await buy('Audit history');
    await tenant.getByText('Simulated retirement', { exact: true }).waitFor();
    await click('Audit history');
    await admin.getByText('Reason · Review freight baseline').waitFor();

    const path = '/api/v1/admin/audit-logs?';
    const get = async (page, query, status = 200) => {
      const response = await page.request.get(path + query);
      assert.equal(response.status(), status);
      return (await response.json()).data;
    };
    const identity = async page => (await (await page.request.get('/api/v1/auth/me')).json()).data;
    const owner = await identity(tenant);
    const system = await identity(admin);
    const scope = 'organizationId=' + owner.organization.id;
    const factorQuery = 'actionType=FACTOR_UPDATED';
    const retirementQuery = 'actionType=OFFSET_RETIRED';
    const [factor] = await get(admin, factorQuery);
    const [retired] = await get(admin, scope + '&' + retirementQuery);
    const [defer] = await get(tenant, 'actionType=TRANSACTION_DEFERRED');
    assert.doesNotMatch(JSON.stringify(defer), /reviewNote|Awaiting itemized/);
    const checkTime = async (page, event) => {
      const stamp = page.locator('time[datetime="' + event.createdAt + '"]').first();
      assert.equal(await stamp.innerText(), event.createdAt.slice(0, 19).replace('T', ' ') + ' UTC');
    };
    await checkTime(tenant, retired);
    await checkTime(tenant, defer);
    await checkTime(admin, factor);
    for (const [event, who, area] of [[factor, system, 'emission_factors'], [retired, owner, 'offset_retirements']]) {
      assert.equal(event.actorId, who.user.id);
      assert.equal(event.actorRole, who.user.role);
      assert.equal(event.organizationId, who.organization.id);
      assert.equal(event.targetCollection, area);
      assert.match(event.targetId, /^[a-f0-9]{24}$/);
      assert.ok(Number.isFinite(Date.parse(event.createdAt)));
      assert.doesNotMatch(JSON.stringify(event), /beforeSnapshot|afterSnapshot|ipAddress|userAgent|passwordHash|beneficiaryName|requestDigest/);
    }
    assert.equal(factor.factor.before.factorCode, code);
    assert.equal(factor.factor.before.isActive, true);
    assert.equal(factor.factor.after.isActive, false);
    assert.equal(retired.treasury.before.remainingAmount, 10000);
    assert.equal(retired.treasury.after.remainingAmount, 7700);
    assert.equal(retired.treasury.before.availableTonnes, 3200);
    assert.equal(retired.treasury.after.availableTonnes, 3198);
    assert.deepEqual(await get(tenant, retirementQuery), [retired]);
    assert.deepEqual(await get(tenant, factorQuery), []);
    assert.deepEqual(await get(admin, retirementQuery), []);
    await get(tenant, 'organizationId=' + system.organization.id, 403);
    await get(admin, 'from=2026-02-30', 400);
    await get(admin, 'from=2026-04-01&to=2026-03-31', 400);
    const date = factor.createdAt.slice(0, 10);
    const query = factorQuery + '&from=' + date + '&to=' + date + '&actorId=' + factor.actorId + '&targetCollection=emission_factors';
    assert.deepEqual(await get(admin, query), [factor]);
    assert.deepEqual(await get(admin, query + '&page=2&limit=1'), []);
    const members = rehearsal || process.argv.includes('--boundary')
      ? await platformMembers(browser, admin, origin, button) : [];
    await (members[0] ?? admin).bringToFront();
    if (!rehearsal) {
      await Promise.all([admin, tenant, ...members].map(page => page.waitForEvent('close', { timeout: 0 })));
      return;
    }
    await admin.setViewportSize({ width: 375, height: 812 });
    async function inspect(page) {
      const summary = page.getByText('Inspect event · 1 affected', { exact: true });
      await summary.click();
      await page.getByText('Decision reason · Other').waitFor();
      assert.equal(await page.getByText(explanation).count(), 0);
      await button(page, 'View private explanation').click();
      await page.getByText(explanation).waitFor();
      await summary.click();
      await page.getByText(explanation).waitFor({ state: 'detached' });
      await summary.click();
      await button(page, 'View private explanation').click();
      await page.getByText(explanation).waitFor();
      await button(page, 'Hide explanation').click();
      await page.getByText(explanation).waitFor({ state: 'detached' });
    }
    await inspect(tenant);
    await admin.getByLabel('From (UTC)').fill(date);
    await admin.getByLabel('Through (UTC)').fill(date);
    await admin.getByLabel('Actor ID').fill(factor.actorId);
    await admin.getByLabel('Action type').selectOption('FACTOR_UPDATED');
    await admin.getByLabel('Affected area').selectOption('emission_factors');
    await click('Apply filters');
    await admin.getByText('1 matching event', { exact: true }).waitFor();
    await admin.getByText('Inspect event', { exact: true }).click();
    await admin.getByText('Target · ' + factor.targetId).waitFor();
    assert.ok(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await admin.getByLabel('Affected area').selectOption('users');
    await click('Apply filters');
    await admin.getByText('No matching events.').waitFor();
    await click('Clear filters');
    await admin.getByText('SEED CREATED', { exact: true }).first().waitFor();
    await admin.getByText(/Organization scope/).click();
    await admin.getByLabel('Organization ID').fill(owner.organization.id);
    await click('Apply scope');
    await admin.getByText('Simulated retirement', { exact: true }).click();
    await admin.getByText(retired.targetId, { exact: true }).waitFor();
    await admin.getByText('INR 7,700.00', { exact: true }).waitFor();
    await inspect(admin);
    assert.ok(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await click('Return to platform');
    await admin.getByText('Reason · Review freight baseline').waitFor();
  } finally {
    await browser.close();
  }
}
