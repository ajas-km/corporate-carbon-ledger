import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from 'csv-parse/sync';
import { csv } from '../src/services/reportFiles.js';

test('TC-24 protects spreadsheet text without changing numeric credits, quotes or Unicode', () => {
  const inputs = ['=1', '+1', '-1', '@1', '\t1', '\r1', '\n1', '₹ "a,b"'];
  const rows = parse(csv(inputs.map(text => ({ text, credit: -42.25 }))), { columns: true, bom: true });
  assert.deepEqual(rows.map(r => r.text), inputs.map((s, i) => i === 7 ? s : "'" + s));
  assert.ok(rows.every(r => r.credit === '-42.25'));
});
