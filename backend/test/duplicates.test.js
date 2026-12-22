import test from 'node:test';
import assert from 'node:assert/strict';
import { fingerprintRows } from '../src/services/duplicates.js';

const org = '1'.repeat(24);
const row = Object.freeze({
  txnDate: '2026-07-01', vendorName: 'Demo Ltd.', rawAmount: 100, taxAmount: 5,
  currency: 'INR', externalTxnId: 'INV-1', description: 'Office rent', accountCode: 'A-01',
});
const key = changes => fingerprintRows(org, [{ ...row, ...changes }])[0].rowFingerprint;

test('stable SHA-256 key follows the PRD field order with effective currency before occurrence', () => {
  assert.equal(key(), '323cc80d99e0d065c632e97801959514a23a20115f55bdaf3eb692b3e65c9a71');
  assert.equal(key(), key({ vendorName: ' DEMO,  ltd ', externalTxnId: 'inv 1', accountCode: ' a-01 ',
    rawAmount: 100.001, description: 'OFFICE / RENT', taxAmount: 0 }));
  for (const changes of [{ currency: 'USD' }, { txnDate: '2026-07-02' }, { rawAmount: 100.01 },
    { accountCode: 'A-02' }, { externalTxnId: 'INV-2' }, { description: 'Travel' }, { vendorName: 'Demo' }]) {
    assert.notEqual(key(), key(changes));
  }
  assert.notEqual(key(), fingerprintRows('2'.repeat(24), [row])[0].rowFingerprint);
  assert.throws(() => fingerprintRows(undefined, [row]), { code: 'VALIDATION_ERROR' });
});

test('Unicode letters, marks, canonical equivalents and original vendor names survive', () => {
  for (const vendorName of ['കേരള ട്രേഡേഴ്സ്', 'भारत स्टील', 'الشركة', '東京', '★★']) {
    const [result] = fingerprintRows(org, [{ ...row, vendorName }]);
    assert.equal(result.vendorName, vendorName);
    assert.equal(result.vendorKey, vendorName);
  }
  assert.equal(key({ vendorName: 'CAFÉ' }), key({ vendorName: 'cafe\u0301' }));
  assert.notEqual(key({ vendorName: 'भारत' }), key({ vendorName: 'भरत' }));
});

test('occurrences are independent per normalized key and reset for every upload', () => {
  const rows = [row, { ...row, currency: 'USD' }, { ...row, vendorName: 'DEMO LTD' }];
  const first = fingerprintRows(org, rows);
  assert.deepEqual(first, fingerprintRows(org, rows));
  assert.equal(new Set(first.map(r => r.rowFingerprint)).size, 3);
  assert.equal(first[2].rowFingerprint, fingerprintRows(org, [row, row])[1].rowFingerprint);
});
