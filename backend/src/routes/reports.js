import { z } from 'zod';
import { categories, period } from '../models/fields.js';
import { AuditLog } from '../models/index.js';
import { ApiError, success } from '../middleware/http.js';
import { validate } from '../validators/auth.js';
import { report } from '../services/reports.js';
import { encodeReport } from '../services/reportFiles.js';

const scope = z.strictObject({
  reportingPeriod: z.union([z.literal('latest'), z.string().regex(period.match)]).optional(),
  category: z.enum([...categories, 'UNMAPPED']).optional(),
  vendorKey: z.string().min(1).optional(),
});
const download = scope.extend({ format: z.enum(['csv', 'json', 'zip']) });

export async function previewReport(req, res) {
  const data = await report(req.scope, req.identity.user, validate(scope, req.query), false, true);
  success(req, res, data);
}

export const exportReport = audit => async (req, res) => {
  if (req.method !== 'GET') throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Use GET for downloads.');
  const query = validate(download, req.query);
  let data, body;
  try {
    data = await report(req.scope, req.identity.user, query, audit);
    body = encodeReport(data, query.format);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(503, 'EXPORT_FAILED', 'Could not generate the complete report. Try a smaller scope or retry later.');
  }
  const { reportType, reportingPeriod, filters, generatedAt, exportSchemaVersion, generatedBy } = data;
  await AuditLog.create({ ...req.scope, actorId: generatedBy.userId, actorRole: generatedBy.role,
    actionType: audit ? 'AUDIT_REPORT_GENERATED' : 'REPORT_GENERATED',
    targetCollection: 'reports', targetId: req.id,
    afterSnapshot: { reportType, reportingPeriod, filters, generatedAt, exportSchemaVersion, format: query.format,
      requestId: req.id, recordCount: data.transactions.length, retirementCount: data.retirements.length,
      historyCount: data.decisions?.length ?? 0, recalculationCount: data.recalculations?.length ?? 0 } });
  res.attachment('carbon-' + reportType.toLowerCase() + '-' + reportingPeriod + '.' + query.format)
    .set('X-Content-Type-Options', 'nosniff').end(body);
};
