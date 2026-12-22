import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanRows } from '../src/services/cleaning.js';
import { CategoryMappingRule } from '../src/models/CategoryMappingRule.js';
import { rules } from '../src/seed/rules.js';

const defaults = rules.map(rule => new CategoryMappingRule(rule).toObject());
const row = Object.freeze({ vendorName: 'Test', description: '', accountCode: '', rawAmount: 120,
  currency: 'USD', taxAmount: 20 });
const clean = (fields, excludeTax = true, active = defaults) =>
  cleanRows([{ ...row, ...fields }], excludeTax, active)[0];

test('strip tax only when enabled, round to cents, floor at zero and preserve source values', () => {
  const [result] = cleanRows([row], true, defaults);
  assert.equal(result.cleanedAmount, 100);
  for (const [key, value] of Object.entries(row)) assert.equal(result[key], value);
  assert.equal(clean({}, false).cleanedAmount, 120);
  assert.equal(clean({ rawAmount: 10.129, taxAmount: 1 }).cleanedAmount, 9.13);
  for (const taxAmount of [120, 130]) {
    const invoice = clean({ taxAmount });
    assert.equal(invoice.cleanedAmount, 0);
    assert.equal(invoice.calculationStatus, undefined);
    assert.equal(invoice.isExcluded, false);
  }
});

test('standalone remittances and transfers use whole phrases, exact codes and rule priority', () => {
  for (const description of ['GST-payment', 'VAT remittance', 'tds payment', 'customs duty']) {
    assert.equal(clean({ description }, false).exclusionReason, 'TAX_OR_DUTY');
  }
  for (const description of ['Inter-company', 'loan repayments', 'SECURITY DEPOSITS', 'dividends', 'salaries']) {
    assert.equal(clean({ description }).exclusionReason, 'NON_EMISSION_TRANSFER');
  }
  assert.equal(clean({ accountCode: ' 2190 ', description: 'payroll' }).exclusionReason, 'TAX_OR_DUTY');
  assert.equal(clean({ accountCode: '21901', description: 'payroller GST included' }).cleanedAmount, 100);
});

test('duplicates outrank exclusion rules, which outrank nonpositive spend', () => {
  const duplicate = { ...row, rawAmount: -5000, description: 'salary', exclusionReason: 'DUPLICATE_ROW',
    isExcluded: true, calculationStatus: 'EXCLUDED', cleanedAmount: 0 };
  assert.deepEqual(clean(duplicate), duplicate);
  assert.equal(clean({ rawAmount: -1, description: 'salary' }).calculationStatus, 'EXCLUDED');
  for (const rawAmount of [0, -5000]) {
    const credit = clean({ rawAmount });
    assert.equal(credit.calculationStatus, 'NEEDS_REVIEW');
    assert.equal(credit.reviewReason, 'ZERO_OR_NEGATIVE_SPEND');
    assert.equal(credit.isExcluded, false);
    assert.equal(credit.cleanedAmount, 0);
    assert.equal(credit.estimatedEmissionsKgCo2e, 0);
    assert.equal(credit.estimatedEmissionsTonnesCo2e, 0);
  }
});

test('tenant wins equal priority even at zero confidence, higher priority global still wins', () => {
  const tenant = { ...defaults[3], organizationId: 'tenant', confidenceScore: 0, priority: 1 };
  const fields = { description: 'salary', accountCode: '2190' };
  assert.equal(clean(fields, true, [...defaults, tenant]).exclusionReason, 'NON_EMISSION_TRANSFER');
  assert.equal(clean(fields, true, [{ ...tenant, priority: 2 }, ...defaults]).exclusionReason, 'TAX_OR_DUTY');
  assert.equal(clean({ description: 'salary' }, true, [{ ...tenant, isActive: false }]).isExcluded, false);
});

test('RE2 matches raw target only, invalid stored patterns fail safely', () => {
  const regex = { ...defaults[3], patternType: 'REGEX', matchField: 'DESCRIPTION', keywordsOrPattern: ['^PAY-[0-9]+$'] };
  assert.equal(clean({ description: 'pay-13' }, true, [regex]).isExcluded, true);
  assert.equal(clean({ vendorName: 'pay-13' }, true, [regex]).isExcluded, false);
  for (const pattern of ['(?=salary)', '(', 'a'.repeat(121), '']) {
    assert.throws(() => clean({}, true, [{ ...regex, keywordsOrPattern: [pattern] }]), { code: 'UNSAFE_REGEX' });
  }
});
