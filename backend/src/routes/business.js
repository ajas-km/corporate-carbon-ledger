import { platformView, policyChange, savePolicy } from '../services/platformSettings.js';
import { adminProjectFilters, createProject, editProject } from '../services/projectAdmin.js';
import { createRule, listRules, patchRule, ruleFilters, saveRule } from '../services/mappingRules.js';
import { editFactor, listFactors, publishFactor, saveFactor } from '../services/factors.js';
import { auditFields, auditView, decisionNote } from '../services/auditView.js';
import { reportingInput, reportingSettings } from '../services/reportingSettings.js';
import { organizations, organizationDetail, setOrganizationStatus } from '../services/organizations.js';
import { executeRetirement, retirementInput, retirementHistory } from '../services/retirement.js';
import { previewQuote, quoteInput } from '../services/quote.js';
import { offsetProvider, projectFilters } from '../services/offsetProvider.js';
import { budgetInput, budgetView, updateBudget } from '../services/budget.js';
import { recalculate, recalculations } from './recalculate.js';
import { review, bulkReview, history } from './review.js';
import { batchDetail, listBatches, listTransactions, transactionDetail } from './ledgerViews.js';
import { receiveLedger, sample, upload } from './uploads.js';
import { Router } from 'express';
import { z } from 'zod';
import { exportReport, previewReport } from './reports.js';
import { comparison } from '../services/comparison.js';
import { hotspots, overview } from '../services/analytics.js';
import { roles, period, categories } from '../models/fields.js';
import { AuditLog, Organization, User } from '../models/index.js';
import { authorize, notFound, objectId } from '../middleware/access.js';
import { success } from '../middleware/http.js';
import { issueTemporaryPassword, updateAccess, userView } from '../services/access.js';
import { registerSchema, validate } from '../validators/auth.js';

const id = z.string().regex(/^[a-f0-9]{24}$/i);
const pagination = z.strictObject({
  page: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int()).default(1),
  limit: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().max(100)).default(25),
  organizationId: id.optional(),
});
// Date-only filters include the entire UTC day. Timestamps retain their exact instant.
const auditDate = (end = false) => z.union([z.iso.date(), z.iso.datetime({ offset: true })])
  .transform(value => new Date(end && value.length === 10 ? value + 'T23:59:59.999Z' : value));
const auditQuery = pagination.extend({
  actorId: id.optional(), actionType: z.string().trim().max(60).optional(),
  targetCollection: z.string().trim().max(60).optional(),
  from: auditDate().optional(), to: auditDate(true).optional(),
}).refine(q => !q.from || !q.to || q.from <= q.to, 'Start date must not follow end date.');
const reissue = z.strictObject({
  confirmed: z.literal(true),
  reason: z.string().trim().min(1, 'Enter a reason for this access change.').max(500),
  accessVersion: z.int().nonnegative(),
});
const provision = registerSchema.pick({ fullName: true, email: true }).extend({
  role: z.enum(roles), organizationId: id.optional(),
});
const edit = reissue.extend({
  role: z.enum(roles).optional(), status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
}).refine(data => data.role || data.status, 'Provide a role or status.');

async function list(req, res, Model, schema, projection, format) {
  const { page, limit, actorId, actionType, targetCollection, from, to } = validate(schema, req.query);
  const filter = { ...req.scope };
  if (actorId) filter.actorId = actorId;
  if (actionType) filter.actionType = actionType;
  if (targetCollection) filter.targetCollection = targetCollection;
  if (from || to) filter.createdAt = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
  const [records, total] = await Promise.all([
    Model.find(filter).select(projection).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    Model.countDocuments(filter),
  ]);
  success(req, res, records.map(format), 200, { page, limit, total, totalPages: Math.ceil(total / limit) });
}

export const business = Router();
const organizationPage = pagination.omit({ organizationId: true });
const lifecycle = z.strictObject({
  status: z.enum(['ACTIVE', 'SUSPENDED']),
  confirmed: z.literal(true),
  reason: z.string().trim().min(1).max(500),
  statusVersion: z.int().nonnegative(),
});
business.get('/admin/organizations', authorize('organizations.manage'), async (req, res) => {
  const result = await organizations(validate(organizationPage, req.query));
  success(req, res, result.data, 200, result.pagination);
});
business.get('/admin/organizations/:id', authorize('organizations.manage'), async (req, res) => {
  success(req, res, await organizationDetail(objectId(req.params.id)));
});
business.patch('/admin/organizations/:id', authorize('organizations.manage'), async (req, res) => {
  success(req, res, await setOrganizationStatus(req.identity.user, req.sessionVersion,
    objectId(req.params.id), validate(lifecycle, req.body)));
});
business.get('/org/reporting-settings', authorize('reportingSettings.manage'), async (req, res) => {
  success(req, res, await reportingSettings(req.identity.user, req.sessionVersion));
});
business.patch('/org/reporting-settings', authorize('reportingSettings.manage'), async (req, res) => {
  success(req, res, await reportingSettings(req.identity.user, req.sessionVersion, validate(reportingInput, req.body)));
});
business.get('/org/current', authorize('organization.read'), async (req, res) => {
  const org = await Organization.findById(req.scope.organizationId).select('-__v').lean();
  if (!org) throw notFound();
  org.greenTreasuryBudget = budgetView(org.greenTreasuryBudget);
  success(req, res, org);
});
business.get('/ledger/batches', authorize('ledger.read'), listBatches);
business.get('/ledger/batches/:batchId', authorize('ledger.read'), batchDetail);
business.get('/ledger/transactions', authorize('ledger.read'), listTransactions);
business.get('/ledger/transactions/:txnId', authorize('ledger.read'), transactionDetail);
business.get('/admin/users', authorize('users.manage'), async (req, res) => {
  await list(req, res, User, pagination, 'fullName email organizationId role status lastLoginAt mustChangePassword __v', userView);
});
business.patch('/admin/users/:userId', authorize('users.manage'), async (req, res) => {
  const changes = validate(edit, req.body);
  success(req, res, await updateAccess(req.identity.user, req.scope, objectId(req.params.userId), changes, req.sessionVersion));
});
business.get('/admin/audit-logs', authorize('audit.read'), async (req, res) => {
  await list(req, res, AuditLog, auditQuery, auditFields, auditView);
});
business.get('/admin/audit-logs/:auditId/decisions/:transactionId', authorize('audit.read'), async (req, res) => {
  validate(z.strictObject({ organizationId: id.optional() }), req.query);
  res.set('Cache-Control', 'private, no-store');
  success(req, res, await decisionNote(req.scope, objectId(req.params.auditId), objectId(req.params.transactionId)));
});

business.post('/ledger/batches/upload', authorize('ledger.upload'), receiveLedger, upload);
business.post('/ledger/batches/sample', authorize('ledger.upload'), sample);

business.post('/ledger/batches/:batchId/recalculate/preview', authorize('ledger.recalculate'), recalculate);
business.post('/ledger/batches/:batchId/recalculate', authorize('ledger.recalculate'), recalculate);
business.get('/ledger/batches/:batchId/recalculations', authorize('ledger.read'), recalculations);

const overviewQuery = z.strictObject({
  reportingPeriod: z.union([z.literal('latest'), z.string().regex(period.match)]).optional(),
});
business.get('/analytics/overview', authorize('analytics.read'), async (req, res) => {
  const { reportingPeriod } = validate(overviewQuery, req.query);
  success(req, res, await overview(req.scope, reportingPeriod));
});

const pair = z.strictObject({
  baseline: z.string().regex(period.match),
  comparison: z.string().regex(period.match),
}).refine(({ baseline, comparison }) =>
  baseline !== comparison && baseline.includes('Q') === comparison.includes('Q'),
'Choose two distinct months or two distinct quarters.');
business.get('/analytics/comparison', authorize('analytics.read'), async (req, res) => {
  success(req, res, await comparison(req.scope, validate(pair, req.query)));
});

const vendorQuery = overviewQuery.extend({ limit: pagination.shape.limit.default(10) });
for (const group of ['categories', 'vendors']) {
  business.get('/analytics/hotspots/' + group, authorize('analytics.read'), async (req, res) => {
    const query = validate(group === 'vendors' ? vendorQuery : overviewQuery, req.query);
    success(req, res, await hotspots(req.scope, group, query));
  });
}

business.patch('/org/treasury-budget', authorize('treasury.budget'), async (req, res) => {
  success(req, res, await updateBudget(req.identity.user, req.scope, validate(budgetInput, req.body), req.sessionVersion));
});

business.get('/ledger/review-history', authorize('ledger.read'), history);
business.post('/ledger/transactions/:txnId/review/preview', authorize('ledger.review'), review);
business.patch('/ledger/transactions/:txnId/review', authorize('ledger.review'), review);
business.post('/ledger/transactions/bulk-review/preview', authorize('ledger.review'), bulkReview);
business.post('/ledger/transactions/bulk-review', authorize('ledger.review'), bulkReview);

business.get('/analytics/export/preview', authorize('reports.export'), previewReport);
business.get('/analytics/export', authorize('reports.export'), exportReport(false));
business.get('/audit/export', authorize('audit.export'), exportReport(true));
business.get('/treasury/projects', authorize('treasury.read'), async (req, res) => {
  success(req, res, await offsetProvider.listProjects(validate(projectFilters, req.query)));
});
const historyQuery = pagination.omit({ organizationId: true }).extend({
  reportingPeriod: z.string().regex(period.match).optional(), projectId: id.optional(),
}).refine(({ page, limit }) => Number.isSafeInteger(page * limit), 'Invalid page.');
business.get('/treasury/retirements', authorize('treasury.read'), async (req, res) => {
  const query = validate(historyQuery, req.query);
  const { data, meta } = await retirementHistory(req.scope, query, req.identity.permissions.includes('audit.read'));
  success(req, res, data, 200, meta);
});
business.post('/treasury/quotes', authorize('treasury.quote'), async (req, res) => {
  success(req, res, await previewQuote(req.scope, validate(quoteInput, req.body)));
});
business.post('/treasury/retirements', authorize('treasury.retire'), async (req, res) => {
  const input = validate(retirementInput, req.body);
  const { receipt, replay } = await executeRetirement(req.identity.user, req.sessionVersion, req.scope, input);
  success(req, res, receipt, replay ? 200 : 201);
});
const factorQuery = organizationPage.extend({
  category: z.enum(categories).optional(),
  isActive: z.enum(['true', 'false']).transform(v => v === 'true').optional(),
  factorCode: z.string().trim().min(3).max(60).toUpperCase().optional(),
});
business.get('/admin/emission-factors', authorize('factors.read'), async (req, res) => {
  const result = await listFactors(validate(factorQuery, req.query));
  success(req, res, result.data, 200, result.pagination);
});
business.post('/admin/emission-factors', authorize('factors.manage'), async (req, res) => {
  success(req, res, await saveFactor(req.identity.user, req.sessionVersion, validate(publishFactor, req.body)), 201);
});
business.patch('/admin/emission-factors/:factorId', authorize('factors.manage'), async (req, res) => {
  success(req, res, await saveFactor(req.identity.user, req.sessionVersion,
    validate(editFactor, req.body), objectId(req.params.factorId)));
});
business.get('/admin/platform-settings', authorize('platformSettings.manage'), async (req, res) => {
  validate(z.strictObject({}), req.query);
  success(req, res, await platformView());
});
business.patch('/admin/platform-settings', authorize('platformSettings.manage'), async (req, res) => {
  validate(z.strictObject({}), req.query);
  success(req, res, await savePolicy(req.identity.user, req.sessionVersion, validate(policyChange, req.body)));
});

const projectPage = organizationPage.extend(adminProjectFilters)
  .refine(({ page, limit }) => Number.isSafeInteger(page * limit), 'Invalid page.');
business.get('/admin/projects', authorize('projects.manage'), async (req, res) => {
  const result = await offsetProvider.listAdminProjects(validate(projectPage, req.query));
  success(req, res, result.data, 200, result.pagination);
});
business.post('/admin/projects', authorize('projects.manage'), async (req, res) => {
  success(req, res, await offsetProvider.saveProject(req.identity.user, req.sessionVersion,
    validate(createProject, req.body)), 201);
});
business.patch('/admin/projects/:projectId', authorize('projects.manage'), async (req, res) => {
  success(req, res, await offsetProvider.saveProject(req.identity.user, req.sessionVersion,
    validate(editProject, req.body), objectId(req.params.projectId)));
});
const ruleQuery = organizationPage.extend(ruleFilters);
business.get('/admin/mapping-rules', authorize('rules.manage'), async (req, res) => {
  const result = await listRules(req.identity.user, validate(ruleQuery, req.query));
  success(req, res, result.data, 200, result.pagination);
});
business.post('/admin/mapping-rules', authorize('rules.manage'), async (req, res) => {
  success(req, res, await saveRule(req.identity.user, req.sessionVersion, validate(createRule, req.body)), 201);
});
business.patch('/admin/mapping-rules/:ruleId', authorize('rules.manage'), async (req, res) => {
  success(req, res, await saveRule(req.identity.user, req.sessionVersion,
    validate(patchRule, req.body), objectId(req.params.ruleId)));
});
business.post('/admin/users', authorize('users.manage'), async (req, res) => {
  const input = validate(provision, req.body);
  success(req, res, await issueTemporaryPassword(req.identity.user, req.scope, req.sessionVersion, input), 201);
});
business.post('/admin/users/:userId/reset-password', authorize('users.manage'), async (req, res) => {
  const input = validate(reissue, req.body);
  success(req, res, await issueTemporaryPassword(req.identity.user, req.scope, req.sessionVersion, input,
    objectId(req.params.userId)));
});
