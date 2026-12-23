import assert from 'node:assert/strict';

const viewports = [[360, 800], [390, 844], [768, 1024], [1366, 768], [1920, 1080]];

export async function treasuryLayout(page, name) {
  const size = page.viewportSize();
  await layout(page, name);
  await page.setViewportSize(size);
}

async function layout(page, name) {
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const issues = await page.evaluate(() => {
      const errors = [];
      for (const dialog of document.querySelectorAll('dialog[open]')) {
        if (dialog.scrollWidth > dialog.clientWidth) errors.push('dialog overflow');
      }
      if (document.documentElement.scrollWidth > innerWidth) errors.push('page overflow');
      for (const node of document.querySelectorAll('button, select, input, textarea')) {
        if (!node.getClientRects().length) continue;
        if (!node.getAttribute('aria-label') && !node.getAttribute('aria-labelledby') &&
            !node.labels?.length && !node.innerText.trim()) errors.push('unnamed ' + node.outerHTML.slice(0, 60));
      }
      return errors;
    });
    assert.deepEqual(issues, [], name + ' at ' + width + ': ' + issues.join(', '));
  }
}

// Sample rendered ledger status contrast on the white invoice list, independent of hue.
async function checkStatus(page, status, label) {
  const node = page.locator('.ledgerRow .' + status).first();
  assert.equal(await node.innerText(), label);
  const ratio = await node.evaluate(el => {
    const rgb = getComputedStyle(el).color.match(/\d+/g).slice(0, 3).map(Number);
    const [r, g, b] = rgb.map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return 1.05 / (.05 + .2126 * r + .7152 * g + .0722 * b);
  });
  assert.ok(ratio >= 4.5, label + ' contrast ' + ratio);
  return ratio.toFixed(2);
}

export async function accessibility(page, t) {
  const enter = name => page.getByRole('button', { name, exact: true }).press('Enter');
  const heading = name => page.getByRole('heading', { name, exact: true }).waitFor();
  await enter('Overview');
  await heading('Spend coverage');
  await page.getByRole('region', { name: 'Ranked contributors' }).waitFor();
  await page.getByText(/tonnes of carbon dioxide equivalent/).waitFor();
  await layout(page, 'Overview');
  // Exercise enlarged content as a reflow check, independent of Edge's native zoom controls.
  await page.setViewportSize({ width: 1366, height: 768 });
  const zoom = await page.addStyleTag({ content: 'html { zoom: 2; }' });
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overview 200% CSS zoom');
  await zoom.evaluate(el => el.remove());
  await enter('Hotspots');
  await page.getByRole('region', { name: 'Ranked contributors' }).waitFor();
  await layout(page, 'Hotspots');
  await enter('Compare periods');
  await heading('Contributors');
  await layout(page, 'Compare periods');
  await enter('Reports');
  await heading('Standard emissions report');
  await layout(page, 'Reports');
  await page.getByRole('button', { name: 'JSON', exact: true }).first().press('Enter');
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('dialog')) &&
    getComputedStyle(document.activeElement).outlineStyle !== 'none'), true);
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await enter('Ledger');
  await heading('Batch history');
  await page.locator('.batchCard').first().waitFor();
  await layout(page, 'Batch history');
  await enter('Transactions');
  await page.locator('.ledgerRow').first().waitFor();
  await layout(page, 'Transactions');
  const grayscale = await page.addStyleTag({ content: 'html { filter: grayscale(1); }' });
  const calculated = await checkStatus(page, 'CALCULATED', 'Calculated');
  const excluded = await checkStatus(page, 'EXCLUDED', 'Excluded');
  await page.locator('.ledgerRow').first().press('Enter');
  await heading('Transaction details');
  await layout(page, 'Invoice');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.locator('nav button').filter({ hasText: /^Review/ }).press('Enter');
  await heading('Review queue');
  await page.getByRole('button', { name: 'Review History', exact: true }).press('Enter');
  await heading('Review History');
  await page.locator('.batchCard').first().waitFor();
  await layout(page, 'Review history');
  await grayscale.evaluate(el => el.remove());
  t.diagnostic('STEP10 eight views at five widths, grayscale labels, Tab, Escape and Enter. Contrast calculated ' +
    calculated + ', excluded ' + excluded);
}

export async function queueAccessibility(page) {
  const gray = await page.addStyleTag({ content: 'html { filter: grayscale(1); }' });
  await layout(page, 'Review queue');
  const ratio = await checkStatus(page, 'NEEDS_REVIEW', 'Needs review');
  await page.getByRole('checkbox').first().focus();
  await page.keyboard.press('Space');
  await page.getByText('1 of 100 selected').waitFor();
  await page.keyboard.press('Space');
  await page.getByText('0 of 100 selected').waitFor();
  await gray.evaluate(el => el.remove());
  console.log('STEP10 pending status contrast ' + ratio + ', grayscale and keyboard selection passed');
}
