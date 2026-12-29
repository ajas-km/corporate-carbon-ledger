import { dateRange } from './ledger.js';

const round = (value, places) => Number(value.toFixed(places));

export function periodEnd(reportingPeriod) {
  return new Date(dateRange(reportingPeriod)[1]);
}

export function calculateRows(batch, country, factors) {
  const asOf = periodEnd(batch.reportingPeriod);
  const index = new Map();
  const categories = new Set();
  for (const factor of factors) {
    if (!factor.isActive || factor.methodologyType !== 'SPEND_BASED' || factor.region !== country ||
        factor.effectiveFrom > asOf || (factor.effectiveTo && factor.effectiveTo < asOf)) continue;
    categories.add(factor.category);
    const key = factor.category + ':' + factor.currencyOrUnit;
    const current = index.get(key);
    if (!current || factor.effectiveFrom > current.factor.effectiveFrom) {
      index.set(key, { factor, tied: false });
    } else if (+factor.effectiveFrom === +current.factor.effectiveFrom) current.tied = true;
  }

  return batch.rows.map(row => {
    if (row.calculationStatus) return row;
    const match = index.get(row.mappedCategory + ':' + row.currency);
    if (!match || match.tied) return {
      ...row, calculationStatus: 'NEEDS_REVIEW',
      reviewReason: match ? 'AMBIGUOUS_FACTOR' :
        categories.has(row.mappedCategory) ? 'CURRENCY_MISMATCH' : 'NO_MATCHING_FACTOR',
      estimatedEmissionsKgCo2e: 0, estimatedEmissionsTonnesCo2e: 0,
    };
    const f = match.factor;
    const kg = round(row.cleanedAmount * f.factorValueKgCo2e, 6);
    return {
      ...row, calculationStatus: 'CALCULATED', estimatedEmissionsKgCo2e: kg,
      estimatedEmissionsTonnesCo2e: round(kg / 1000, 9),
      emissionFactorSnapshot: {
        effectiveFrom: f.effectiveFrom, effectiveTo: f.effectiveTo ?? null,
        factorId: f._id, factorCode: f.factorCode, version: f.version, sourceName: f.sourceName,
        valueKgCo2ePerUnit: f.factorValueKgCo2e, unit: 'kg_co2e_per_' + row.currency.toLowerCase(),
      },
    };
  });
}

export function summarize(rows) {
  const groups = new Map();
  const totals = { totalRows: rows.length, calculatedRows: 0, needsReviewRows: 0, excludedRows: 0, duplicateRows: 0 };
  let kg = 0;
  for (const row of rows) {
    const { currency } = row;
    if (!groups.has(currency)) groups.set(currency, {
      currency, grossSpendAmount: 0, eligibleSpendAmount: 0, calculatedSpendAmount: 0,
    });
    const spend = groups.get(currency);
    // Raw uploaded spend reconciles the file, including excluded rows (FR-CAL-03).
    spend.grossSpendAmount += row.rawAmount;
    if (row.isExcluded) {
      totals.excludedRows++;
      if (row.exclusionReason === 'DUPLICATE_ROW') totals.duplicateRows++;
      continue;
    }
    spend.eligibleSpendAmount += row.cleanedAmount;
    if (row.calculationStatus === 'CALCULATED') {
      totals.calculatedRows++;
      spend.calculatedSpendAmount += row.cleanedAmount;
      kg += row.estimatedEmissionsKgCo2e;
    } else totals.needsReviewRows++;
  }
  const spendByCurrency = [...groups.values()];
  for (const spend of spendByCurrency) {
    for (const field of ['grossSpendAmount', 'eligibleSpendAmount', 'calculatedSpendAmount']) {
      spend[field] = round(spend[field], 2);
    }
    spend.coveragePercent = spend.eligibleSpendAmount === 0 ? null :
      round(100 * spend.calculatedSpendAmount / spend.eligibleSpendAmount, 2);
  }
  const single = groups.size === 1 ? spendByCurrency[0] : null;
  return {
    ...totals, spendByCurrency, grossSpendAmount: single?.grossSpendAmount ?? null,
    eligibleSpendAmount: single?.eligibleSpendAmount ?? null, calculatedSpendAmount: single?.calculatedSpendAmount ?? null,
    estimatedEmissionsKgCo2e: round(kg, 6), estimatedEmissionsTonnesCo2e: round(kg / 1000, 9),
  };
}
