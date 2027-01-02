// Run after the frontend production build with backend dev dependencies installed.
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { createRequire } = require('node:module');
const { chromium } = createRequire(path.resolve(__dirname, '../../backend/package.json'))('playwright-core');

process.env.NEXT_TELEMETRY_DISABLED = '1';
process.env.API_INTERNAL_URL = 'http://127.0.0.1:1';
const next = require('next');
const host = '127.0.0.1';
const app = next({ dev: false, dir: path.resolve(__dirname, '..'), hostname: host });
let session, browser, delay = 0, status = 200;
const violations = [];
const server = http.createServer(async (req, res) => {
  const route = req.url.split('?')[0];
  if (req.method !== 'GET') {
    violations.push(req.method + ' ' + route);
    return res.writeHead(405).end();
  }
  if (!route.startsWith('/api/')) return app.getRequestHandler()(req, res);
  const auth = route === '/api/v1/auth/me';
  const org = route === '/api/v1/org/current';
  const code = auth ? status : org ? 200 : 503;
  if (auth && delay) await new Promise(resolve => setTimeout(resolve, delay));
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ success: code === 200, data: org ? { baseCurrency: 'INR', excludeTaxByDefault: true } : session, meta: {}, error: { message: 'Synthetic response' } }));
});

async function run() {
  await app.prepare();
  await new Promise(resolve => server.listen(0, host, resolve));
  const origin = 'http://' + host + ':' + server.address().port;
  browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage({ serviceWorkers: 'block' });
  page.setDefaultTimeout(10000);
  page.on('pageerror', err => violations.push(err.message));
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    violations.push('External request blocked');
    return route.abort();
  });
  const go = url => page.goto(origin + url);
  const heading = name => page.locator('h1').filter({ hasText: new RegExp('^' + name + '$') }).waitFor();
  const button = name => page.getByRole('button', { name, exact: true });
  // Only navigation-related grants are needed for these synthetic identities.
  const roles = {
    SYSTEM_ADMIN: ['users.manage', 'organizations.manage', 'ledger.upload'],
    ORG_ADMIN: ['users.manage', 'reportingSettings.manage', 'ledger.upload'],
    TREASURY_MANAGER: ['treasury.budget', 'ledger.upload'],
    SUSTAINABILITY_ANALYST: ['ledger.upload', 'ledger.review'],
    AUDITOR_VIEWER: ['audit.read'],
  };
  for (const [role, grants] of Object.entries(roles)) {
    session = {
      user: { id: '1', role, fullName: 'Fixture', email: 'fixture@example.invalid' },
      organization: { name: 'Fixture', country: 'IN', baseCurrency: 'INR' },
      permissions: ['ledger.read', 'analytics.read', 'treasury.read', 'reports.export', ...grants],
    };
    await go('/dashboard?tab=ledger&view=sample');
    await heading('Ledger');
    const upload = grants.includes('ledger.upload');
    assert.equal(await button('Upload').count(), Number(upload));
    if (upload) await button('Clear sample').waitFor();
    else await page.locator('button[aria-pressed=true]').filter({ hasText: 'Batches' }).waitFor();
    await button('My account').press('Enter');
    await heading('My account');
    assert.equal(page.url(), origin + '/dashboard?tab=account');
    await page.goBack();
    await heading('Ledger');
    await page.goForward();
    await heading('My account');
    await go('/dashboard?tab=administration&view=organizations');
    const admin = grants.includes('users.manage') || grants.includes('audit.read');
    await heading(admin ? 'Administration' : 'Overview');
    assert.equal(await button('Organizations').count(), Number(role === 'SYSTEM_ADMIN'));
    await go('/dashboard?tab=ledger&tab=account');
    await heading('Overview');
    console.log('PASS', role);
  }
  session.user.mustChangePassword = true;
  await go('/dashboard');
  await page.waitForURL(origin + '/change-password');
  await page.getByText('Replace your temporary password to continue.').waitFor();
  status = 503;
  await go('/login');
  await button('Retry').waitFor();
  assert(await button('Sign in').isDisabled());
  delay = 3500;
  status = 401;
  await button('Retry').click();
  await page.getByText(/Connecting to your workspace/).waitFor();
  await page.locator('button.primary:enabled').waitFor();
  delay = 0;
  await page.locator('a[href="/register"]').click();
  await button('Create workspace').waitFor();
  assert.deepEqual(violations, []);
  console.log('PASS password change, retry, delay, local registration, no writes or external requests');
}
run().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  await browser?.close();
  server.close();
  await app.close();
});
