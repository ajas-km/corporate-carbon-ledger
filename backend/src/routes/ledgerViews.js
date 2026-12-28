import { reviewWarning } from '../services/platformSettings.js';
import { reviewView } from '../services/reviewVisibility.js';
import { z } from 'zod';
import { categories, currencies, period } from '../models/fields.js';
import { LedgerBatch, LedgerTransaction, User } from '../models/index.js';
import { validate } from '../validators/auth.js';
import { success } from '../middleware/http.js';
import { objectId } from '../middleware/access.js';
import { scopedRecord } from '../services/access.js';

const page = z.strictObject({
  page: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().max(10000000)).default(1),
  limit: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().max(100)).default(25),
  reportingPeriod: z.string().regex(period.match).optional(),
});
const batches = page.extend({
  status: z.enum(LedgerBatch.schema.path('status').enumValues).optional(),
});
const term = z.string().trim().min(1).max(120).optional();
const transactions = page.extend({
  batchId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  calculationStatus: z.enum(LedgerTransaction.schema.path('calculationStatus').enumValues).optional(),
  mappedCategory: z.enum([...categories, 'UNMAPPED']).optional(),
  currency: z.enum(currencies).optional(),
  vendorKey: z.string().min(1).optional(),
  vendor: term, search: term, batchCode: term,
});

async function sendPage(req, res, Model, filter, sort, page, limit, enrich) {
  const query = { ...filter, ...req.scope };
  const [records, summary] = await Promise.all([
    Model.find(query).select('-__v').sort(sort).skip((page - 1) * limit).limit(limit).lean(),
    query.calculationStatus === 'NEEDS_REVIEW' ? reviewWarning(query) : Model.countDocuments(query),
  ]);
  const warning = typeof summary === 'number' ? undefined : summary;
  const total = warning ? warning.reasons.reduce((sum, group) => sum + group.count, 0) : summary;
  success(req, res, reviewView(req.identity.user, await enrich(records, req.scope)), 200,
    { page, limit, total, totalPages: Math.ceil(total / limit) }, warning);
}

async function withUploader(records, scope) {
  const users = await User.find({ ...scope, _id: { $in: records.map(b => b.uploadedBy) } })
    .select('fullName').lean();
  const names = new Map(users.map(u => [String(u._id), u.fullName]));
  return records.map(b => ({ ...b, uploaderName: names.get(String(b.uploadedBy)) ?? null }));
}

async function withBatch(records, scope) {
  const parents = await LedgerBatch.find({ ...scope, _id: { $in: records.map(r => r.batchId) } })
    .select('batchCode fileName excludeTax').lean();
  const byId = new Map(parents.map(b => [String(b._id), b]));
  return records.map(r => ({ ...r, estimatedEmissionsTonnesCo2e: r.estimatedEmissionsKgCo2e / 1000,
    batch: byId.get(String(r.batchId)) ?? null }));
}

export async function listBatches(req, res) {
  const { page, limit, ...filter } = validate(batches, req.query);
  await sendPage(req, res, LedgerBatch, filter, { createdAt: -1, _id: -1 }, page, limit, withUploader);
}

export async function listTransactions(req, res) {
  const { page, limit, vendor, search, batchCode, ...filter } = validate(transactions, req.query);
  if (batchCode) {
    const batch = await LedgerBatch.findOne({ ...req.scope, batchCode: batchCode.toUpperCase() }).select('_id').lean();
    filter.batchId = batch && (!filter.batchId || filter.batchId.toLowerCase() === String(batch._id))
      ? batch._id : { $in: [] };
  }
  if (vendor) filter.vendorName = new RegExp(RegExp.escape(vendor), 'i');
  if (search) {
    const literal = new RegExp(RegExp.escape(search), 'i');
    filter.$or = ['vendorName', 'externalTxnId', 'description', 'accountCode'].map(key => ({ [key]: literal }));
  }
  const sort = filter.batchId ? { rowNumber: 1, _id: 1 } : { txnDate: -1, _id: -1 };
  await sendPage(req, res, LedgerTransaction, filter, sort, page, limit, withBatch);
}

export async function batchDetail(req, res) {
  const record = await scopedRecord(LedgerBatch, req.scope, objectId(req.params.batchId));
  success(req, res, (await withUploader([record], req.scope))[0]);
}

export async function transactionDetail(req, res) {
  const record = await scopedRecord(LedgerTransaction, req.scope, objectId(req.params.txnId));
  success(req, res, reviewView(req.identity.user, (await withBatch([record], req.scope))[0]));
}
