import { randomUUID } from 'node:crypto';
import express from 'express';

export function createApp(checkDatabase) {
  const app = express();
  app.disable('x-powered-by');
  app.get('/api/v1/health', async (_req, res) => {
    const requestId = randomUUID();
    res.set({ 'X-Request-Id': requestId, 'Cache-Control': 'no-store' });
    try {
      await checkDatabase();
      res.json({ success: true, data: { database: 'connected' }, meta: { requestId } });
    } catch {
      res.status(503).json({
        success: false,
        error: { code: 'DATABASE_UNAVAILABLE', message: 'Database is unavailable.', details: [] },
        meta: { requestId },
      });
    }
  });
  return app;
}
