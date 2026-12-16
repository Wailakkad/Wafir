import { Router } from 'express';
import { authenticateRequest, requireShop, type AuthedRequest } from '../security/auth.ts';
import {
  correctProductStock,
  createProduct,
  listProducts,
  listStockMovements,
  restockProduct,
  setProductArchived,
  updateProduct,
} from '../services/shopService.ts';
import {
  correctionSchema,
  productCreateSchema,
  productToggleSchema,
  productUpdateSchema,
  restockSchema,
} from '../../src/shared/validation.ts';
import { asyncRoute, zodMessage } from './helpers.ts';

export const productRouter = Router();
productRouter.use(authenticateRequest, requireShop);

productRouter.get(
  '/products',
  asyncRoute(async (req: AuthedRequest, res) => {
    const products = await listProducts(req.session!.shop!.id, {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      includeArchived: req.query.include_archived === 'true',
      categoryId: typeof req.query.category_id === 'string' ? req.query.category_id : undefined,
    });
    res.json({ products });
  })
);

productRouter.post(
  '/products',
  asyncRoute(async (req: AuthedRequest, res) => {
    const parsed = productCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: zodMessage(parsed) });
      return;
    }
    const product = await createProduct(req.session!.shop!.id, req.session!.user.id, parsed.data);
    res.status(201).json({ product });
  })
);

productRouter.put(
  '/products/:id',
  asyncRoute(async (req: AuthedRequest, res) => {
    const parsed = productUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: zodMessage(parsed) });
      return;
    }
    const product = await updateProduct(req.session!.shop!.id, req.params.id, parsed.data);
    res.json({ product });
  })
);

productRouter.post(
  '/products/:id/archive',
  asyncRoute(async (req: AuthedRequest, res) => {
    const parsed = productToggleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: zodMessage(parsed) });
      return;
    }
    const product = await setProductArchived(req.session!.shop!.id, req.params.id, parsed.data.is_archived);
    res.json({ product });
  })
);

productRouter.get(
  '/stock',
  asyncRoute(async (req: AuthedRequest, res) => {
    const products = await listProducts(req.session!.shop!.id, {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
    });
    res.json({ products });
  })
);

productRouter.get(
  '/stock/movements',
  asyncRoute(async (req: AuthedRequest, res) => {
    const movements = await listStockMovements(req.session!.shop!.id, {
      productId: typeof req.query.product_id === 'string' ? req.query.product_id : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ movements });
  })
);

productRouter.post(
  '/stock/restock',
  asyncRoute(async (req: AuthedRequest, res) => {
    const parsed = restockSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: zodMessage(parsed) });
      return;
    }
    const result = await restockProduct(req.session!.shop!.id, req.session!.user.id, parsed.data);
    res.json(result);
  })
);

productRouter.post(
  '/stock/correction',
  asyncRoute(async (req: AuthedRequest, res) => {
    const parsed = correctionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: zodMessage(parsed) });
      return;
    }
    const result = await correctProductStock(req.session!.shop!.id, req.session!.user.id, parsed.data);
    res.json(result);
  })
);
