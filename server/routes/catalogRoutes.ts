import { Router } from 'express';
import { authenticateRequest, requireShop, type AuthedRequest } from '../security/auth.ts';
import {
  createCategory,
  deleteCategory,
  getPublicCatalog,
  listCategories,
  listDebtors,
  recordMessageLog,
  updateCategory,
} from '../services/shopService.ts';
import {
  categoryCreateSchema,
  categoryUpdateSchema,
  messageLogSchema,
} from '../../src/shared/validation.ts';
import { asyncRoute, zodMessage } from './helpers.ts';

/* Unauthenticated: shared catalog link /c/:slug */
export const publicRouter = Router();

publicRouter.get(
  '/public/catalog/:slug',
  asyncRoute(async (req, res) => {
    const slug = String(req.params.slug || '').slice(0, 60);
    if (!slug) {
      res.status(400).json({ error: 'INVALID_SLUG', message: 'Lien invalide.' });
      return;
    }
    const catalog = await getPublicCatalog(slug);
    if (!catalog) {
      res.status(404).json({ error: 'CATALOG_NOT_FOUND', message: 'Catalogue introuvable.' });
      return;
    }
    res.json(catalog);
  })
);

/* Authenticated shop routes */
export const catalogRouter = Router();
catalogRouter.use(authenticateRequest, requireShop);

catalogRouter.get(
  '/categories',
  asyncRoute(async (req: AuthedRequest, res) => {
    const categories = await listCategories(req.session!.shop!.id);
    res.json({ categories });
  })
);

catalogRouter.post(
  '/categories',
  asyncRoute(async (req: AuthedRequest, res) => {
    const parsed = categoryCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: zodMessage(parsed) });
      return;
    }
    const category = await createCategory(req.session!.shop!.id, parsed.data.name);
    res.status(201).json({ category });
  })
);

catalogRouter.patch(
  '/categories/:id',
  asyncRoute(async (req: AuthedRequest, res) => {
    const parsed = categoryUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: zodMessage(parsed) });
      return;
    }
    const category = await updateCategory(req.session!.shop!.id, req.params.id, parsed.data.name);
    res.json({ category });
  })
);

catalogRouter.delete(
  '/categories/:id',
  asyncRoute(async (req: AuthedRequest, res) => {
    await deleteCategory(req.session!.shop!.id, req.params.id);
    res.json({ ok: true });
  })
);

catalogRouter.get(
  '/reminders',
  asyncRoute(async (req: AuthedRequest, res) => {
    const debtors = await listDebtors(req.session!.shop!.id);
    res.json({ debtors });
  })
);

catalogRouter.post(
  '/messages/log',
  asyncRoute(async (req: AuthedRequest, res) => {
    const parsed = messageLogSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: zodMessage(parsed) });
      return;
    }
    const log = await recordMessageLog(req.session!.shop!.id, req.session!.user.id, parsed.data);
    res.status(201).json({ log });
  })
);
