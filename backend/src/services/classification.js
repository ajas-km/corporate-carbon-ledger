import { cleanLedger } from './cleaning.js';
import { activeRules, firstMatch, prepareRules } from './ruleMatching.js';

const minimumConfidence = 0.75;

export function classifyRows(rows, rules) {
  const prepared = prepareRules(rules, 'CATEGORY');
  return rows.map(row => {
    // Cleaning has already decided duplicates, exclusions and nonpositive spend.
    if (row.calculationStatus || row.isExcluded) return row;
    const rule = firstMatch(row, prepared);
    const accepted = rule && rule.confidenceScore >= minimumConfidence;
    const classification = rule ? {
      outcome: accepted ? 'MATCHED' : 'BELOW_THRESHOLD',
      ruleId: String(rule._id), ruleName: rule.ruleName, priority: rule.priority,
      score: rule.confidenceScore, field: rule.matchField, patternType: rule.patternType,
    } : { outcome: 'NO_MATCH' };

    if (!accepted) return {
      ...row, classification, mappedCategory: 'UNMAPPED', mappingConfidence: 0, mappingSource: 'NONE',
      calculationStatus: 'NEEDS_REVIEW', reviewReason: 'LOW_CONFIDENCE',
      estimatedEmissionsKgCo2e: 0, estimatedEmissionsTonnesCo2e: 0,
    };

    // A category alone cannot establish CALCULATED. Factor lookup belongs to Step 6.
    return {
      ...row, classification, mappedCategory: rule.targetCategory, mappingConfidence: rule.confidenceScore,
      mappingSource: 'RULE_ENGINE', reviewReason: 'NONE',
    };
  });
}

export async function classifyLedger(scope, batch, session = null) {
  const cleaned = await cleanLedger(scope, batch, session);
  const rules = await activeRules(scope, 'CATEGORY', session);
  return { ...cleaned, rows: classifyRows(cleaned.rows, rules) };
}
