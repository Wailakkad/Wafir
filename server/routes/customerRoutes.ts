import { Router } from 'express';
import { authenticateRequest, requireShop, type AuthedRequest } from '../security/auth.ts';
import {
  createCustomer,
  getCustomerDetail,
  listCustomers,
  recordAccountPayment,
} from '../services/shopService.ts';
import { accountPaymentSchema, customerCreateSchema } from '../../src/shared/validation.ts';
import { asyncRoute, zodMessage } from './helpers.ts';

export const customerRouter = Router();
customerRouter.use(authenticateRequest, requireShop);

customerRouter.get(
  '/customers',
  asyncRoute(async (req: AuthedRequest, res) => {
    const customers = await listCustomers(req.session!.shop!.id, {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
    });
    res.json({ customers });
  })
);

customerRouter.post(
  '/customers',
  asyncRoute(async (req: AuthedRequest, res) => {
    const parsed = customerCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: zodMessage(parsed) });
      return;
    }
    const customer = await createCustomer(req.session!.shop!.id, parsed.data);
    res.status(201).json({ customer });
  })
);

customerRouter.get(
  '/customers/:id',
  asyncRoute(async (req: AuthedRequest, res) => {
    const detail = await getCustomerDetail(req.session!.shop!.id, req.params.id);
    res.json(detail);
  })
);

customerRouter.post(
  '/customers/:id/payments',
  asyncRoute(async (req: AuthedRequest, res) => {
    const parsed = accountPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: zodMessage(parsed) });
      return;
    }
    const result = await recordAccountPayment(req.session!.shop!.id, req.session!.user.id, req.params.id, parsed.data);
    res.status(result.deduplicated ? 200 : 201).json(result);
  })
);
