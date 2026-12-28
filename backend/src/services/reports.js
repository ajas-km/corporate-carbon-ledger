import { disclosure } from '../config/disclosures.js';
import mongoose from 'mongoose';
import { AuditLog, LedgerBatch, LedgerTransaction, OffsetRetirement, Organization, TransactionHistory } from '../models/index.js';
import { forbidden } from '../middleware/access.js';
import { ledgerPeriods, offsetCoverage, periodTotals, treasury, spend, hotspots } from './analytics.js';
import { evidence } from './evidence.js';

const fields = 'reportingPeriod externalTxnId txnDate vendorName description accountCode rawAmount taxAmount cleanedAmount currency calculationStatus exclusionReason reviewReason mappedCategory mappingSource mappingConfidence estimatedEmissionsKgCo2e estimatedEmissionsTonnesCo2e dataQualityTier';
const certificates = 'reportingPeriod retirementCode certificateSerial tonnesRetired retiredAt pricePerTonneSnapshot totalCost currency beneficiaryName';
const pick = (row, keys) => Object.fromEntries(keys.split(' ').map(key => [key, row[key] ?? null]));

// Keep audit export 1.3.0 stable when internal factor and rule snapshots evolve.
function reportEvidence(row) {
  const result = evidence(row);
  if (result.classification?.outcome === 'EXCLUDED') delete result.classification;
  else if (result.classification) {
    const { ruleVersion, scope, targetCategory, ...original } = result.classification;
    result.classification = original;
  }
  if (result.emissionFactorSnapshot) {
    const { effectiveFrom, effectiveTo, ...basis } = result.emissionFactorSnapshot;
    result.emissionFactorSnapshot = basis;
  }
  return result;
}

async function governance(organizationId, rows, batches, filtered, session) {
  const history = await TransactionHistory.find({ organizationId, transactionId: { $in: rows.map(r => r._id) } })
    .sort({ createdAt: 1, _id: 1 }).session(session).lean();
  const linked = await AuditLog.find({ organizationId, _id: { $in: history.map(h => h.auditId) } })
    .select('actorRole actionType').session(session).lean();
  const events = new Map(linked.map(e => [String(e._id), e]));
  const decisions = history.map(h => {
    const event = events.get(String(h.auditId));
    return { ...pick(h, 'transactionId batchId invoice action actorId actorName createdAt auditId recalculationReason'),
      actorRole: event?.actorRole ?? null, eventType: event?.actionType ?? null,
      before: reportEvidence(h.before), after: reportEvidence(h.after) };
  });
  // Only include batch-wide totals for whole periods. Never disclose other vendors via a filtered report.
  const runs = await AuditLog.find({ organizationId, actionType: 'BATCH_RECALCULATED', targetCollection: 'ledger_batches',
    targetId: { $in: [...batches.keys()] }, ...(filtered && { _id: { $in: history.map(h => h.auditId) } }) })
    .sort({ createdAt: 1, _id: 1 }).session(session).lean();
  const recalculations = runs.map(e => ({
    auditId: e._id, batchId: e.targetId, ...pick(e, 'actorId actorRole createdAt'),
    ...pick(e.afterSnapshot ?? {}, 'actorName batchCode forceReclassify reason'),
    ...(!filtered && pick(e.afterSnapshot ?? {}, 'changedRows previous summary')),
  }));
  return { decisions, recalculations };
}

export async function report(scope, user, query, audit, preview = false) {
  return mongoose.connection.transaction(async session => {
    const organizationId = new mongoose.Types.ObjectId(scope.organizationId);
    const org = await Organization.findOne({ _id: organizationId, status: 'ACTIVE' })
      .select('name baseCurrency country reportingFrameworkHint greenTreasuryBudget').session(session).lean();
    if (!org) throw forbidden();
    const periods = await ledgerPeriods(organizationId, session);
    const latest = query.reportingPeriod === 'latest';
    const period = latest ? periods[0] : query.reportingPeriod;
    const match = { organizationId, ...(period || latest ? { reportingPeriod: period ?? null } : {}) };
    const filters = {};
    if (query.category) filters.mappedCategory = query.category;
    if (query.vendorKey) filters.vendorKey = query.vendorKey;
    const filtered = Object.keys(filters).length > 0;
    const { groups, gross, retired: tonnes, remaining, excessPeriods } =
      await periodTotals({ ...match, ...filters }, session, filtered);
    const sum = key => groups.reduce((n, g) => n + g[key], 0);
    const budget = filtered ? null : treasury(org.greenTreasuryBudget);
    const metrics = {
      grossEstimatedEmissionsTonnesCo2e: gross, retiredOffsetsTonnesCo2e: tonnes,
      remainingUnoffsetFootprintTonnesCo2e: remaining, offsetCoveragePercent: offsetCoverage(gross, tonnes),
      greenTreasuryBudgetAllocated: budget?.allocatedBudget ?? null,
      greenTreasuryBudgetSpent: budget?.spentBudget ?? null,
      greenTreasuryBudgetRemaining: budget?.remainingBudget ?? null,
      budgetCurrency: budget?.currency ?? null, budgetFiscalYear: budget?.fiscalYear ?? null,
      totalTransactions: sum('total'), calculatedTransactions: sum('calculated'), pendingReview: sum('pending'),
      excludedTransactions: sum('excluded'), calculationErrors: sum('errors'),
    };
    const summary = {
      organization: { id: organizationId, ...pick(org, 'name baseCurrency country reportingFrameworkHint') },
      reportingPeriod: period ?? (latest ? 'LATEST_UNAVAILABLE' : 'ALL_TIME'), filters, metrics, excessPeriods,
      spendByCurrency: groups.map(spend),
    };
    if (preview) return { ...summary, periods,
      categories: await LedgerTransaction.distinct('mappedCategory', match).session(session),
      vendors: await LedgerTransaction.distinct('vendorKey', match).session(session) };

    const retired = filtered ? [] : await OffsetRetirement.find({ ...match, status: 'RETIRED' })
      .select(certificates + ' projectId projectSnapshot fiscalYear').sort({ retiredAt: 1, _id: 1 })
      .session(session).lean();
    // Resolve only legacy records from the current catalog. New receipts keep their original terms.
    const legacy = retired.filter(r => !r.projectSnapshot?.projectCode);
    if (legacy.length) await OffsetRetirement.populate(legacy, {
      path: 'projectId', select: 'projectCode registry', options: { session, lean: true },
    });
    const rows = await LedgerTransaction.find({ ...match, ...filters }).select(fields + ' batchId rowNumber emissionFactorSnapshot')
      .sort({ batchId: 1, rowNumber: 1 }).session(session).lean();
    const batchDocs = await LedgerBatch.find({ organizationId, _id: { $in: [...new Set(rows.map(r => String(r.batchId)))] } })
      .select('batchCode excludeTax').session(session).lean();
    const batches = new Map(batchDocs.map(b => [String(b._id), b]));
    const transactions = rows.map(r => {
      const batch = batches.get(String(r.batchId));
      return { transactionId: r._id, batchId: r.batchId, batchCode: batch?.batchCode ?? null, rowNumber: r.rowNumber,
        excludeTax: batch?.excludeTax ?? null, ...pick(r, fields),
        estimatedEmissionsTonnesCo2e: r.estimatedEmissionsKgCo2e / 1000,
        emissionFactor: r.emissionFactorSnapshot ? pick(r.emissionFactorSnapshot,
          'factorCode version valueKgCo2ePerUnit unit sourceName') : null };
    });
    const rank = group => latest && !period ? [] : hotspots(scope, group, { reportingPeriod: period }, session, filters);
    return { exportSchemaVersion: '1.3.0', generatedAt: new Date(), generatedBy: { userId: user.id, role: user.role },
      reportType: audit ? 'AUDIT' : 'STANDARD', ...summary, offsetProviderMode: 'LOCAL_MOCK',
      categoryHotspots: await rank('categories'), vendorHotspots: await rank('vendors'),
      retirements: retired.map(r => ({
        ...pick(r, certificates), projectCode: r.projectSnapshot?.projectCode ?? r.projectId?.projectCode ?? null,
        registry: r.projectSnapshot?.registry ?? r.projectId?.registry ?? null,
        projectName: r.projectSnapshot?.name ?? null, fiscalYear: r.fiscalYear ?? null,
        simulated: true, offsetProviderMode: 'LOCAL_MOCK',
      })),
      transactions, ...(audit && await governance(organizationId, rows, batches, filtered, session)),
      methodology: { basis: 'SPEND_BASED', formula: 'Cleaned spend × historical kg CO2e per currency unit',
        taxTreatment: 'Tax deduction follows each batch setting. Excluded and unresolved rows do not contribute.',
        factorSources: [...new Set(transactions.map(t => t.emissionFactor?.sourceName).filter(Boolean))] },
      disclosures: [...disclosure.text,
        ...excessPeriods.map(p => p.reportingPeriod + ' simulated retirements exceed current gross by ' +
          p.excessTonnes + ' tCO2e. Historical receipts are preserved. No further retirement is available for this period.'),
        ...(budget ? ['Budget is the current organization balance, independent of the ledger period.'] : []),
        ...(filtered ? ['Organization offsets are not allocated to individual contributors.'] : []),
        ...(!rows.length ? ['No transactions in this scope.'] : []),
        ...(metrics.pendingReview || metrics.calculationErrors ? ['Incomplete coverage. Unresolved rows remain.'] : []),
        ...(audit ? ['Confidential reviewer evidence. Missing historical fields are unavailable.'] : [])] };
  }, { readConcern: { level: 'snapshot' } });
}
