import test from 'node:test';
import assert from 'node:assert/strict';
import { offsetCoverage } from '../src/services/analytics.js';

test('Simulated coverage preserves excess and distinguishes zero activity from unavailable coverage', () => {
  assert.equal(offsetCoverage(836.1695, 50), 5.98);
  assert.equal(offsetCoverage(836.1695, 0), 0);
  assert.equal(offsetCoverage(80.9495, 150), 185.3);
  assert.equal(offsetCoverage(0, 100), null);
  assert.equal(offsetCoverage(null, 0), null);
  assert.equal(offsetCoverage(100, null), null);
});
