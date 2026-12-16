import { Router } from 'express';
import {
  authenticateAdminRequest,
  clearAdminSessionCookie,
  setAdminSessionCookie,
  signSessionToken,
  type AdminAuthedRequest,
} from '../security/auth.ts';
import {
  authenticatePlatformAdmin,
  getAdminTenant,
  getPlatformStats,
  listAdminTenants,
} from '../services/adminService.ts';
import { ServiceError } from '../services/shopService.ts';
import { loginSchema } from '../../src/shared/validation.ts';
import { asyncAdminRoute } from './helpers.ts';

export const adminRouter = Router();

adminRouter.post('/admin/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'Identifiants invalides',
      });
      return;
    }

    const admin = await authenticatePlatformAdmin(parsed.data.email, parsed.data.password);
    const token = signSessionToken(admin.id, { kind: 'admin' });
    setAdminSessionCookie(res, token);
    res.json({ token, admin });
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.code, message: err.message });
      return;
    }
    next(err);
  }
});

adminRouter.post('/admin/logout', (_req, res) => {
  clearAdminSessionCookie(res);
  res.json({ ok: true });
});

adminRouter.get('/admin/me', authenticateAdminRequest, (req: AdminAuthedRequest, res) => {
  res.json({ admin: req.adminSession?.admin });
});

adminRouter.get(
  '/admin/stats',
  authenticateAdminRequest,
  asyncAdminRoute(async (_req, res) => {
    res.json(await getPlatformStats());
  })
);

adminRouter.get(
  '/admin/tenants',
  authenticateAdminRequest,
  asyncAdminRoute(async (req, res) => {
    const tenants = await listAdminTenants({
      search: typeof req.query.search === 'string' ? req.query.search : '',
    });
    res.json({ tenants });
  })
);

adminRouter.get(
  '/admin/tenants/:id',
  authenticateAdminRequest,
  asyncAdminRoute(async (req, res) => {
    res.json({ tenant: await getAdminTenant(req.params.id) });
  })
);
