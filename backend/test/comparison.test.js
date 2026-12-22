import test from 'node:test';
import assert from 'node:assert/strict';
import { assess, change } from '../src/services/comparison.js';

test('Percentage uses the unrounded baseline and distinguishes zero from missing', () => {
  assert.deepEqual(change(0, 2), { difference: 2, percent: null });
  assert.deepEqual(change(0, 0), { difference: 0, percent: null });
  assert.deepEqual(change(10, 0), { difference: -10, percent: -100 });
  assert.deepEqual(change(null, 2), { difference: null, percent: null });
  assert.equal(change(0.00001, 0.00002).percent, 100);
});

test('Compare historical factor evidence within category and currency', () => {
  const period = (version, unit = 'kg_co2e_per_inr') => ({
    summary: { calculated: 1, spend: [] },
    factors: [{ category: 'PACKAGING', currency: 'INR', code: 'P', version, rate: 1, unit }],
  });
  const before = period('v1');
  assert.equal(assess(before, before).status, 'Comparable');
  assert.match(assess(before, period('v2')).warnings[0], /v1.*v2/);
  assert.equal(assess(before, period('v1', 'kg_per_km')).enabled, false);
  assert.equal(assess(before, period(null)).enabled, false);
});
