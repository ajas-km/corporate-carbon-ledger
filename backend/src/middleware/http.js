import { randomUUID } from 'node:crypto';

export class ApiError extends Error {
  constructor(status, code, message, details = []) {
    super(message);
    Object.assign(this, { status, code, details });
  }
}

export function requestContext(req, res, next) {
  req.id = randomUUID();
  res.set({ 'X-Request-Id': req.id, 'Cache-Control': 'no-store' });
  const start = Date.now();
  res.once('finish', () => {
    console.info(JSON.stringify({
      requestId: req.id, method: req.method, route: req.route?.path,
      status: res.statusCode, durationMs: Date.now() - start,
      organizationId: req.identity?.user.organizationId, error: res.locals.errorCode,
    }));
  });
  next();
}

export function verifyOrigin(config) {
  return (req, _res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    let origin = req.get('origin');
    if (origin === undefined && req.get('referer')) {
      try { origin = new URL(req.get('referer')).origin; } catch { origin = 'invalid'; }
    }
    if (origin === undefined && config.allowBearer && !req.cookies.accessToken) return next();
    if (!config.origins.includes(origin)) {
      throw new ApiError(403, 'FORBIDDEN_ORIGIN', 'Request origin is not allowed.');
    }
    next();
  };
}

function meta(req) {
  return { requestId: req.id, timestamp: new Date().toISOString() };
}

export function success(req, res, data, status = 200, pagination, reviewWarning) {
  res.status(status).json({ success: true, data, meta: { ...meta(req), pagination, reviewWarning } });
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  let error = new ApiError(500, 'INTERNAL_SERVER_ERROR', 'Unable to process this request.');
  if (err instanceof ApiError) error = err;
  else if (err.code === 11000) error = new ApiError(409, 'DUPLICATE_KEY', 'A record already exists.');
  else if (err.type === 'entity.too.large') error = new ApiError(413, 'FILE_TOO_LARGE', 'JSON exceeds 1 MB.');
  else if (err.name === 'ValidationError' || err.type === 'entity.parse.failed' || err.status === 415) {
    error = new ApiError(400, 'VALIDATION_ERROR', 'Invalid request body.');
  }
  const { status, code, message, details } = error;
  res.locals.errorCode = code;
  res.status(status).json({ success: false, error: { code, message, details }, meta: meta(req) });
}
