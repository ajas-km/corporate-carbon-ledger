// Invoke via npm so the clean copy uses the same npm CLI on Windows and Unix.
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const npm = process.env.npm_execpath;
assert.ok(npm, 'Use npm --prefix backend run acceptance');
const scratch = mkdtempSync(join(tmpdir(), 'ledger-acceptance-'));
const cases = new Set();
function run(folder, ...args) {
  console.log('Starting', folder, ...args);
  const result = spawnSync(process.execPath, [npm, ...args], {
    cwd: join(scratch, folder), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, NO_COLOR: '1', NEXT_TELEMETRY_DISABLED: '1' },
  });
  if (result.error) throw result.error;
  const output = result.stdout + result.stderr;
  const lines = output.split(/\r?\n/).filter(line => !line.startsWith('{'));
  if (result.status !== 0) throw new Error(lines.slice(-40).join('\n'));
  if (args[0] === 'audit') {
    const totals = JSON.parse(result.stdout).metadata.vulnerabilities;
    console.log(folder, totals);
    for (const [name, issue] of Object.entries(JSON.parse(result.stdout).vulnerabilities)) {
      console.log(name, issue.severity, issue.range);
    }
    assert.equal(totals.critical, 0);
  } else if (folder === 'backend' && args[0] !== 'ci') {
    for (const name of ['skipped', 'fail', 'cancelled', 'todo']) {
      assert.match(output, new RegExp('^ℹ ' + name + ' 0\\s*$', 'm'));
    }
    assert.match(output, /^ℹ pass [1-9]/m);
    if (['test:db', 'test:audit'].includes(args[1])) for (const line of lines.filter(line => line.trimStart().startsWith('✔'))) {
      for (const match of line.matchAll(/TC-(\d\d)(?:\/(\d\d))?/g)) {
        cases.add(match[1]);
        if (match[2]) cases.add(match[2]);
      }
    }
    console.log(lines.filter(line => /ℹ (pass |STEP10 |10,000 rows|TC-14 |Overview p95)|✔ .*TC-/.test(line)).join('\n'));
  }
}

try {
  const files = execFileSync('git', ['ls-files', '-z', '--', 'backend', 'frontend'], { cwd: root, encoding: 'utf8' });
  const sources = new Set(files.split('\0').filter(Boolean));
  sources.add('backend/integration/phase1e.acceptance.js');
  for (const file of sources) {
    if (/\/(?:\.env[^/]*|node_modules|\.local)(?:\/|$)/.test(file)) continue;
    const destination = join(scratch, file);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(join(root, file), destination);
  }
  for (const folder of ['backend', 'frontend']) {
    run(folder, 'ci', '--prefer-offline', '--no-audit', '--no-fund');
    run(folder, 'audit', '--audit-level=critical', '--json');
  }
  run('frontend', 'run', 'typecheck');
  run('backend', 'test');
  for (const suite of ['test:db', 'benchmark:1d', 'test:audit', 'test:browser', 'test:acceptance']) run('backend', 'run', suite);
  for (let n = 1; n <= 25; n++) assert.ok(cases.has(String(n).padStart(2, '0')), 'Missing TC-' + n);
  console.log('All 25 engineering cases passed. Owner walkthrough remains separate.');
} finally {
  rmSync(scratch, { recursive: true, force: true, maxRetries: 4 });
}
