import jwt from 'jsonwebtoken';
import { ApiError } from './http.js';
import { resolveSession } from '../services/auth.js';

export function sessionCookies(config) {
  const options = { httpOnly: true, sameSite: 'lax', secure: config.production, path: '/' };
  return {
    issue(res, { identity, version }) {
      const token = jwt.sign({ version }, config.secret, {
        subject: identity.user.id, algorithm: 'HS256', expiresIn: config.seconds,
      });
      res.cookie('accessToken', token, { ...options, maxAge: config.seconds * 1000 });
    },
    clear(res) { res.clearCookie('accessToken', options); },
  };
}

// Business routes use the default. Only session management may accept a temporary password.
export function authenticate(config, { allowTemporary = false } = {}) {
  return async (req, _res, next) => {
    const token = req.cookies.accessToken || (config.allowBearer &&
      /^Bearer (\S+)$/.exec(req.get('authorization'))?.[1]);
    if (!token) throw new ApiError(401, 'UNAUTHORIZED', 'Sign in to continue.');
    let payload;
    try {
      payload = jwt.verify(token, config.secret, { algorithms: ['HS256'] });
      if (!/^[a-f\d]{24}$/i.test(payload.sub) || !Number.isInteger(payload.version)
        || !Number.isInteger(payload.exp)) throw new Error();
    } catch {
      throw new ApiError(401, 'TOKEN_INVALID', 'Session expired or invalid. Sign in again.');
    }
    req.identity = await resolveSession(payload.sub, payload.version);
    req.sessionVersion = payload.version;
    if (req.identity.user.mustChangePassword && !allowTemporary) {
      throw new ApiError(403, 'PASSWORD_CHANGE_REQUIRED', 'Change your temporary password first.');
    }
    next();
  };
}
