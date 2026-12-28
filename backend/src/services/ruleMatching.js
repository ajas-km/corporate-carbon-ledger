import RE2 from 're2';
import { CategoryMappingRule } from '../models/CategoryMappingRule.js';
import { ApiError } from '../middleware/http.js';
import { normalizeText } from './duplicates.js';

export function compilePattern(pattern) {
  if (typeof pattern === 'string' && pattern.length > 0 && pattern.length <= 120) {
    try { return new RE2(pattern, 'iu'); }
    catch { /* Never fall back to JavaScript regex for stored patterns. */ }
  }
  throw new ApiError(400, 'UNSAFE_REGEX', 'Stored rule requires a valid RE2 pattern of 1–120 characters.');
}

// Compile only once per batch. Database order breaks ties within the same scope.
export function prepareRules(rules, kind) {
  return rules.filter(rule => rule.ruleKind === kind && rule.isActive)
    .sort((a, b) => a.priority - b.priority || Number(!!b.organizationId) - Number(!!a.organizationId))
    .map(rule => {
      const patterns = rule.keywordsOrPattern;
      let matches;
      switch (rule.patternType) {
        case 'EXACT_CODE': {
          const codes = new Set(patterns.map(code => code.trim().toLowerCase()));
          matches = ctx => !!ctx.code && codes.has(ctx.code);
          break;
        }
        case 'KEYWORD_ANY': {
          const phrases = patterns.map(normalizeText).filter(Boolean)
            .flatMap(p => [' ' + p + ' ', ' ' + p + 's ', ' ' + p + 'es ']);
          matches = ctx => phrases.some(p => ctx.normalized[rule.matchField].includes(p));
          break;
        }
        case 'REGEX': {
          const expressions = patterns.map(compilePattern);
          matches = ctx => expressions.some(re => re.test(ctx.raw[rule.matchField]));
          break;
        }
        default: throw new ApiError(400, 'VALIDATION_ERROR', 'Unsupported rule pattern type.');
      }
      return { rule, matches };
    });
}

// Capture the selected revision at decision time. Legacy rules predate versioning.
export function ruleEvidence(rule, outcome) {
  return {
    outcome, ruleId: String(rule._id), ruleName: rule.ruleName, priority: rule.priority,
    ruleVersion: rule.ruleVersion ?? 0, scope: rule.organizationId ? 'ORGANIZATION' : 'GLOBAL',
    field: rule.matchField, patternType: rule.patternType,
    ...(outcome === 'EXCLUDED' ? {} : { score: rule.confidenceScore, targetCategory: rule.targetCategory }),
  };
}

export function firstMatch(row, prepared) {
  const raw = {
    VENDOR_NAME: row.vendorName, DESCRIPTION: row.description,
    VENDOR_AND_DESC: row.vendorName + ' ' + row.description, ACCOUNT_CODE: row.accountCode,
  };
  const normalized = {};
  for (const [key, value] of Object.entries(raw)) normalized[key] = ' ' + normalizeText(value) + ' ';
  const context = { raw, normalized, code: row.accountCode.trim().toLowerCase() };
  return prepared.find(rule => rule.matches(context))?.rule;
}

export function activeRules(scope, kind, session) {
  return CategoryMappingRule.find({
    organizationId: { $in: [null, scope.organizationId] }, isActive: true, ruleKind: kind,
  }).sort({ priority: 1, _id: 1 }).session(session).lean();
}
