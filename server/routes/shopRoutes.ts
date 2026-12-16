import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import { authenticateRequest, requireShop, type AuthedRequest } from '../security/auth.ts';
import {
  ServiceError,
  changeEmail,
  changePassword,
  getDashboard,
  getShopSettings,
  updateShopSettings,
  updateShopWhatsapp,
} from '../services/shopService.ts';
import {
  changeEmailSchema,
  changePasswordSchema,
  settingsShopSchema,
  settingsWhatsappSchema,
} from '../../src/shared/validation.ts';
import { asyncRoute, zodMessage } from './helpers.ts';

export const shopRouter = Router();
shopRouter.use(authenticateRequest, requireShop);

shopRouter.get(
  '/dashboard',
  asyncRoute(async (req: AuthedRequest, res) => {
    const data = await getDashboard(req.session!.shop!.id);
    res.json(data);
  })
);

shopRouter.get(
  '/settings',
  asyncRoute(async (req: AuthedRequest, res) => {
    const data = await getShopSettings(req.session!.shop!.id);
    res.json({
      shop: data.shop,
      email: data.email,
      user: req.session!.user,
    });
  })
);

shopRouter.put(
  '/settings/shop',
  asyncRoute(async (req: AuthedRequest, res) => {
    const parsed = settingsShopSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: zodMessage(parsed) });
      return;
    }
    const shop = await updateShopSettings(req.session!.shop!.id, req.session!.user.id, parsed.data);
    res.json({ shop });
  })
);

shopRouter.post(
  '/settings/password',
  asyncRoute(async (req: AuthedRequest, res) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: zodMessage(parsed) });
      return;
    }
    await changePassword(req.session!.user.id, parsed.data.current_password, parsed.data.new_password);
    res.json({ ok: true });
  })
);

shopRouter.post(
  '/settings/email',
  asyncRoute(async (req: AuthedRequest, res) => {
    const parsed = changeEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: zodMessage(parsed) });
      return;
    }
    const email = await changeEmail(req.session!.user.id, parsed.data.email, parsed.data.password);
    res.json({ ok: true, email });
  })
);

shopRouter.post(
  '/settings/whatsapp',
  asyncRoute(async (req: AuthedRequest, res) => {
    const parsed = settingsWhatsappSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: zodMessage(parsed) });
      return;
    }
    const shop = await updateShopWhatsapp(req.session!.shop!.id, parsed.data);
    res.json({ shop });
  })
);

shopRouter.post(
  '/uploads/image',
  asyncRoute(async (req: AuthedRequest, res) => {
    const { dataUrl } = req.body as { dataUrl?: string };
    if (!dataUrl || typeof dataUrl !== 'string') {
      res.status(400).json({ error: 'INVALID_IMAGE', message: 'Image invalide.' });
      return;
    }
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'INVALID_IMAGE', message: 'Format d\'image non pris en charge (PNG, JPEG, WebP).' });
      return;
    }
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 2 * 1024 * 1024) {
      res.status(413).json({ error: 'IMAGE_TOO_LARGE', message: 'Image trop lourde (max 2 Mo).' });
      return;
    }
    const mime = match[1];
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const url = await storeProductImage(buffer, mime, ext);
    res.status(201).json({ url });
  })
);

/**
 * Supabase Storage when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set
 * (required on Vercel: the serverless filesystem is read-only), otherwise
 * local disk for development.
 */
async function storeProductImage(buffer: Buffer, mime: string, ext: string): Promise<string> {
  const projectId = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'product-images';

  if (projectId && serviceKey) {
    const objectPath = `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${ext}`;
    const upload = await fetch(`${projectId}/storage/v1/object/${bucket}/${objectPath}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': mime,
        'x-upsert': 'true',
      },
      body: new Uint8Array(buffer),
    });
    if (!upload.ok) {
      const detail = await upload.text().catch(() => '');
      console.error('[uploads] storage rejected:', upload.status, detail.slice(0, 300));
      throw new ServiceError(502, 'STORAGE_UPLOAD_FAILED', "Échec de l'enregistrement de l'image.");
    }
    return `${projectId}/storage/v1/object/public/${bucket}/${objectPath}`;
  }

  const uploadsDir = path.resolve(process.cwd(), 'data', 'uploads');
  try {
    fs.mkdirSync(uploadsDir, { recursive: true });
    const filename = `${crypto.randomUUID()}.${ext}`;
    fs.writeFileSync(path.join(uploadsDir, filename), buffer);
    return `/api/uploads/${filename}`;
  } catch {
    throw new ServiceError(
      500,
      'STORAGE_NOT_CONFIGURED',
      "Stockage d'images non configuré : définissez SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY."
    );
  }
}
