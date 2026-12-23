import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateRows, periodEnd, summarize } from '../src/services/calculation.js';

const row = { currency: 'INR', rawAmount: 101, cleanedAmount: 100, mappedCategory: 'PACKAGING' };
const factor = {
  category: 'PACKAGING', region: 'IN', currencyOrUnit: 'INR', isActive: true, methodologyType: 'SPEND_BASED',
  effectiveFrom: new Date('2026-01-01'), factorValueKgCo2e: 0.25, version: 'v1', factorCode: 'F01', sourceName: 'Demo',
};
const calc = (factors, rows = [row]) => calculateRows({ reportingPeriod: '2026-Q3', rows }, 'IN', factors);

test('period end is inclusive and a later start supersedes even a tied earlier pair', () => {
  assert.equal(periodEnd('2024-02').toISOString().slice(0, 10), '2024-02-29');
  const end = new Date('2026-09-30');
  const latest = { ...factor, effectiveFrom: end, effectiveTo: end, factorValueKgCo2e: 0.123456789 };
  const [result] = calc([factor, factor, latest, { ...factor, effectiveFrom: new Date('2026-10-01') }]);
  assert.equal(result.estimatedEmissionsKgCo2e, 12.345679);
  assert.equal(result.estimatedEmissionsTonnesCo2e, 0.012345679);
  assert.equal(result.emissionFactorSnapshot.unit, 'kg_co2e_per_inr');
  assert.equal(calc([factor], [{ ...row, cleanedAmount: 0 }])[0].calculationStatus, 'CALCULATED');
});

test('unavailable factors, tied latest dates and currencies preserve cleaned values and classification', () => {
  const invalid = [{ isActive: false }, { region: 'US' }, { effectiveTo: new Date('2026-09-29') },
    { methodologyType: 'ACTIVITY_BASED' }].map(change => ({ ...factor, ...change }));
  assert.equal(calc(invalid)[0].reviewReason, 'NO_MATCHING_FACTOR');
  const [tie, usd] = calc([factor, { ...factor, factorCode: 'F02' }], [row, { ...row, currency: 'USD' }]);
  assert.equal(tie.reviewReason, 'AMBIGUOUS_FACTOR');
  assert.equal(usd.reviewReason, 'CURRENCY_MISMATCH');
  for (const result of [tie, usd]) {
    assert.equal(result.calculationStatus, 'NEEDS_REVIEW');
    assert.equal(result.mappedCategory, row.mappedCategory);
    assert.equal(result.cleanedAmount, 100);
    assert.equal(result.estimatedEmissionsKgCo2e, 0);
  }
});

test('coverage is null only for zero eligible spend and mixed currencies have no combined money totals', () => {
  const rows = calc([factor], [row, { ...row, currency: 'EUR' },
    { ...row, currency: 'USD', isExcluded: true, calculationStatus: 'EXCLUDED' }]);
  const summary = summarize(rows);
  assert.deepEqual(summary.spendByCurrency.map(group => group.coveragePercent), [100, 0, null]);
  assert.equal(summary.grossSpendAmount, null);
  assert.equal(summary.estimatedEmissionsKgCo2e, 25);
});
