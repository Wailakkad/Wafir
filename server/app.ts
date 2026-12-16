import express from 'express';
import fs from 'fs';
import path from 'path';
import { authRouter } from './routes/authRoutes.ts';
import { adminRouter } from './routes/adminRoutes.ts';
import { productRouter } from './routes/productRoutes.ts';
import { saleRouter } from './routes/saleRoutes.ts';
import { customerRouter } from './routes/customerRoutes.ts';
import { shopRouter } from './routes/shopRoutes.ts';
import { catalogRouter, publicRouter } from './routes/catalogRoutes.ts';
import { ServiceError, getDbHealth } from './services/shopService.ts';

export function createApiApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  // Serve safely uploaded product images with path traversal protection
  app.get('/api/uploads/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename);
    const uploadsDir = path.resolve(process.cwd(), 'data', 'uploads');
    const resolved = path.resolve(uploadsDir, safeName);
    if (!resolved.startsWith(uploadsDir + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).end();
      return;
    }
    res.sendFile(resolved);
  });

  app.get('/api/health', async (_req, res) => {
    try {
      await getDbHealth();
      res.json({ ok: true, database: 'postgresql' });
    } catch {
      res.status(500).json({ ok: false });
    }
  });

  app.use('/api', publicRouter);
  app.use('/api', authRouter);
  app.use('/api', adminRouter);
  app.use('/api', productRouter);
  app.use('/api', saleRouter);
  app.use('/api', customerRouter);
  app.use('/api', shopRouter);
  app.use('/api', catalogRouter);

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.code, message: err.message });
      return;
    }
    console.error('[API Error]', err);
    res.status(500).json({
      error: 'INTERNAL_ERROR',
      message: 'Une erreur interne est survenue. Veuillez réessayer.',
    });
  });

  return app;
}
