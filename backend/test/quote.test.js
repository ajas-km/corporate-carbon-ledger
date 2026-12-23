import test from 'node:test';
import assert from 'node:assert/strict';
import { quoteCost } from '../src/services/quote.js';

test('D43: quote cost rounds once at the final cent', () => {
  assert.equal(quoteCost(1.5, 0.67), 1.01);
  assert.equal(quoteCost(1.49, 0.67), 1);
  assert.equal(quoteCost(0.01, 0.5), 0.01);
  assert.equal(quoteCost(1, 70368744177663.99), 70368744177663.99);
  assert.throws(() => quoteCost(0.01, 0.01), { code: 'INVALID_QUOTE_COST' });
  assert.throws(() => quoteCost(1150, 2 ** 45), { code: 'INVALID_QUOTE_COST' });
  assert.throws(() => quoteCost(1.123, 1), { code: 'INVALID_PRICE' });
});
