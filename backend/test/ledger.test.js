import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseLedger, parseSample } from '../src/services/ledger.js';

const settings = { reportingPeriod: '2026-Q3', currency: 'INR', excludeTax: true };
const row = { txnDate: '2026-07-01', vendorName: 'Example', rawAmount: 100 };
const csv = 'txnDate,vendorName,rawAmount';
const run = (text, filename = 'test.json', meta = settings) =>
  parseLedger({ bytes: Buffer.from(text), filename }, meta);
const json = (rows, meta) => run(JSON.stringify(rows), 'test.json', meta);
const invalid = { status: 400, code: 'VALIDATION_ERROR' };
const large = { status: 413, code: 'FILE_TOO_LARGE' };

test('sample uses the same file parser, including period rejection', async () => {
  const bytes = await readFile(new URL('../src/seed/sample_ledger_2026_q3.csv', import.meta.url));
  const sample = await parseSample(settings);
  assert.equal(sample.rows.length, 7);
  assert.deepEqual(sample, parseLedger({ bytes, filename: 'sample.CSV' }, settings));
  await assert.rejects(parseSample({ ...settings, reportingPeriod: '2026-Q4' }), invalid);
});

test('BOM, CRLF, quoted commas, multiline text, escaped quotes and leading zeros', () => {
  const data = run('\uFEFF' + csv + ',accountCode\r\n2026-07-01,"A, ""B""\r\nLtd","2,50,000.50",001\r\n', 'test.csv');
  assert.deepEqual(data.rows[0], { ...row, vendorName: 'A, "B"\r\nLtd', rawAmount: 250000.5,
    accountCode: '001', currency: 'INR', externalTxnId: '', description: '', taxAmount: 0 });
});

test('JSON wrapper cannot override settings, defaults and mixed currencies survive', () => {
  const rows = [row, { ...row, currency: 'EUR' }, { ...row, currency: ' ', taxAmount: '' }];
  const batch = json({ rows, currency: 'USD' });
  assert.deepEqual(batch, json(rows));
  assert.deepEqual(batch.rows.map(r => r.currency), ['INR', 'EUR', 'INR']);
  const result = parseLedger({ directJson: true, bytes: Buffer.from(JSON.stringify(rows)) },
    { reportingPeriod: '2026-Q3', excludeTax: 'false' }, { baseCurrency: 'USD', excludeTaxByDefault: true });
  assert.equal(result.excludeTax, false);
  assert.equal(result.rows[0].currency, 'USD');
});

test('reject malformed input, missing and duplicate headers, unequal columns and invalid encoding', () => {
  for (const value of ['', '[]', '{}', '{"rows":1}', '[null]', '[[]]', '[1]', '{']) {
    assert.throws(() => run(value), invalid);
  }
  for (const text of ['', csv, 'txnDate,rawAmount\n2026-07-01,1', csv + ',rawAmount\n2026-07-01,A,1,2',
    csv + '\n2026-07-01,A', csv + '\n2026-07-01,"A,1', csv + '\n2026-07-01,A,1,000']) {
    assert.throws(() => run(text, 'a.csv'), invalid);
  }
  assert.throws(() => run(Buffer.from([255])), invalid);
  assert.throws(() => run('[]', 'a.xlsx'), invalid);
});

test('collect every bad field and both out-of-period dates without returning partial rows', () => {
  assert.throws(() => json([row, { ...row, txnDate: '2026-06-30', vendorName: ' ' },
    { txnDate: '2026-10-01', vendorName: 'A', taxAmount: -1, currency: 'XYZ' }]), error => {
    assert.deepEqual(error.details.map(d => d.row), [2, 2, 3, 3, 3, 3]);
    assert.match(error.details[0].message, /2026-06-30.*2026-07-01.*2026-09-30/);
    assert.match(error.details[2].message, /2026-10-01/);
    assert.equal(error.details[3].path, 'rows.2.rawAmount');
    assert.equal(error.rows, undefined);
    return true;
  });
});

test('calendar boundaries, leap years, real dates and invalid metadata', () => {
  for (const [reportingPeriod, first, last] of [
    ['2024-02', '2024-02-01', '2024-02-29'], ['2026-Q1', '2026-01-01', '2026-03-31'],
    ['2026-Q2', '2026-04-01', '2026-06-30'], ['2026-Q3', '2026-07-01', '2026-09-30'],
    ['2026-Q4', '2026-10-01', '2026-12-31'],
  ]) assert.equal(json([first, last].map(txnDate => ({ ...row, txnDate })), { ...settings, reportingPeriod }).rows.length, 2);
  for (const txnDate of ['2026-02-29', '2026-02-30', '01/02/2026', null]) {
    assert.throws(() => json([{ ...row, txnDate }], { ...settings, reportingPeriod: '2026-02' }), invalid);
  }
  for (const meta of [{ reportingPeriod: undefined }, { reportingPeriod: '2026-Q5' },
    { currency: 'ABC' }, { excludeTax: 'no' }]) assert.throws(() => json([row], { ...settings, ...meta }), invalid);
});

test('financial grouping, credits, zero and invalid values', () => {
  for (const rawAmount of ['12,345,678.90', '1,23,45,678.90', '12345678.90', 12345678.9]) {
    assert.equal(json([{ ...row, rawAmount }]).rows[0].rawAmount, 12345678.9);
  }
  for (const rawAmount of [-500, 0, '-1,000']) {
    assert.ok(json([{ ...row, rawAmount }]).rows[0].rawAmount <= 0);
  }
  for (const rawAmount of ['1,2,3', '123,45,678', '₹250000', '12abc', '', ' ', '1e3', true, null, [], {}]) {
    assert.throws(() => json([{ ...row, rawAmount }]), invalid);
  }
});

test('exact byte ceilings for JSON files and direct JSON', () => {
  for (const directJson of [false, true]) {
    const limit = (directJson ? 1 : 10) * 1024 * 1024;
    const bytes = Buffer.from(JSON.stringify([row]).padEnd(limit));
    const input = { bytes, filename: 'a.json', directJson };
    assert.equal(parseLedger(input, settings).rows.length, 1);
    assert.throws(() => parseLedger({ ...input, bytes: Buffer.concat([bytes, Buffer.from(' ')]) }, settings), large);
  }
});

test('CSV and JSON row cap includes 25,000 and rejects 25,001', () => {
  const line = '\n2026-07-01,Example,1';
  const text = csv + line.repeat(25000);
  assert.equal(run(text, 'a.csv').rows.length, 25000);
  assert.throws(() => run(text + line, 'a.csv'), large);
  assert.equal(json(Array(25000).fill(row)).rows.length, 25000);
  assert.throws(() => json(Array(25001).fill(row)), large);
});

test('monetary inputs reject overflow, underflow, lost precision and unsafe cent ranges', () => {
  for (const field of ['rawAmount', 'taxAmount']) {
    for (const literal of ['1e400', '1e-400', '9007199254740993', '70368744177664',
      '70368744177663.999', '1.00000000000000001', '"90,07,19,92,54,74,09,993"']) {
      const text = '[{"txnDate":"2026-07-01","vendorName":"Demo","rawAmount":' +
        (field === 'rawAmount' ? literal : '100,"taxAmount":' + literal) + '}]';
      assert.throws(() => run(text), err => err.code === 'VALIDATION_ERROR' &&
        err.details[0].path === 'rows.0.' + field, field + ' ' + literal);
    }
    for (const value of ['9007199254740993', '70368744177664', '1.00000000000000001']) {
      assert.throws(() => json([{ ...row, [field]: value }]), invalid);
    }
  }
  assert.throws(() => json([{ ...row, rawAmount: '-70368744177664' }]), invalid);
  const accepted = run('[{"txnDate":"2026-07-01","vendorName":"Demo","rawAmount":70368744177663.99,"taxAmount":1.2300e1}]');
  assert.equal(accepted.rows[0].rawAmount.toFixed(2), '70368744177663.99');
  assert.equal(accepted.rows[0].taxAmount, 12.3);
  assert.equal(json([{ ...row, rawAmount: '-0001.2500' }]).rows[0].rawAmount, -1.25);
  assert.equal(json([{ ...row, taxAmount: null }]).rows[0].taxAmount, 0);
  assert.equal(json([{ ...row, rawAmount: '0.125' }]).rows[0].rawAmount, 0.125);
});
