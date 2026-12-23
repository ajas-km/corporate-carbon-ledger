import mongoose from 'mongoose';
import { LedgerTransaction, Organization } from '../models/index.js';
import { forbidden } from '../middleware/access.js';
import { ledgerTotals, spend } from './analytics.js';

async function readPeriod(organizationId, period, session) {
  const match = { organizationId, reportingPeriod: period };
  const groups = await ledgerTotals(match, session);
  const sum = key => groups.reduce((total, g) => total + g[key], 0);
  const calculated = sum('calculated');
  const filter = { $match: { ...match, calculationStatus: 'CALCULATED', isExcluded: false } };
  const aggregate = fields => LedgerTransaction.aggregate([
    filter, { $group: { ...fields, kg: { $sum: '$estimatedEmissionsKgCo2e' } } },
  ]).session(session);
  const vendors = await aggregate({ _id: '$vendorKey', name: { $min: '$vendorName' } });
  const byVendor = new Map(vendors.map(v => [v._id, v]));
  const unresolved = await LedgerTransaction.aggregate([
    { $match: { ...match, isExcluded: false, calculationStatus: { $in: ['NEEDS_REVIEW', 'ERROR'] } } },
    { $group: { _id: '$vendorKey', name: { $min: '$vendorName' }, count: { $sum: 1 } } },
  ]).session(session);
  for (const { _id, name, count } of unresolved) {
    byVendor.set(_id, { name, ...byVendor.get(_id), unresolved: count });
  }
  const factors = await aggregate({ _id: {
    category: '$mappedCategory', currency: '$currency', code: '$emissionFactorSnapshot.factorCode',
    version: '$emissionFactorSnapshot.version', rate: '$emissionFactorSnapshot.valueKgCo2ePerUnit',
    unit: '$emissionFactorSnapshot.unit',
  } });
  const categories = new Map();
  for (const { _id: { category }, kg } of factors) {
    categories.set(category, (categories.get(category) ?? 0) + kg);
  }
  return {
    summary: { period, kg: calculated ? sum('kg') : null, calculated, pending: sum('pending'),
      excluded: sum('excluded'), errors: sum('errors'), total: sum('total'), spend: groups.map(spend) },
    vendors: byVendor,
    categories: new Map(Array.from(categories, ([key, kg]) => [key, { kg }])),
    factors: factors.map(f => f._id),
  };
}

export function change(before, after) {
  if (before == null || after == null) return { difference: null, percent: null };
  const difference = after - before;
  return { difference, percent: before === 0 ? null : difference / before * 100 };
}

function contributors(first, second, enabled) {
  return Array.from(new Set([...first.keys(), ...second.keys()]), key => {
    const a = first.get(key), b = second.get(key);
    const unresolvedBefore = a?.unresolved ?? 0, unresolvedAfter = b?.unresolved ?? 0;
    const delta = enabled && !unresolvedBefore && !unresolvedAfter ? change(a?.kg ?? 0, b?.kg ?? 0) : change(null, null);
    return { key, unresolvedBefore, unresolvedAfter, name: b?.name ?? a?.name, before: a?.kg ?? null, after: b?.kg ?? null, ...delta };
  }).sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference) || a.key.localeCompare(b.key));
}

export function assess(a, b) {
  const warnings = [];
  const blockers = [];
  const basis = new Map();
  for (const { summary: s, factors } of [a, b]) {
    if (!s.calculated) blockers.push(s.period + ': no calculated transactions.');
    if (s.pending || s.errors) warnings.push(s.period + ': incomplete calculations or pending review. Category changes use calculated rows only. Unresolved invoices may lack a category.');
    // Historical snapshots predate a method field. Only the known spend units are compatible.
    if (s.calculated && (!factors.length || factors.some(f =>
      !f.version || !f.code || !Number.isFinite(f.rate) || f.unit !== 'kg_co2e_per_' + f.currency.toLowerCase()))) {
      blockers.push(s.period + ': missing factor evidence or incompatible calculation units.');
    }
    for (const f of factors) {
      const key = f.category + ' / ' + f.currency;
      if (!basis.has(key)) basis.set(key, new Set());
      basis.get(key).add(f.code + ' ' + f.version + ' (' + f.rate + ' kg/' + f.currency + ')');
    }
  }
  for (const [key, values] of basis) {
    if (values.size > 1) warnings.push(key + ': differing factors or versions — ' + [...values].sort().join(', '));
  }
  const [left, right] = [a, b].map(p => new Map(p.summary.spend.map(g => [g.currency, g.coveragePercent])));
  if (left.size !== right.size || [...left.keys()].some(c => !right.has(c))) {
    warnings.push('Currency mix differs. Spend is compared only within each currency.');
  }
  for (const [currency, coverage] of left) {
    if (right.has(currency) && coverage !== right.get(currency)) warnings.push(currency + ' spend coverage differs.');
  }
  if (a.summary.excluded !== b.summary.excluded) warnings.push('Excluded transaction counts differ. Check reporting scope.');
  return { status: blockers.length ? 'Comparison unavailable' : warnings.length ? 'Compare with caution' : 'Comparable',
    warnings: [...blockers, ...warnings], enabled: !blockers.length };
}

export async function comparison(scope, pair) {
  return mongoose.connection.transaction(async session => {
    const organizationId = new mongoose.Types.ObjectId(scope.organizationId);
    if (!await Organization.exists({ _id: organizationId, status: 'ACTIVE' }).session(session)) throw forbidden();
    const a = await readPeriod(organizationId, pair.baseline, session);
    const b = await readPeriod(organizationId, pair.comparison, session);
    const assessment = assess(a, b);
    return { ...assessment, baseline: a.summary, comparison: b.summary,
      gross: assessment.enabled ? change(a.summary.kg, b.summary.kg) : change(null, null),
      categories: contributors(a.categories, b.categories, assessment.enabled),
      vendors: contributors(a.vendors, b.vendors, assessment.enabled) };
  }, { readConcern: { level: 'snapshot' } });
}
