import { ApiError } from './http.js';

export const forbidden = () => new ApiError(403, 'FORBIDDEN', 'This action is not permitted.');
export const notFound = () => new ApiError(404, 'NOT_FOUND', 'Record not found.');

export function objectId(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Expected a valid record ID.');
  }
  return value.toLowerCase();
}

export function denyAuditorWrites(req, _res, next) {
  if (req.identity.user.role === 'AUDITOR_VIEWER' && !['GET', 'HEAD'].includes(req.method)) throw forbidden();
  next();
}

export function authorize(permission) {
  return (req, _res, next) => {
    const { user, permissions } = req.identity;
    if (!permissions.includes(permission)) throw forbidden();

    const queryId = req.query.organizationId;
    const bodyId = req.body?.organizationId;
    let organizationId = user.organizationId;
    if (queryId !== undefined || bodyId !== undefined) {
      if (user.role !== 'SYSTEM_ADMIN' || !['users.manage', 'audit.read'].includes(permission)) {
        throw forbidden();
      }
      if (queryId !== undefined && bodyId !== undefined) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Supply organizationId only once.');
      }
      organizationId = objectId(queryId !== undefined ? queryId : bodyId);
    }
    req.scope = Object.freeze({ organizationId });
    next();
  };
}
