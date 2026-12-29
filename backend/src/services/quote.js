import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Organization } from '../models/index.js';
import { period } from '../models/fields.js';
import { forbidden, notFound } from '../middleware/access.js';
import { ApiError } from '../middleware/http.js';
import { periodTotals } from './analytics.js';
import { budgetView, minorUnits } from './budget.js';
import { offsetProvider } from './offsetProvider.js';

export const quoteInput = z.strictObject({
  projectId: z.string().regex(/^[a-f\d]{24}$/i),
  reportingPeriod: z.string().regex(period.match),
  tonnesToRetire: z.number().min(0.01).max(1_000_000),
});

// Integer cents times hundredths of a tonne. Round once, half up, at the final cent.
export function quoteCost(price, tonnes) {
  if (!(price > 0 && price < 2 ** 46) || !/^\d+(\.\d{1,2})?$/.test(String(price))) {
    throw new ApiError(422, 'INVALID_PRICE', 'Project price must be positive with at most two decimals.');
  }
  const cents = (BigInt(minorUnits(price)) * BigInt(minorUnits(tonnes)) + 50n) / 100n;
  if (cents <= 0n || cents >= 100n * (2n ** 46n)) {
    throw new ApiError(422, 'INVALID_QUOTE_COST', 'Choose a quantity with a positive cost within the supported range.');
  }
  return Number(cents) / 100;
}

function remainingStock(available, quantity) {
  // Preserve older fractional balances without rounding them up to a hundredth.
  if (!/^\d+(?:\.\d{1,2})?$/.test(String(available))) return Number((available - quantity).toFixed(9));
  return (minorUnits(available) - minorUnits(quantity)) / 100;
}

export async function previewQuote(scope, input) {
  return mongoose.connection.transaction(async session => {
    const { quote } = await evaluateQuote(scope, input, session);
    return quote;
  }, { readConcern: { level: 'snapshot' } });
}

export async function evaluateQuote(scope, { projectId, reportingPeriod, tonnesToRetire }, session, executing = false) {
  const org = await Organization.findOne({ _id: scope.organizationId, status: 'ACTIVE' })
    .select('greenTreasuryBudget name isPlatformOrg').session(session).lean();
  if (!org) throw forbidden();
  const project = await offsetProvider.getProject(projectId, session, executing);
  if (!project) throw notFound();
  const budget = budgetView(org.greenTreasuryBudget);
  const { currency, projectCode, pricePerTonne, availableTonnes } = project;
  if (currency !== budget.currency) {
    throw new ApiError(422, 'CURRENCY_MISMATCH', 'Project and treasury currencies must match.');
  }
  const { gross, remaining } = await periodTotals({ organizationId: org._id, reportingPeriod }, session);
  if (gross === null) throw new ApiError(422, 'EMPTY_PERIOD', 'Choose a period containing ledger transactions.');
  const totalCost = quoteCost(pricePerTonne, tonnesToRetire);
  const balance = minorUnits(budget.remainingAmount) - minorUnits(totalCost);
  const isAffordable = balance >= 0;
  const hasInventory = availableTonnes >= tonnesToRetire;
  const withinFootprint = tonnesToRetire <= remaining;
  const blockers = [];
  if (!isAffordable) blockers.push('INSUFFICIENT_BUDGET');
  if (!hasInventory) blockers.push('INSUFFICIENT_INVENTORY');
  if (!withinFootprint) blockers.push('OFFSET_EXCEEDS_FOOTPRINT');
  const { name, registry, projectType, country, region, vintageYear } = project;
  const quote = {
    projectSnapshot: { projectCode, name, registry, projectType, country, region, vintageYear },
    offsetProviderMode: 'LOCAL_MOCK', notice: 'Simulation only. No funds or inventory reserved.',
    projectId, projectCode, reportingPeriod, pricePerTonne, currency, tonnesToRetire, totalCost,
    isAffordable, hasInventory, withinFootprint, eligible: !blockers.length, blockers,
    budgetRemaining: budget.remainingAmount, budgetRemainingAfter: isAffordable ? balance / 100 : null,
    availableTonnes, availableTonnesAfter: hasInventory ? remainingStock(availableTonnes, tonnesToRetire) : null,
    remainingUnoffsetTonnes: remaining,
    remainingUnoffsetTonnesAfter: withinFootprint ? Number((remaining - tonnesToRetire).toFixed(9)) : null,
  };
  // Bind the preview to the exact organization, project and balances without storing a reservation.
  quote.previewId = createHash('sha256').update(JSON.stringify([
    org._id, org.name, budget.fiscalYear, quote,
  ])).digest('hex');
  return { quote, org, project };
}
