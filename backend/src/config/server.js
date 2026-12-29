import { authConfig } from './auth.js';

const localUri = 'mongodb://127.0.0.1:27018/carbon_ledger?replicaSet=rs0&directConnection=true';

export function serverConfig(env = process.env) {
  const render = env.RENDER === 'true' || Boolean(env.RENDER_SERVICE_ID);
  const port = Number(env.PORT || 5000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT.');
  const auth = authConfig(env);
  if (render) {
    if (!auth.production) throw new Error('Render requires NODE_ENV=production.');
    if (!env.CORS_ORIGIN || auth.origins.some(origin => !origin.startsWith('https://'))) {
      throw new Error('Set CORS_ORIGIN to the exact HTTPS frontend origin.');
    }
    // Never include the supplied URI or a URL parser exception in startup logs.
    const uri = URL.parse(env.MONGODB_URI || '');
    if (!uri || uri.protocol !== 'mongodb+srv:' || !uri.hostname.endsWith('.mongodb.net') ||
        uri.username !== 'carbon_ledger_demo_app' || !uri.password ||
        uri.pathname !== '/carbon_ledger_demo' || uri.hash) {
      throw new Error('Set MONGODB_URI to the Atlas demo database using the restricted application user.');
    }
  }
  return {
    host: render ? '0.0.0.0' : '127.0.0.1', port,
    uri: env.MONGODB_URI || localUri,
    auth: { ...auth, registrationDisabled: render },
  };
}
