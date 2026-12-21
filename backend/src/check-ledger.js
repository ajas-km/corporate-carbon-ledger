import { readFile } from 'node:fs/promises';
import { parseLedger, parseSample } from './services/ledger.js';
import { ApiError } from './middleware/http.js';

const [filename = 'sample', reportingPeriod = '2026-Q3', currency = 'INR'] = process.argv.slice(2);
const settings = { reportingPeriod, currency, excludeTax: true };
try {
  const result = filename === 'sample' ? await parseSample(settings)
    : parseLedger({ bytes: await readFile(filename), filename }, settings);
  console.log('Valid:', result.rows.length, 'transactions for', reportingPeriod,
    '· currencies:', [...new Set(result.rows.map(row => row.currency))].join(', '));
} catch (error) {
  if (error instanceof ApiError) {
    console.error(error.status, error.code, error.message);
    for (const detail of error.details) {
      console.error(detail.row ? 'Row ' + detail.row : 'Settings', detail.path.split('.').at(-1), detail.message);
    }
  } else console.error('Unable to check ledger. Check the file path and read permissions.');
  process.exitCode = 1;
}
