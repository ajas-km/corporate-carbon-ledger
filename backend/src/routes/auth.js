import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { login, register, changePassword, logout } from '../services/auth.js';
import { changeSchema, loginSchema, registerSchema, validate } from '../validators/auth.js';
import { authenticate, sessionCookies } from '../middleware/session.js';
import { ApiError, success } from '../middleware/http.js';

export function authRouter(config) {
  const router = Router();
  const cookies = sessionCookies(config);
  const session = authenticate(config, { allowTemporary: true });
  const limiter = (limit, skipSuccessfulRequests = false) => rateLimit({
    limit, skipSuccessfulRequests, windowMs: config.windowMs, standardHeaders: 'draft-7', legacyHeaders: false,
    // The local server sees the Next proxy as its peer. Do not trust client-supplied IP headers.
    validate: { xForwardedForHeader: false },
    handler(_req, _res, next) {
      next(new ApiError(429, 'RATE_LIMIT_EXCEEDED', 'Too many requests. Try again later.'));
    },
  });
  const attempts = limiter(config.attemptLimit, true);
  router.use(limiter(300));

  function signIn(req, res, result, status) {
    cookies.issue(res, result);
    success(req, res, result.identity, status);
  }

  router.post('/register', attempts, async (req, res) => {
    if (config.registrationDisabled) {
      throw new ApiError(403, 'REGISTRATION_DISABLED', 'Demo access requires an existing account.');
    }
    signIn(req, res, await register(validate(registerSchema, req.body)), 201);
  });
  router.post('/login', attempts, async (req, res) => {
    signIn(req, res, await login(validate(loginSchema, req.body)));
  });
  router.get('/me', session, (req, res) => success(req, res, req.identity));
  router.post('/change-password', attempts, session, async (req, res) => {
    const input = validate(changeSchema, req.body);
    signIn(req, res, await changePassword(req.identity.user.id, req.sessionVersion, input));
  });
  router.post('/logout', (req, res, next) => {
    cookies.clear(res);
    next();
  }, session, async (req, res) => {
    await logout(req.identity);
    success(req, res, { signedOut: true });
  });
  return router;
}
