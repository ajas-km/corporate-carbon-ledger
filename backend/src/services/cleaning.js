import { CategoryMappingRule } from '../models/CategoryMappingRule.js';
import { detectDuplicates } from './duplicates.js';
import { exclusionReason, prepareExclusions } from './exclusions.js';

// Only rows without a terminal status continue to classification.
export function cleanRows(rows, excludeTax, rules) {
  const prepared = prepareExclusions(rules);
  return rows.map(row => {
    if (row.exclusionReason === 'DUPLICATE_ROW') return row;
    const reason = exclusionReason(row, prepared);
    if (reason || row.rawAmount <= 0) {
      return {
        ...row, cleanedAmount: 0, estimatedEmissionsKgCo2e: 0, estimatedEmissionsTonnesCo2e: 0,
        isExcluded: !!reason, exclusionReason: reason ?? 'NONE',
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
  const rules = await CategoryMappingRule.find({
    organizationId: { $in: [null, scope.organizationId] }, isActive: true, ruleKind: 'EXCLUSION',
  }).sort({ priority: 1, _id: 1 }).session(session).lean();
  return { ...batch, rows: cleanRows(rows, batch.excludeTax, rules) };
}
