import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { currencies, period } from '../models/fields.js';
import { ApiError } from '../middleware/http.js';

const maxRows = 25000;
const required = ['txnDate', 'vendorName', 'rawAmount'];
const calendarDate = z.iso.date();
const metadata = z.strictObject({
  reportingPeriod: z.string().regex(period.match).refine(value => !value.startsWith('0000')),
  currency: z.enum(currencies),
  excludeTax: z.union([z.boolean(), z.enum(['true', 'false'])])
    .transform(value => value === true || value === 'true'),
});

function invalid(message, details) {
  throw new ApiError(400, 'VALIDATION_ERROR', message, details);
}

function checkCount(count) {
  if (count > maxRows) throw new ApiError(413, 'FILE_TOO_LARGE', 'Use at most 25,000 transactions.');
  if (!count) invalid('Provide at least one transaction.');
}

export function dateRange(periodCode) {
  const [year, part] = periodCode.split('-');
  const quarter = part.startsWith('Q');
  const first = quarter ? (Number(part[1]) - 1) * 3 + 1 : Number(part);
  const start = year + '-' + String(first).padStart(2, '0') + '-01';
  const last = new Date(start);
  last.setUTCMonth(first + (quarter ? 2 : 0), 0);
  return [start, last.toISOString().slice(0, 10)];
}

function csvRows(text) {
  let headers;
  let count = 0;
  try {
    const rows = parse(text, {
      skip_empty_lines: true,
      columns(names) {
        headers = names.map(name => name.trim());
        if (headers.includes('') || new Set(headers).size !== headers.length) {
          invalid('Each CSV column needs a unique, nonblank header.');
        }
        const missing = required.filter(key => !headers.includes(key));
        if (missing.length) invalid('Missing CSV columns: ' + missing.join(', '));
        return headers;
      },
      on_record(record) {
        checkCount(++count);
        return record;
      },
    });
    checkCount(rows.length);
    return rows;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const row = count + 1;
    invalid('Malformed CSV. Check quotes and column counts.', [
      { row, path: 'rows.' + count, message: 'Match the header and quote values containing commas.' },
    ]);
  }
}

function jsonRows(text) {
  let data;
  try {
    data = JSON.parse(text, (key, value, context) => {
      if (typeof value !== 'number' || (key !== 'rawAmount' && key !== 'taxAmount')) return value;
      return checkedDecimal(context.source, value);
    });
  }
  catch { invalid('Malformed JSON. Check quotes, brackets and commas.'); }
  const rows = Array.isArray(data) ? data : data?.rows;
  if (!Array.isArray(rows)) invalid('Provide an array of transactions or an object containing a rows array.');
  checkCount(rows.length);
  return rows;
}

const decimal = /^-?(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d+)?$/;
// At 2^46 the spacing of adjacent binary64 numbers exceeds one cent.
// Compare source and round-trip decimal digits without expanding exponents.
const amountLimit = 2 ** 46;
function canonical(source) {
  const [mantissa, exponent = '0'] = source.split(/e/i);
  const [whole, fraction = ''] = mantissa.replace(/^-/, '').split('.');
  const digits = (whole + fraction).replace(/^0+/, '');
  if (!digits) return '0';
  let end = digits.length;
  while (digits[end - 1] === '0') end--;
  return digits.slice(0, end) + 'e' + (Number(exponent) - fraction.length + (digits.length - end));
}

export function checkedDecimal(source, value) {
  if (!Number.isFinite(value) || Math.abs(value) >= amountLimit) return NaN;
  const roundTrip = String(value);
  if (source === roundTrip) return value;
  return canonical(source) === canonical(roundTrip) ? value : NaN;
}

function money(value) {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string' || !decimal.test(value.trim())) return NaN;
  const source = value.trim().replaceAll(',', '');
  return checkedDecimal(source, Number(source));
}

const blank = value => value == null || (typeof value === 'string' && !value.trim());

function validateRows(rows, settings) {
  const [start, end] = dateRange(settings.reportingPeriod);
  const details = [];
  const transactions = rows.map((source, index) => {
    function issue(field, message) {
      details.push({ row: index + 1, path: ['rows', index, field].join('.'), message });
    }
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
      issue('record', 'Provide a transaction object.');
      return;
    }
    const { txnDate, vendorName } = source;
    if (typeof txnDate !== 'string' || !calendarDate.safeParse(txnDate).success || txnDate.startsWith('0000')) {
      issue('txnDate', 'Enter a real calendar date in YYYY-MM-DD format.');
    } else if (txnDate < start || txnDate > end) {
      issue('txnDate', txnDate + ' is outside ' + start + ' through ' + end + '.');
    }
    if (typeof vendorName !== 'string' || !vendorName.trim()) issue('vendorName', 'Enter a vendor name.');
    const rawAmount = money(source.rawAmount);
    const taxAmount = blank(source.taxAmount) ? 0 : money(source.taxAmount);
    if (!Number.isFinite(rawAmount)) issue('rawAmount', 'Use valid digit grouping and an amount below 70,368,744,177,664 in magnitude without precision loss.');
    if (!Number.isFinite(taxAmount) || taxAmount < 0) issue('taxAmount', 'Enter nonnegative tax below 70,368,744,177,664 without precision loss.');
    const currency = blank(source.currency) ? settings.currency : source.currency;
    if (!currencies.includes(currency)) issue('currency', 'Use ' + currencies.join(', ') + ' or leave blank.');
    const result = { txnDate, vendorName, rawAmount, taxAmount, currency };
    for (const key of ['externalTxnId', 'description', 'accountCode']) {
      const value = source[key] ?? '';
      if (typeof value !== 'string') issue(key, 'Enter text.');
      result[key] = value;
    }
    return result;
  });
  if (details.length) invalid('Correct the listed transactions and retry the entire batch.', details);
  return transactions;
}

// Input bytes are checked before decoding. No database access or batch creation.
export function parseLedger({ bytes, filename, directJson = false }, settings, organization) {
  const limit = directJson ? 1 : 10;
  if (bytes.length > limit * 1024 * 1024) {
    throw new ApiError(413, 'FILE_TOO_LARGE', 'Maximum size is ' + limit + ' MB.');
  }
  const meta = metadata.safeParse({
    currency: organization?.baseCurrency, excludeTax: organization?.excludeTaxByDefault, ...settings,
  });
  if (!meta.success) invalid('Check reporting period, currency and tax settings.',
    meta.error.issues.map(issue => ({ path: issue.path.join('.'), message: issue.message })));
  const extension = directJson ? '.json' : extname(filename ?? '').toLowerCase();
  if (!['.csv', '.json'].includes(extension)) invalid('Choose a CSV or JSON file.');
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { invalid('Save the ledger as UTF-8.'); }
  const rows = extension === '.csv' ? csvRows(text) : jsonRows(text);
  return { ...meta.data, rows: validateRows(rows, meta.data) };
}

export async function sampleInput() {
  const filename = 'sample_ledger_2026_q3.csv';
  const bytes = await readFile(new URL('../seed/' + filename, import.meta.url));
  return { bytes, filename };
}

export async function parseSample(settings, organization) {
  return parseLedger(await sampleInput(), settings, organization);
}
