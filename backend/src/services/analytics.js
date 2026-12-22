import mongoose from 'mongoose';
import { LedgerTransaction, OffsetRetirement, Organization } from '../models/index.js';
import { forbidden } from '../middleware/access.js';
import { dateRange } from './ledger.js';

const round = (value, places) => Number(value.toFixed(places));

// Use exact stored period labels. When two periods end together, prefer the
// narrower month for the latest-period shortcut. Neither contains the other.
function latestFirst(a, b) {
  return dateRange(b)[1].localeCompare(dateRange(a)[1]) || a.localeCompare(b);
}

async function ledgerTotals(match, session) {
  const eligible = { $eq: ['$isExcluded', false] };
  const calculated = { $and: [eligible, { $eq: ['$calculationStatus', 'CALCULATED'] }] };
  const count = status => ({ $sum: { $cond: [{ $eq: ['$calculationStatus', status] }, 1, 0] } });
  return LedgerTransaction.aggregate([
    { $match: match },
    { $group: {
      _id: '$currency',
      total: { $sum: 1 },
      calculated: count('CALCULATED'),
      pending: count('NEEDS_REVIEW'),
      excluded: count('EXCLUDED'),
      errors: count('ERROR'),
      grossSpend: { $sum: '$rawAmount' },
      eligibleSpend: { $sum: { $cond: [eligible, '$cleanedAmount', 0] } },
      calculatedSpend: { $sum: { $cond: [calculated, '$cleanedAmount', 0] } },
      // Match the batch rollup. Do not accumulate rounded per-row tonnes.
      kg: { $sum: { $cond: [calculated, '$estimatedEmissionsKgCo2e', 0] } },
    } },
    { $sort: { _id: 1 } },
  ]).session(session);
}

function spend(group) {
  const eligibleSpendAmount = round(group.eligibleSpend, 2);
  const calculatedSpendAmount = round(group.calculatedSpend, 2);
  return {
    currency: group._id, grossSpendAmount: round(group.grossSpend, 2),
    eligibleSpendAmount, calculatedSpendAmount,
    coveragePercent: eligibleSpendAmount === 0 ? null : round(100 * calculatedSpendAmount / eligibleSpendAmount, 2),
  };
}

function treasury(budget) {
  if (!budget || (!budget.fiscalYear && !budget.allocatedAmount && !budget.spentAmount)) return null;
  return {
    fiscalYear: budget.fiscalYear ?? null, currency: budget.currency,
    allocatedBudget: round(budget.allocatedAmount, 2), spentBudget: round(budget.spentAmount, 2),
    remainingBudget: round(Math.max(0, budget.allocatedAmount - budget.spentAmount), 2),
    scope: 'ORGANIZATION_BUDGET',
  };
}

export async function overview(scope, requested) {
  // A review or retirement may commit during the request. Read one coherent snapshot.
  return mongoose.connection.transaction(async session => {
    const organizationId = new mongoose.Types.ObjectId(scope.organizationId);
    const org = await Organization.findOne({ _id: organizationId, status: 'ACTIVE' })
      .select('name baseCurrency greenTreasuryBudget').session(session).lean();
    if (!org) throw forbidden();
    const periods = await LedgerTransaction.distinct('reportingPeriod', { organizationId }).session(session);
    periods.sort(latestFirst);
    const latest = requested === 'latest';
    const reportingPeriod = latest ? periods[0] ?? null : requested ?? null;
    const match = { organizationId, ...(reportingPeriod || latest ? { reportingPeriod } : {}) };
    const groups = await ledgerTotals(match, session);
    const [retirement] = await OffsetRetirement.aggregate([
      { $match: { ...match, status: 'RETIRED' } },
      { $group: { _id: null, tonnes: { $sum: '$tonnesRetired' } } },
    ]).session(session);
    const sum = key => groups.reduce((total, group) => total + group[key], 0);
    const spendByCurrency = groups.map(spend);
    const gross = groups.length ? round(sum('kg') / 1000, 4) : null;
    const retired = round(retirement?.tonnes ?? 0, 4);
    return {
      organization: { id: org._id, name: org.name },
      currency: org.baseCurrency, reportingPeriod, availablePeriods: periods,
      scope: latest && !reportingPeriod ? 'LATEST_UNAVAILABLE' : reportingPeriod ? 'PERIOD' : 'ALL_TIME',
      hasLedgerData: groups.length > 0,
      emissions: {
        grossEstimatedTonnesCo2e: gross, retiredOffsetsTonnesCo2e: retired,
        remainingUnoffsetTonnesCo2e: gross === null ? null : Math.max(0, round(gross - retired, 4)),
        offsetCoveragePercent: gross === null ? null : gross > 0 ? round(100 * retired / gross, 2) : 0,
      },
      ledgerHealth: {
        totalTransactions: sum('total'), calculatedTransactions: sum('calculated'),
        needsReviewTransactions: sum('pending'), excludedTransactions: sum('excluded'),
        errorTransactions: sum('errors'), spendByCurrency,
        spendCoveragePercent: groups.length === 1 ? spendByCurrency[0].coveragePercent : null,
      },
      greenTreasury: treasury(org.greenTreasuryBudget),
      methodology: { type: 'SPEND_BASED', illustrativeFactors: true, simulatedRetirements: true,
        limitation: 'Prices and incomplete coverage can affect estimates. These illustrative figures are for decision support only.' },
    };
  }, { readConcern: { level: 'snapshot' } });
}
