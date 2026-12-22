import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyRows } from '../src/services/classification.js';

const row = Object.freeze({ vendorName: 'Demo', description: 'Flight', accountCode: ' A-10 ', cleanedAmount: 100 });
const rule = Object.freeze({
  _id: '1', ruleName: 'Travel', isActive: true, ruleKind: 'CATEGORY', priority: 10, confidenceScore: 0.75,
  matchField: 'DESCRIPTION', patternType: 'KEYWORD_ANY', keywordsOrPattern: ['flight'], targetCategory: 'BUSINESS_TRAVEL',
});
const classify = (fields, rules = [rule]) => classifyRows([{ ...row, ...fields }], rules)[0];

test('threshold is inclusive, first match is final even below threshold', () => {
  const result = classify({});
  assert.equal(result.mappingSource, 'RULE_ENGINE');
  assert.equal(result.mappingConfidence, 0.75);
  assert.equal(result.mappedCategory, 'BUSINESS_TRAVEL');
  assert.equal(result.calculationStatus, undefined);
  assert.equal(result.classification.ruleName, 'Travel');
  const low = classify({}, [rule, { ...rule, priority: 1, confidenceScore: 0.749 }]);
  assert.equal(low.classification.outcome, 'BELOW_THRESHOLD');
  assert.equal(low.classification.score, 0.749);
  const absent = classify({ description: 'unknown' });
  assert.equal(absent.classification.outcome, 'NO_MATCH');
  for (const item of [low, absent]) {
    assert.equal(item.mappedCategory, 'UNMAPPED');
    assert.equal(item.mappingSource, 'NONE');
    assert.equal(item.calculationStatus, 'NEEDS_REVIEW');
    assert.equal(item.reviewReason, 'LOW_CONFIDENCE');
    assert.equal(item.estimatedEmissionsKgCo2e, 0);
    assert.equal(item.estimatedEmissionsTonnesCo2e, 0);
  }
});

test('whole words, Unicode, punctuation, plural forms and field boundaries', () => {
  const match = description => classify({ description }, [{ ...rule,
    keywordsOrPattern: ['iron', 'box', 'office rent', 'यात्रा'] }]).classification.outcome;
  for (const text of ['IRON', 'boxes', 'Office-rents', 'यात्रा']) assert.equal(match(text), 'MATCHED');
  for (const text of ['environment', 'boxcar', 'office rental']) assert.equal(match(text), 'NO_MATCH');
  assert.equal(classify({ vendorName: 'flight', description: '' }).classification.outcome, 'NO_MATCH');
});

test('exact account codes and RE2 respect their target fields', () => {
  const exact = { ...rule, patternType: 'EXACT_CODE', matchField: 'ACCOUNT_CODE', keywordsOrPattern: ['a-10'] };
  assert.equal(classify({}, [exact]).classification.outcome, 'MATCHED');
  assert.equal(classify({ accountCode: 'a-100' }, [exact]).classification.outcome, 'NO_MATCH');
  const regex = { ...rule, patternType: 'REGEX', matchField: 'VENDOR_NAME', keywordsOrPattern: ['^demo$'] };
  assert.equal(classify({}, [regex]).classification.outcome, 'MATCHED');
  assert.throws(() => classify({}, [{ ...regex, keywordsOrPattern: ['(?=demo)'] }]), { code: 'UNSAFE_REGEX' });
});

test('classification preserves exclusions, duplicate flags and credit review', () => {
  const rows = [
    { ...row, calculationStatus: 'NEEDS_REVIEW', reviewReason: 'ZERO_OR_NEGATIVE_SPEND' },
    ...['DUPLICATE_ROW', 'TAX_OR_DUTY', 'NON_EMISSION_TRANSFER'].map(exclusionReason =>
      ({ ...row, calculationStatus: 'EXCLUDED', isExcluded: true, exclusionReason })),
  ];
  assert.deepEqual(classifyRows(rows, [rule]), rows);
});

test('TC-14 runtime: reject backreferences and execute nested repetition on 100 KiB with RE2', t => {
  const pattern = { ...rule, patternType: 'REGEX', keywordsOrPattern: ['(a)\\1'] };
  assert.throws(() => classify({}, [pattern]), { status: 400, code: 'UNSAFE_REGEX' });
  const description = 'a'.repeat(100 * 1024 - 1) + '!';
  const nested = { ...pattern, keywordsOrPattern: ['(a+)+$'] };
  const start = performance.now();
  const result = classify({ description }, [nested]);
  const elapsed = performance.now() - start;
  assert.equal(result.classification.outcome, 'NO_MATCH');
  assert.equal(classify({ description: 'aaa' }, [nested]).classification.outcome, 'MATCHED');
  t.diagnostic('TC-14 runtime including compilation: ' + elapsed.toFixed(2) + ' ms');
  assert.ok(elapsed < 50);
});
