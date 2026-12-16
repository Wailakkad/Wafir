import { Router } from 'express';
import { authenticateRequest, requireShop, type AuthedRequest } from '../security/auth.ts';
import { checkoutSale, getSaleDetail, listSales } from '../services/shopService.ts';
import { saleCreateSchema } from '../../src/shared/validation.ts';
import { asyncRoute, zodMessage } from './helpers.ts';

export const saleRouter = Router();
saleRouter.use(authenticateRequest, requireShop);

saleRouter.post(
  '/sales',
  asyncRoute(async (req: AuthedRequest, res) => {
    const parsed = saleCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: zodMessage(parsed) });
      return;
    }

    const result = await checkoutSale({
      tenantId: req.session!.shop!.id,
      userId: req.session!.user.id,
      customer_id: parsed.data.customer_id ?? null,
      items: parsed.data.items,
      amount_received: parsed.data.amount_received,
      idempotency_key: parsed.data.idempotency_key,
    });

    res.status(result.deduplicated ? 200 : 201).json(result);
  })
);

saleRouter.get(
  '/sales',
  asyncRoute(async (req: AuthedRequest, res) => {
    const sales = await listSales(req.session!.shop!.id, {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ sales });
  })
);

saleRouter.get(
  '/sales/:id',
  asyncRoute(async (req: AuthedRequest, res) => {
    const detail = await getSaleDetail(req.session!.shop!.id, req.params.id);
    res.json(detail);
  })
);
