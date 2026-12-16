import { Router } from 'express';
import {
  authenticateRequest,
  buildAuthSession,
  clearSessionCookie,
  setSessionCookie,
  signSessionToken,
  type AuthedRequest,
} from '../security/auth.ts';
import { ServiceError, authenticateUser, registerTenant } from '../services/shopService.ts';
import { loginSchema, registerSchema } from '../../src/shared/validation.ts';

export const authRouter = Router();

authRouter.post('/auth/register', async (req, res, next) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'Données invalides',
      });
      return;
    }

    await registerTenant(parsed.data);
    const user = await authenticateUser(parsed.data.email, parsed.data.password);
    const token = signSessionToken(user.id);
    setSessionCookie(res, token);
    const session = await buildAuthSession(user.id);

    res.status(201).json({ token, session });
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.code, message: err.message });
      return;
    }
    next(err);
  }
});

authRouter.post('/auth/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Identifiants invalides' });
      return;
    }

    const user = await authenticateUser(parsed.data.email, parsed.data.password);
    const session = await buildAuthSession(user.id);
    if (!session) {
      res.status(401).json({ error: 'USER_NOT_FOUND', message: 'Compte introuvable.' });
      return;
    }

    const token = signSessionToken(user.id);
    setSessionCookie(res, token);
    res.json({ token, session });
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.code, message: err.message });
      return;
    }
    next(err);
  }
});

authRouter.post('/auth/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

authRouter.get('/auth/me', authenticateRequest, (req: AuthedRequest, res) => {
  res.json({ session: req.session });
});
