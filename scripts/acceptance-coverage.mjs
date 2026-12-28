import assert from 'node:assert/strict';

// Engineering PRD pp. 50–51. Pin independent scenario names and their source files.
// A shared test counts only for the cases explicitly assigned to it here.
const db = (name, title) => ['test:db', 'integration/' + name + '.js', title];
const ledger = title => db('ingestion.test', title);
const access = title => db('access.test', title);
const auth = title => db('auth.test', title);
const retirement = title => db('retirement', title);
const immutable = model => db('models.test', 'TC-23 ' + model + ' rejects changes through model and document methods');
const denied = access('TC-02 and quote denial from TC-18: unauthorized actions stop before writes');
const sample = ledger('TC-03 sample, audit, snapshots and tenant boundaries');
const matching = ledger('TC-11 ingestion and TC-13 whole-word category matching');
const individual = ledger('Phase 1C individual review, TC-04, TC-11, rollback and stale decisions');
const exportsTest = ledger('TC-18 and TC-24 · export permissions, snapshot, scoped ZIP, audit and negative credits');
const inventory = retirement('TC-05/16 · concurrent submissions · INSUFFICIENT_INVENTORY');
const browserFile = 'integration/phase1a.browser.js';
const audit = ['test:audit', browserFile, 'TC-08 factor update and simulated retirement audit'];

export const cases = {
  '01': [access('TC-01: anonymous and temporary sessions cannot reach business data')],
  '02': [denied],
  '03': [sample],
  '04': [individual],
  '05': [inventory, retirement('TC-05/16 · concurrent submissions · INSUFFICIENT_BUDGET')],
  '06': [retirement('TC-06 · concurrent identical requests produce one immutable simulated receipt and audit')],
  '07': [ledger('TC-07 and US-401 · overview scope, currency coverage, budget and retirement reconciliation'),
    retirement('TC-07 · execute 100 tonnes, reconcile reports, preserve gross and flag a later correction')],
  '08': [audit],
  '09': [access('TC-09: only the owning tenant sees a batch and transaction by ID')],
  '10': [sample, ledger('TC-10 simultaneous identical uploads count emissions once and preserve in-file repeats')],
  '11': [matching, individual, ledger('US-303 and FR-REV-04 · atomic bulk decisions, tenant isolation and shared history')],
  '12': [ledger('TC-12 mixed spend, ambiguous factors, missing currency and saved historical evidence')],
  '13': [matching],
  '14': [db('phase1e.rules', 'TC-14 API validation, merged PATCH and RE2 evaluation of a persisted rule')],
  '15': [retirement('TC-15 · reject 50 when 20.5 remains and allow the exact remainder'),
    retirement('TC-05/16 · concurrent submissions · OFFSET_EXCEEDS_FOOTPRINT')],
  '16': [inventory],
  '17': [access('TC-17: last org and system admins cannot be suspended or demoted'),
    access('concurrent admin suspensions preserve exactly one active administrator')],
  '18': [denied, exportsTest],
  '19': [auth('login, restore, logout and live account checks (TC-19)')],
  '20': [ledger('TC-20 later factor resolves a tie for new uploads without changing earlier snapshots')],
  '21': [auth('TC-21: a correct login works after the failed-attempt window expires')],
  '22': [ledger('TC-22 exact file boundary and rejection without partial writes'),
    ledger('TC-22 maximum valid row count persists through the last chunk')],
  '23': [immutable('AuditLog'), immutable('OffsetRetirement')],
  '24': [exportsTest],
  '25': [auth('TC-25 invalid login shape is rejected before account lookup'),
    access('scope overrides, role escalation and untrusted filters are rejected'),
    ledger('Step 7 scoped pages, filters, uploader and saved transaction evidence')],
};

export const focused = ['provision', 'organizations', 'settings', 'registry', 'mapping', 'catalog', 'governance', 'audit'];
export const suites = ['test', 'test:db', 'benchmark:1d', ...focused.map(name => 'test:' + name), 'test:browser', 'test:acceptance'];

export function verifySuite(suite, { summary, passed, args }) {
  assert.ok(summary?.success && summary.counts.passed > 0, suite + ' missing successful summary');
  for (const key of ['failed', 'cancelled', 'skipped', 'todo']) {
    assert.equal(summary.counts[key], 0, suite + ' has ' + key + ' tests');
  }
  assert.equal(passed.length, summary.counts.passed, suite + ' incomplete pass evidence');
  if (suite === 'benchmark:1d') assert.deepEqual(args, ['--benchmark-1d']);
  if (suite.startsWith('test:') && suite !== 'test:db') {
    const mode = suite.slice(5);
    const expected = mode === 'browser' ? [] : ['--preview-' + mode, '--rehearse'];
    assert.deepEqual(args, expected, suite + ' ran the wrong browser scenario');
    assert.ok(passed.some(([file]) => file === browserFile), suite + ' missing Edge test');
  }
  const missing = [];
  for (const id of Object.keys(cases).sort()) {
    for (const [source, file, title] of cases[id]) {
      if (suite === source && !passed.some(([path, name]) => path === file && name === title)) {
        missing.push('TC-' + id + ' ' + file + ' · ' + title);
      }
    }
  }
  assert.equal(missing.length, 0, 'Missing required scenarios in ' + suite + '\n' + missing.join('\n'));
}

export function verifyComplete(completed) {
  for (const suite of suites) assert.ok(completed.has(suite), 'Missing suite ' + suite);
  for (let n = 1; n <= 25; n++) {
    const id = String(n).padStart(2, '0');
    assert.ok(cases[id]?.length && cases[id].every(([suite]) => completed.has(suite)), 'Missing TC-' + id);
  }
}
