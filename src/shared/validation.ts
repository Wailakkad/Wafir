import { z } from 'zod';

export const registerSchema = z.object({
  ownerName: z.string().trim().min(2, 'Nom du propriétaire requis').max(120),
  shopName: z.string().trim().min(2, 'Nom du magasin requis').max(120),
  phone: z.string().trim().min(6, 'Numéro de téléphone invalide').max(30),
  email: z.string().trim().email('Adresse email invalide').toLowerCase(),
  password: z.string().min(8, 'Mot de passe requis (minimum 8 caractères)').max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Email invalide').toLowerCase(),
  password: z.string().min(1, 'Mot de passe requis'),
});

const cartonFields = z.object({
  pieces_per_carton: z.coerce.number().int().positive('Nombre de pièces par carton invalide').nullable().optional(),
  carton_price: z.coerce.number().positive('Prix du carton invalide').nullable().optional(),
});

export const productCreateSchema = z
  .object({
    name: z.string().trim().min(1, 'Nom du produit requis').max(140),
    piece_price: z.coerce.number().min(0, 'Prix de la pièce invalide'),
    low_stock_threshold: z.coerce.number().int().min(0).default(0),
    image_url: z.string().trim().max(500).nullable().optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    category_id: z.string().uuid().nullable().optional(),
    initial_cartons: z.coerce.number().int().min(0).default(0),
    initial_pieces: z.coerce.number().int().min(0).default(0),
  })
  .merge(cartonFields)
  .superRefine((data, ctx) => {
    const hasCartons = data.pieces_per_carton != null;
    const hasCartonPrice = data.carton_price != null;
    if (hasCartons !== hasCartonPrice) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['pieces_per_carton'],
        message: 'Taille de carton et prix du carton vont ensemble',
      });
    }
    if (data.initial_cartons > 0 && !hasCartons) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['initial_cartons'],
        message: 'Ce produit ne se vend pas en carton',
      });
    }
  });

export const productUpdateSchema = z
  .object({
    name: z.string().trim().min(1, 'Nom du produit requis').max(140),
    piece_price: z.coerce.number().min(0, 'Prix de la pièce invalide'),
    low_stock_threshold: z.coerce.number().int().min(0),
    image_url: z.string().trim().max(500).nullable().optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    category_id: z.string().uuid().nullable().optional(),
  })
  .merge(cartonFields)
  .superRefine((data, ctx) => {
    const hasCartons = data.pieces_per_carton != null;
    const hasCartonPrice = data.carton_price != null;
    if (hasCartons !== hasCartonPrice) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['pieces_per_carton'],
        message: 'Taille de carton et prix du carton vont ensemble',
      });
    }
  });

export const productToggleSchema = z.object({
  is_archived: z.boolean(),
});

export const restockSchema = z.object({
  product_id: z.string().uuid(),
  cartons: z.coerce.number().int().min(0).default(0),
  pieces: z.coerce.number().int().min(0).default(0),
  note: z.string().trim().max(240).default(''),
});

export const correctionSchema = z.object({
  product_id: z.string().uuid(),
  counted_cartons: z.coerce.number().int().min(0).default(0),
  counted_pieces: z.coerce.number().int().min(0).default(0),
  note: z.string().trim().max(240).default(''),
});

export const saleCreateSchema = z.object({
  customer_id: z.string().uuid().nullable().optional(),
  items: z
    .array(
      z.object({
        product_id: z.string().uuid(),
        unit: z.enum(['piece', 'carton']),
        quantity: z.coerce.number().int().positive('Quantité invalide'),
      })
    )
    .min(1, 'Au moins un article est requis')
    .max(100),
  amount_received: z.coerce.number().min(0, 'Montant invalide'),
  idempotency_key: z.string().trim().min(8).max(120),
});

export const customerCreateSchema = z.object({
  name: z.string().trim().min(2, 'Nom du client requis').max(120),
  phone: z.string().trim().max(30).nullable().optional(),
});

export const accountPaymentSchema = z.object({
  amount: z.coerce.number().positive('Montant invalide'),
  note: z.string().trim().max(240).default(''),
  idempotency_key: z.string().trim().min(8).max(120).optional(),
});

export const settingsShopSchema = z.object({
  shop_name: z.string().trim().min(2).max(120),
  owner_name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(6).max(30),
  default_language: z.enum(['fr', 'ar']),
});

export const changePasswordSchema = z.object({
  current_password: z.string().min(1, 'Mot de passe actuel requis'),
  new_password: z.string().min(8, 'Nouveau mot de passe (minimum 8 caractères)').max(128),
});

export const changeEmailSchema = z.object({
  email: z.string().trim().email('Adresse email invalide').toLowerCase(),
  password: z.string().min(1, 'Mot de passe requis'),
});

export const categoryCreateSchema = z.object({
  name: z.string().trim().min(1, 'Nom de catégorie requis').max(60),
});

export const categoryUpdateSchema = z.object({
  name: z.string().trim().min(1, 'Nom de catégorie requis').max(60),
});

const waPhone = z
  .string()
  .trim()
  .max(30)
  .regex(/^[+0-9\s\-().]*$/, 'Numéro WhatsApp invalide')
  .nullable()
  .optional();

export const settingsWhatsappSchema = z.object({
  whatsapp_number: waPhone,
  whatsapp_ticket_template: z.string().trim().max(1500).nullable().optional(),
  reminder_template: z.string().trim().max(1500).nullable().optional(),
  slug: z
    .string()
    .trim()
    .max(60)
    .regex(/^[a-z0-9-]*$/, 'Slug invalide (lettres minuscules, chiffres et tirets)')
    .nullable()
    .optional(),
});

export const messageLogSchema = z.object({
  kind: z.enum(['ticket', 'reminder']),
  phone: z.string().trim().min(6).max(30),
  customer_id: z.string().uuid().nullable().optional(),
  sale_id: z.string().uuid().nullable().optional(),
});
