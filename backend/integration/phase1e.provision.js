import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright-core';

export async function provisionWalkthrough(origin, storageState, rehearsal) {
  const browser = await chromium.launch({ channel: 'msedge', headless: rehearsal });
  try {
    // Separate contexts so that the employee never inherits the administrator cookie.
    const admin = await browser.newPage({ baseURL: origin, storageState, viewport: null });
    const employee = await browser.newPage({ baseURL: origin, viewport: null });
    const button = (page, name) => page.getByRole('button', { name, exact: true });
    const click = name => button(admin, name).click();
    const heading = name => employee.getByRole('heading', { name, exact: true }).waitFor();
    await admin.goto('/dashboard');
    await click('Administration');
    await button(admin, 'Create user').waitFor();
    await employee.goto('/login');
    await heading('Welcome back');
    if (!rehearsal) {
      await Promise.all([admin, employee].map(page => page.waitForEvent('close', { timeout: 0 })));
      return;
    }

    const email = 'employee@example.org';
    const dialog = admin.getByRole('dialog');
    const secret = dialog.getByLabel('Temporary password', { exact: true });
    const login = async password => {
      await employee.locator('[name=email]').fill(email);
      await employee.locator('[name=password]').fill(password);
      await button(employee, 'Sign in').click();
    };
    await click('Create user');
    await dialog.getByLabel('Full name').fill('Sam Taylor');
    await dialog.getByLabel('Employee email').fill(email);
    assert.equal(await dialog.locator('option[value="SYSTEM_ADMIN"]').count(), 0);
    await click('Review details');
    await click('Confirm creation');
    const first = await secret.inputValue();
    assert.ok(first.length >= 20);
    await click('Done');
    await dialog.waitFor({ state: 'detached' });
    await admin.getByText('Password change required', { exact: true }).waitFor();
    await login(first);
    await heading('Change your password');
    await employee.goto('/dashboard');
    await heading('Change your password');
    const replacement = 'New9' + randomUUID();
    for (const [name, value] of Object.entries({ currentPassword: first, newPassword: replacement, confirm: replacement })) {
      await employee.locator('[name=' + name + ']').fill(value);
    }
    await button(employee, 'Update password').click();
    await heading('Overview');
    await admin.setViewportSize({ width: 375, height: 812 });
    await click('Refresh users');
    const reissue = 'Reissue password for ' + email;
    await button(admin, reissue).waitFor();
    await click(reissue);
    assert.ok(await button(admin, 'Review details').isDisabled());
    await dialog.getByLabel(/Reason for reissue/).fill('Lost temporary credentials');
    await click('Review details');
    await click('Cancel');
    await dialog.waitFor({ state: 'detached' });
    await employee.reload();
    await heading('Overview');
    await click(reissue);
    await dialog.getByLabel(/Reason for reissue/).fill('Employee requested recovery');
    await click('Review details');
    await click('Confirm reissue');
    const second = await secret.inputValue();
    assert.ok(second && first !== second);
    assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth));
    await admin.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await employee.reload();
    await heading('Welcome back');
    await login(second);
    await heading('Change your password');
    await click('Audit history');
    await admin.getByText('USER PROVISIONED', { exact: true }).waitFor();
    await admin.getByText('TEMPORARY PASSWORD REISSUED', { exact: true }).waitFor();
    const visible = await admin.locator('body').innerText();
    assert.ok(visible.includes('Employee requested recovery') && !visible.includes(first) && !visible.includes(second));
  } finally {
    await browser.close();
  }
}
