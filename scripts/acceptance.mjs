// Invoke via npm so the clean copy uses the same npm CLI on Windows and Unix.
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { cases, suites, verifySuite, verifyComplete } from './acceptance-coverage.mjs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const npm = process.env.npm_execpath;
assert.ok(npm, 'Use npm --prefix backend run acceptance');
const scratch = mkdtempSync(join(tmpdir(), 'ledger-acceptance-'));
const completed = new Set();
const reporter = new URL('./acceptance-reporter.mjs', import.meta.url).href;
function run(folder, ...args) {
  console.log('Starting', folder, ...args);
  const suite = folder === 'backend' && (args[0] === 'test' || args[0] === 'run') ? args.at(-1) : undefined;
  const env = { ...process.env, NO_COLOR: '1', NEXT_TELEMETRY_DISABLED: '1' };
  if (suite) {
    env.LEDGER_TEST_RESULT = join(scratch, suite.replace(':', '-') + '.json');
    env.NODE_OPTIONS = ((env.NODE_OPTIONS ?? '') + ' --test-reporter=' + reporter).trim();
  }
  const result = spawnSync(process.execPath, [npm, ...args], {
    cwd: join(scratch, folder), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    env,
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
  } else if (suite) {
    const evidence = JSON.parse(readFileSync(env.LEDGER_TEST_RESULT, 'utf8'));
    verifySuite(suite, evidence);
    completed.add(suite);
    console.log(lines.filter(line => line.startsWith('ℹ ')).join('\n'));
    console.log(suite, evidence.passed.length, 'passed, zero skipped');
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
  for (const suite of suites) run('backend', ...(suite === 'test' ? ['test'] : ['run', suite]));
  verifyComplete(completed);
  for (const id of Object.keys(cases).sort()) console.log('TC-' + id, cases[id].length, 'required scenario(s) passed');
  console.log('All 25 engineering cases passed. Owner walkthrough remains separate.');
} finally {
  rmSync(scratch, { recursive: true, force: true, maxRetries: 4 });
}
