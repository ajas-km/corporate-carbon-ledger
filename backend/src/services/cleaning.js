import { detectDuplicates } from './duplicates.js';
import { activeRules, firstMatch, prepareRules, ruleEvidence } from './ruleMatching.js';

// Only rows without a terminal status continue to classification.
export function cleanRows(rows, excludeTax, rules) {
  const prepared = prepareRules(rules, 'EXCLUSION');
  return rows.map(row => {
    if (row.exclusionReason === 'DUPLICATE_ROW') return row;
    const rule = firstMatch(row, prepared);
    const reason = rule?.exclusionReason;
    if (reason || row.rawAmount <= 0) {
      return {
        ...row, cleanedAmount: 0, estimatedEmissionsKgCo2e: 0, estimatedEmissionsTonnesCo2e: 0,
        isExcluded: !!reason, exclusionReason: reason ?? 'NONE',
        ...(rule ? { classification: ruleEvidence(rule, 'EXCLUDED') } : {}),
        calculationStatus: reason ? 'EXCLUDED' : 'NEEDS_REVIEW',
        reviewReason: reason ? 'NONE' : 'ZERO_OR_NEGATIVE_SPEND',
      };
    }
    const amount = Math.max(0, row.rawAmount - (excludeTax ? row.taxAmount : 0));
    return { ...row, cleanedAmount: Number(amount.toFixed(2)), isExcluded: false, exclusionReason: 'NONE' };
  });
}

// Accept only a parsed batch and the authorized organization scope.
export async function cleanLedger(scope, batch, session = null) {
  const rows = await detectDuplicates(scope, batch.rows, session);
  const rules = await activeRules(scope, 'EXCLUSION', session);
  return { ...batch, rows: cleanRows(rows, batch.excludeTax, rules) };
}
