import type { NextFunction, Request, Response } from 'express';
import { ServiceError } from '../services/shopService.ts';
import type { AdminAuthedRequest, AuthedRequest } from '../security/auth.ts';

export function handleRouteError(err: unknown, res: Response, next: NextFunction): void {
  if (err instanceof ServiceError) {
    res.status(err.status).json({ error: err.code, message: err.message });
    return;
  }
  next(err);
}

export function zodMessage(parsed: { error?: { issues?: Array<{ message?: string }> } }): string {
  return parsed.error?.issues?.[0]?.message ?? 'Données invalides.';
}

export type ShopHandler = (req: AuthedRequest, res: Response, next: NextFunction) => Promise<void> | void;

/** Wraps an async handler so thrown ServiceErrors become JSON responses. */
export function asyncRoute(handler: ShopHandler) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      await handler(req as AuthedRequest, res, next);
    } catch (err) {
      handleRouteError(err, res, next);
    }
  };
}

export type AdminHandler = (
  req: AdminAuthedRequest,
  res: Response,
  next: NextFunction
) => Promise<void> | void;

/** Same wrapper for platform-admin handlers. */
export function asyncAdminRoute(handler: AdminHandler) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      await handler(req as AdminAuthedRequest, res, next);
    } catch (err) {
      handleRouteError(err, res, next);
    }
  };
}
