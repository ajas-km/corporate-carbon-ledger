import { checkedDecimal } from './services/ledger.js';
import { treasuryReviver } from './services/budget.js';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { authConfig } from './config/auth.js';
import { authRouter } from './routes/auth.js';
import { authenticate } from './middleware/session.js';
import { denyAuditorWrites } from './middleware/access.js';
import { business } from './routes/business.js';
import { ApiError, errorHandler, requestContext, success, verifyOrigin } from './middleware/http.js';

export function createApp(checkDatabase, config = authConfig()) {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestContext, helmet(), cors({ origin: config.origins, credentials: true }));
  app.use(cookieParser(), verifyOrigin(config));
  // Keep the original JSON for numeric token validation. Re-serializing parsed
  // values can silently round amounts or turn an overflowed tax into null.
  app.use('/api/v1/ledger/batches/upload', express.json({
    limit: '1mb',
    verify(req, _res, bytes) { req.ledgerBytes = bytes; },
  }));
  app.use(['/api/v1/org/treasury-budget', '/api/v1/treasury/quotes', '/api/v1/treasury/retirements',
    '/api/v1/admin/projects'], express.json({ reviver: treasuryReviver }));
  app.use(['/api/v1/admin/emission-factors', '/api/v1/admin/mapping-rules'], express.json({
    reviver(key, value, context) {
      return ['factorValueKgCo2e', 'priority', 'confidenceScore', 'ruleVersion'].includes(key) && typeof value === 'number' ? checkedDecimal(context.source, value) : value;
    },
  }));
  app.use(express.json({ limit: '1mb' }));
  async function ready(_req, _res, next) {
    try {
      await checkDatabase();
    } catch {
      throw new ApiError(503, 'DATABASE_UNAVAILABLE', 'Database is unavailable.');
    }
    next();
  }
  app.get('/api/v1/health', ready, (req, res) => success(req, res, { database: 'connected' }));
  app.use('/api/v1/auth', ready, authRouter(config));
  app.use('/api/v1', ready, authenticate(config), denyAuditorWrites, business);
  app.use(() => {
    throw new ApiError(404, 'NOT_FOUND', 'Endpoint not found.');
  });
  app.use(errorHandler);
  return app;
}
