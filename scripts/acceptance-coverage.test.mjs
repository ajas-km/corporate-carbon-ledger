import test from 'node:test';
import assert from 'node:assert/strict';
import { cases, suites, verifySuite, verifyComplete } from './acceptance-coverage.mjs';

function result(passed, args = []) {
  return { passed, args, summary: { success: true, counts: {
    passed: passed.length, failed: 0, skipped: 0, cancelled: 0, todo: 0,
  } } };
}

const database = [...new Set(Object.values(cases).flat())]
  .filter(([suite]) => suite === 'test:db').map(([, file, name]) => [file, name]);

test('each required database scenario must pass even if another title mentions the same case', () => {
  verifySuite('test:db', result(database));
  for (const missing of database) {
    const rest = database.filter(entry => entry !== missing);
    rest.push(['integration/unrelated.js', missing[1]], [missing[0], missing[1] + ' partial']);
    assert.throws(() => verifySuite('test:db', result(rest)), /Missing required scenarios/);
  }
});

test('TC-18 quote denial cannot substitute for export and TC-23 needs both models', () => {
  for (const [exclude, expected] of [[/TC-18 and TC-24/, /TC-18 integration\/ingestion/], [/TC-23 AuditLog/, /TC-23 integration\/models/],
    [/INSUFFICIENT_INVENTORY/, /TC-16 integration\/retirement/], [/Phase 1C individual/, /TC-11 integration\/ingestion/]]) {
    const partial = database.filter(([, name]) => !exclude.test(name));
    assert.throws(() => verifySuite('test:db', result(partial)), expected);
  }
});

test('TC-08 requires the combined audit rehearsal and rejects other modes and incomplete results', () => {
  const audit = result([cases['08'][0].slice(1)], ['--preview-audit', '--rehearse']);
  verifySuite('test:audit', audit);
  assert.throws(() => verifySuite('test:mapping', audit), /wrong browser scenario/);
  assert.throws(() => verifySuite('test:audit', { ...audit, args: [] }), /wrong browser scenario/);
  assert.throws(() => verifySuite('test:audit', { ...audit, passed: [] }), /incomplete pass/);
  for (const key of ['failed', 'cancelled', 'todo', 'skipped']) {
    const incomplete = structuredClone(audit);
    incomplete.summary.counts[key] = 1;
    assert.throws(() => verifySuite('test:audit', incomplete), new RegExp(key));
  }
});

test('no suite may be omitted from acceptance', () => {
  verifyComplete(new Set(suites));
  for (const name of ['test', 'test:db', 'benchmark:1d', 'test:provision', 'test:organizations', 'test:settings',
    'test:registry', 'test:mapping', 'test:catalog', 'test:governance', 'test:audit', 'test:browser', 'test:acceptance']) {
    assert.throws(() => verifyComplete(new Set(suites.filter(s => s !== name))), /Missing suite/);
  }
});
