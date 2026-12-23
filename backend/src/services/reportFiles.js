import { zipSync } from 'fflate';

function cell(value) {
  if (value == null) return '';
  if (typeof value === 'number') return String(value);
  let text = value instanceof Date ? value.toISOString() :
    typeof value === 'object' && !value.toHexString ? JSON.stringify(value) : String(value);
  if (/^[=+@\-\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function csv(rows, fallback = []) {
  const keys = rows.length ? [...new Set(rows.flatMap(Object.keys))] : fallback;
  const lines = [keys.join(',')];
  for (const row of rows) lines.push(keys.map(k => cell(row[k])).join(','));
  return Buffer.from('\uFEFF' + lines.join('\r\n') + '\r\n');
}

function tables(r) {
  const summary = { exportSchemaVersion: r.exportSchemaVersion, reportType: r.reportType, generatedAt: r.generatedAt,
    generatedBy: r.generatedBy.userId, role: r.generatedBy.role, organization: r.organization.name,
    organizationId: r.organization.id, scope: r.reportingPeriod, ...r.filters, ...r.metrics,
    offsetProviderMode: r.offsetProviderMode, excessPeriods: r.excessPeriods };
  const transactions = r.transactions.map(({ emissionFactor: f, ...row }) => ({
    ...row, factorCode: f?.factorCode, factorVersion: f?.version, factorValueKgCo2e: f?.valueKgCo2ePerUnit,
    factorUnit: f?.unit, factorSource: f?.sourceName,
  }));
  const files = {
    summary: [[summary], []],
    'spend-coverage': [r.spendByCurrency, ['currency', 'eligibleSpendAmount', 'calculatedSpendAmount', 'coveragePercent']],
    transactions: [transactions, ['transactionId', 'batchCode', 'reportingPeriod', 'externalTxnId', 'calculationStatus']],
    'category-hotspots': [r.categoryHotspots, ['category', 'totalTonnesCo2e', 'shareOfTotalPercent']],
    'vendor-hotspots': [r.vendorHotspots, ['vendorName', 'totalTonnesCo2e', 'shareOfTotalPercent']],
    retirements: [r.retirements, ['retirementCode', 'certificateSerial', 'tonnesRetired']],
    methodology: [[{ ...r.methodology, disclosures: r.disclosures.join(' ') }], []],
  };
  if (r.decisions) {
    files.decisions = [r.decisions.map(d => ({ ...d, decisionReason: d.after.decisionReason,
      reviewNote: d.after.reviewNote, previousCategory: d.before.mappedCategory, currentCategory: d.after.mappedCategory,
      previousKg: d.before.estimatedEmissionsKgCo2e, currentKg: d.after.estimatedEmissionsKgCo2e })),
    ['transactionId', 'auditId', 'action', 'before', 'after']];
    files.recalculations = [r.recalculations, ['batchId', 'auditId', 'forceReclassify', 'reason']];
  }
  return files;
}

export function encodeReport(r, format) {
  if (format === 'json') return Buffer.from(JSON.stringify(r));
  const files = tables(r);
  if (format === 'csv') {
    // One row per invoice. Write report-wide context once so totals are never multiplied.
    const rows = files.transactions[0].map(row => ({ ...row, recordType: 'TRANSACTION' }));
    if (!rows.length) rows.push({ transactionId: null, recordType: 'REPORT_METADATA' });
    if (r.decisions) {
      const history = new Map();
      for (const decision of r.decisions) {
        const id = String(decision.transactionId);
        if (!history.has(id)) history.set(id, []);
        history.get(id).push(decision);
      }
      for (const row of rows) row.decisions = history.get(String(row.transactionId)) ?? [];
    }
    Object.assign(rows[0], files.summary[0][0], files.methodology[0][0], {
      spendByCurrency: r.spendByCurrency, retirementCertificates: r.retirements,
      ...(r.recalculations && { recalculations: r.recalculations }),
    });
    return csv(rows);
  }
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([name, [rows, headers]]) =>
    [name + '.csv', csv(rows, headers)])), { level: 1 }));
}
