import { disclosure } from '../config/disclosures.js';
import mongoose from 'mongoose';
import { budgetView } from './budget.js';
import { LedgerTransaction, OffsetRetirement, Organization } from '../models/index.js';
import { currencies } from '../models/fields.js';
import { forbidden } from '../middleware/access.js';
import { dateRange } from './ledger.js';

const round = (value, places) => Number(value.toFixed(places));

// Use exact stored period labels. When two periods end together, prefer the
// narrower month for the latest-period shortcut. Neither contains the other.
function latestFirst(a, b) {
  return dateRange(b)[1].localeCompare(dateRange(a)[1]) || a.localeCompare(b);
}

export async function ledgerPeriods(organizationId, session) {
  const periods = await LedgerTransaction.distinct('reportingPeriod', { organizationId }).session(session);
  return periods.sort(latestFirst);
}

export async function ledgerTotals(match, session) {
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

export function spend(group) {
  const eligibleSpendAmount = round(group.eligibleSpend, 2);
  const calculatedSpendAmount = round(group.calculatedSpend, 2);
  return {
    currency: group._id, grossSpendAmount: round(group.grossSpend, 2),
    eligibleSpendAmount, calculatedSpendAmount,
    coveragePercent: eligibleSpendAmount === 0 ? null : round(100 * calculatedSpendAmount / eligibleSpendAmount, 2),
  };
}

export function treasury(budget) {
  if (!budget || (!budget.fiscalYear && !budget.allocatedAmount && !budget.spentAmount)) return null;
  return {
    fiscalYear: budget.fiscalYear ?? null, currency: budget.currency,
    allocatedBudget: round(budget.allocatedAmount, 2), spentBudget: round(budget.spentAmount, 2),
    remainingBudget: budgetView(budget).remainingAmount,
    scope: 'ORGANIZATION_BUDGET',
  };
}

// Coverage is undefined without a positive denominator or an organization-wide scope.
// A correction can push historical simulated retirements above 100% of current gross.
export function offsetCoverage(gross, retired) {
  return gross > 0 && retired != null ? round(100 * retired / gross, 2) : null;
}

export async function periodTotals(match, session, filtered = false) {
  const groups = await ledgerTotals(match, session);
  const gross = groups.length ? groups.reduce((n, group) => n + group.kg, 0) / 1000 : null;
  if (filtered) return { groups, gross, retired: null, remaining: null, excessPeriods: [] };

  const records = await OffsetRetirement.aggregate([
    { $match: { ...match, status: 'RETIRED' } },
    { $group: { _id: '$reportingPeriod', tonnes: { $sum: '$tonnesRetired' } } },
    { $sort: { _id: 1 } },
  ]).session(session);
  const retired = round(records.reduce((n, r) => n + r.tonnes, 0), 9);
  const remaining = gross === null ? null : Math.max(0, round(gross - retired, 9));

  // In All time, a surplus in one period must not hide an over-retirement in another.
  const byPeriod = new Map();
  if (match.reportingPeriod) byPeriod.set(match.reportingPeriod, gross ?? 0);
  else if (records.length) {
    const totals = await LedgerTransaction.aggregate([
      { $match: { organizationId: match.organizationId, reportingPeriod: { $in: records.map(r => r._id) },
        isExcluded: false, calculationStatus: 'CALCULATED' } },
      { $group: { _id: '$reportingPeriod', kg: { $sum: '$estimatedEmissionsKgCo2e' } } },
    ]).session(session);
    for (const row of totals) byPeriod.set(row._id, row.kg / 1000);
  }
  const excessPeriods = records.map(r => ({
    reportingPeriod: r._id, excessTonnes: round(r.tonnes - (byPeriod.get(r._id) ?? 0), 9),
  })).filter(r => r.excessTonnes > 0);
  return { groups, gross, retired, remaining, excessPeriods };
}

export async function overview(scope, requested) {
  // A review or retirement may commit during the request. Read one coherent snapshot.
  return mongoose.connection.transaction(async session => {
    const organizationId = new mongoose.Types.ObjectId(scope.organizationId);
    const org = await Organization.findOne({ _id: organizationId, status: 'ACTIVE' })
      .select('name baseCurrency greenTreasuryBudget').session(session).lean();
    if (!org) throw forbidden();
    const periods = await ledgerPeriods(organizationId, session);
    const latest = requested === 'latest';
    const reportingPeriod = latest ? periods[0] ?? null : requested ?? null;
    const match = { organizationId, ...(reportingPeriod || latest ? { reportingPeriod } : {}) };
    const { groups, gross, retired, remaining, excessPeriods } = await periodTotals(match, session);
    const sum = key => groups.reduce((total, group) => total + group[key], 0);
    const spendByCurrency = groups.map(spend);
    return {
      organization: { id: org._id, name: org.name },
      currency: org.baseCurrency, reportingPeriod, availablePeriods: periods,
      scope: latest && !reportingPeriod ? 'LATEST_UNAVAILABLE' : reportingPeriod ? 'PERIOD' : 'ALL_TIME',
      hasLedgerData: groups.length > 0, excessPeriods,
      emissions: {
        grossEstimatedTonnesCo2e: gross, retiredOffsetsTonnesCo2e: retired,
        remainingUnoffsetTonnesCo2e: remaining,
        offsetCoveragePercent: offsetCoverage(gross, retired),
      },
      ledgerHealth: {
        totalTransactions: sum('total'), calculatedTransactions: sum('calculated'),
        needsReviewTransactions: sum('pending'), excludedTransactions: sum('excluded'),
        errorTransactions: sum('errors'), spendByCurrency,
        spendCoveragePercent: groups.length === 1 ? spendByCurrency[0].coveragePercent : null,
      },
      greenTreasury: treasury(org.greenTreasuryBudget),
      budgetCurrency: org.greenTreasuryBudget?.currency ?? org.baseCurrency,
      methodology: { type: 'SPEND_BASED', illustrativeFactors: true, simulatedRetirements: true,
        disclosureVersion: disclosure.version, approval: disclosure.approval,
        limitation: 'Prices and incomplete coverage can affect estimates. These illustrative figures are for decision support only.' },
    };
  }, { readConcern: { level: 'snapshot' } });
}

export async function hotspots(scope, group, { reportingPeriod, limit }, session = null, filters = {}) {
  const organizationId = new mongoose.Types.ObjectId(scope.organizationId);
  const vendor = group === 'vendors';
  if (reportingPeriod === 'latest') {
    reportingPeriod = (await ledgerPeriods(organizationId, null))[0];
    if (!reportingPeriod) return [];
  }
  const match = { organizationId, ...filters, calculationStatus: 'CALCULATED', isExcluded: false };
  if (reportingPeriod) match.reportingPeriod = reportingPeriod;
  const totals = {
    _id: vendor ? '$vendorKey' : '$mappedCategory',
    transactionCount: { $sum: 1 },
    kg: { $sum: '$estimatedEmissionsKgCo2e' },
    ...(vendor && { vendorName: { $min: '$vendorName' }, categories: { $addToSet: '$mappedCategory' } }),
  };
  // Bounded accumulators avoid collecting every invoice or mixing monetary units.
  for (const currency of currencies) {
    const same = { $eq: ['$currency', currency] };
    totals[currency] = { $sum: { $cond: [same, '$cleanedAmount', 0] } };
    totals[currency + 'Rows'] = { $sum: { $cond: [same, 1, 0] } };
  }
  const [result] = await LedgerTransaction.aggregate([
    { $match: match },
    { $group: totals },
    { $facet: {
      denominator: [{ $group: { _id: null, kg: { $sum: '$kg' } } }],
      ranked: [{ $sort: { kg: -1, _id: 1 } }, ...(vendor && limit ? [{ $limit: limit }] : [])],
    } },
  ]).session(session);
  const gross = result.denominator[0]?.kg ?? 0;
  const percent = kg => gross ? round(100 * kg / gross, 2) : 0;
  let cumulative = 0;
  return result.ranked.map(row => {
    cumulative += row.kg;
    const spendByCurrency = currencies.filter(c => row[c + 'Rows']).map(currency =>
      ({ currency, totalSpendAmount: round(row[currency], 2) }));
    return {
      ...(vendor ? { vendorKey: row._id, vendorName: row.vendorName, categories: row.categories.sort() }
        : { category: row._id }),
      transactionCount: row.transactionCount, spendByCurrency,
      totalSpendAmount: spendByCurrency.length === 1 ? spendByCurrency[0].totalSpendAmount : null,
      totalKgCo2e: row.kg, totalTonnesCo2e: row.kg / 1000,
      shareOfTotalPercent: percent(row.kg), cumulativePercent: percent(cumulative),
    };
  });
}
