export function authConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const secret = env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error('Set JWT_SECRET in backend/.env to a random secret of at least 32 bytes.');
  }
  const duration = /^([1-9]\d*)([smhd])$/.exec(env.JWT_EXPIRES_IN || '12h');
  if (!duration) throw new Error('JWT_EXPIRES_IN must use seconds, minutes, hours or days, e.g. 12h.');
  const seconds = Number(duration[1]) * { s: 1, m: 60, h: 3600, d: 86400 }[duration[2]];
  if (!Number.isSafeInteger(seconds * 1000)) throw new Error('Invalid JWT lifetime.');
  const origins = (env.CORS_ORIGIN || 'http://127.0.0.1:3000,http://localhost:3000')
    .split(',').map(value => value.trim());
  for (const origin of origins) {
    const url = new URL(origin);
    if (!['http:', 'https:'].includes(url.protocol) || origin !== url.origin) {
      throw new Error('CORS_ORIGIN must contain exact HTTP origins.');
    }
  }
  return {
    secret, seconds, origins, production,
    allowBearer: !production && env.ALLOW_BEARER_AUTH === 'true',
    windowMs: 15 * 60 * 1000, attemptLimit: 10,
  };
}
