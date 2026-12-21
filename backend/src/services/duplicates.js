import { createHash } from 'node:crypto';
import { objectId } from '../middleware/access.js';
import { LedgerTransaction } from '../models/LedgerTransaction.js';

export function normalizeText(value) {
  return (value ?? '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

// Input is the ordered output of parseLedger. Count occurrences per file, never per query chunk.
export function fingerprintRows(organizationId, rows) {
  const tenant = objectId(String(organizationId));
  const seen = new Map();
  return rows.map(row => {
    // Keep symbol-only names distinct and nonempty for the required vendorKey.
    const vendorKey = normalizeText(row.vendorName) || row.vendorName.trim();
    const base = [
      tenant, row.txnDate, vendorKey, row.rawAmount.toFixed(2),
      normalizeText(row.externalTxnId), normalizeText(row.description),
      row.accountCode.trim().toLowerCase().normalize('NFC'), row.currency,
    ].join('|');
    const occurrence = (seen.get(base) ?? 0) + 1;
    seen.set(base, occurrence);
    const rowFingerprint = createHash('sha256').update(base + '|' + occurrence).digest('hex');
    return { ...row, vendorKey, rowFingerprint };
  });
}

// Use the authorized organization scope, never an organization supplied by the ledger.
export async function detectDuplicates({ organizationId }, rows, session = null) {
  const candidates = fingerprintRows(organizationId, rows);
  const existing = new Set();
  for (let start = 0; start < candidates.length; start += 1000) {
    const keys = candidates.slice(start, start + 1000).map(row => row.rowFingerprint);
    const matches = await LedgerTransaction.distinct('rowFingerprint', {
      organizationId, rowFingerprint: { $in: keys },
    }).session(session);
    for (const match of matches) existing.add(match);
  }
  return candidates.map(row => existing.has(row.rowFingerprint) ? {
    ...row, isExcluded: true, exclusionReason: 'DUPLICATE_ROW', calculationStatus: 'EXCLUDED',
    cleanedAmount: 0, estimatedEmissionsKgCo2e: 0, estimatedEmissionsTonnesCo2e: 0,
  } : row);
}
