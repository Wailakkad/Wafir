import crypto from 'crypto';
import { getDb } from '../db/client.ts';
import { hashPassword, verifyPassword } from '../security/auth.ts';
import { ServiceError } from './shopService.ts';
import type { AdminTenant, AdminTenantDetail, PlatformStats } from '../../src/shared/types.ts';

export interface PlatformAdmin {
  id: string;
  email: string;
  full_name: string;
}

/* ------------------------------------------------------------ credentials */

export async function authenticatePlatformAdmin(email: string, password: string): Promise<PlatformAdmin> {
  const db = await getDb();
  const res = await db.query<{ id: string; email: string; full_name: string; password_hash: string }>(
    `SELECT id, email, full_name, password_hash FROM platform_admins WHERE LOWER(email) = $1`,
    [email.toLowerCase()]
  );
  const admin = res.rows[0];
  if (!admin || !verifyPassword(password, admin.password_hash)) {
    throw new ServiceError(401, 'INVALID_CREDENTIALS', 'Email ou mot de passe incorrect.');
  }
  return { id: admin.id, email: admin.email, full_name: admin.full_name };
}

/* --------------------------------------------------------------- seeding */

export async function ensurePlatformAdmin(input: {
  email: string;
  password: string;
  fullName?: string;
}): Promise<'created' | 'synced' | 'unchanged'> {
  const db = await getDb();
  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName?.trim();

  const found = await db.query<{ id: string; full_name: string; password_hash: string }>(
    `SELECT id, full_name, password_hash FROM platform_admins WHERE LOWER(email) = $1`,
    [email]
  );
  const existing = found.rows[0];

  if (!existing) {
    await db.query(
      `INSERT INTO platform_admins (id, email, password_hash, full_name) VALUES ($1, $2, $3, $4)`,
      [crypto.randomUUID(), email, hashPassword(input.password), fullName || 'Administrateur']
    );
    return 'created';
  }

  const passwordStale = !verifyPassword(input.password, existing.password_hash);
  const nameStale = Boolean(fullName) && existing.full_name !== fullName;
  if (!passwordStale && !nameStale) return 'unchanged';

  await db.query(
    `UPDATE platform_admins
 SET password_hash = $2, full_name = $3, updated_at = NOW()
     WHERE id = $1`,
    [existing.id, passwordStale ? hashPassword(input.password) : existing.password_hash, fullName || existing.full_name]
  );
  return 'synced';
}

/**
 * Called on boot: ADMIN_EMAIL + ADMIN_PASSWORD are the source of truth for the
 * platform admin login. Absent env = no admin account is ever created.
 */
export async function ensurePlatformAdminFromEnv(): Promise<void> {
  const email = process.env.ADMIN_EMAIL?.trim();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.log('[admin] ADMIN_EMAIL / ADMIN_PASSWORD not set — no platform admin account.');
    return;
  }
  if (password.length < 8) {
    console.error('[admin] ADMIN_PASSWORD must be at least 8 characters — platform admin skipped.');
    return;
  }
  const result = await ensurePlatformAdmin({
    email,
    password,
    fullName: process.env.ADMIN_NAME?.trim() || undefined,
  });
  if (result === 'created') console.log(`[admin] platform admin ready (${email})`);
  else if (result === 'synced') console.log(`[admin] platform admin credentials synced (${email})`);
}

/* ----------------------------------------------------------------- stats */

interface StatsRow {
  shops: string | number;
  accounts: string | number;
  products: string | number;
  customers: string | number;
  sales_count: string | number;
  sales_total: string | number;
  collected: string | number;
  outstanding_credit: string | number;
  shops_7d: string | number;
  shops_30d: string | number;
  shops_this_month: string | number;
  active_shops_30d: string | number;
  shops_without_sales: string | number;
}

const n = (v: string | number | null | undefined): number => Number(v ?? 0);

const TENANT_METRICS = `
   (SELECT COUNT(*) FROM products p WHERE p.tenant_id = t.id) AS products,
   (SELECT COUNT(*) FROM customers c WHERE c.tenant_id = t.id) AS customers,
   (SELECT COUNT(*) FROM sales s WHERE s.tenant_id = t.id) AS sales_count,
   (SELECT COALESCE(SUM(s.total_amount), 0) FROM sales s WHERE s.tenant_id = t.id) AS gmv,
   (SELECT MAX(s.created_at) FROM sales s WHERE s.tenant_id = t.id) AS last_sale_at`;

export async function getPlatformStats(): Promise<PlatformStats> {
  const db = await getDb();

  const statsRes = await db.query<StatsRow>(
    `SELECT
       (SELECT COUNT(*) FROM tenants) AS shops,
       (SELECT COUNT(*) FROM auth_users) AS accounts,
       (SELECT COUNT(*) FROM products WHERE is_archived = FALSE) AS products,
       (SELECT COUNT(*) FROM customers) AS customers,
       (SELECT COUNT(*) FROM sales) AS sales_count,
       (SELECT COALESCE(SUM(total_amount), 0) FROM sales) AS sales_total,
       (SELECT COALESCE(SUM(amount), 0) FROM payments) AS collected,
       (SELECT COALESCE((SELECT SUM(total_amount) FROM sales WHERE customer_id IS NOT NULL), 0)
              - COALESCE((SELECT SUM(amount) FROM payments WHERE customer_id IS NOT NULL), 0)) AS outstanding_credit,
       (SELECT COUNT(*) FROM tenants WHERE created_at >= NOW() - INTERVAL '7 days') AS shops_7d,
       (SELECT COUNT(*) FROM tenants WHERE created_at >= NOW() - INTERVAL '30 days') AS shops_30d,
       (SELECT COUNT(*) FROM tenants WHERE created_at >= date_trunc('month', NOW())) AS shops_this_month,
       (SELECT COUNT(DISTINCT tenant_id) FROM sales WHERE created_at >= NOW() - INTERVAL '30 days') AS active_shops_30d,
       (SELECT COUNT(*) FROM tenants t
         WHERE NOT EXISTS (SELECT 1 FROM sales s WHERE s.tenant_id = t.id)) AS shops_without_sales`
  );
  const row = statsRes.rows[0];
  const recentRes = await db.query<TenantRow>(
    `SELECT ${TENANT_METRICS}, t.id, t.shop_name, t.owner_name, t.phone, t.slug, t.created_at, u.email
       FROM tenants t
       JOIN auth_users u ON u.id = t.owner_user_id
      ORDER BY t.created_at DESC
      LIMIT 8`
  );

  return {
    shops: n(row?.shops),
    accounts: n(row?.accounts),
    products: n(row?.products),
    customers: n(row?.customers),
    salesCount: n(row?.sales_count),
    gmv: n(row?.sales_total),
    collected: n(row?.collected),
    outstandingCredit: n(row?.outstanding_credit),
    shops7d: n(row?.shops_7d),
    shops30d: n(row?.shops_30d),
    shopsThisMonth: n(row?.shops_this_month),
    activeShops30d: n(row?.active_shops_30d),
    shopsWithoutSales: n(row?.shops_without_sales),
    recentTenants: recentRes.rows.map(mapTenant),
  };
}

/* --------------------------------------------------------------- tenants */

interface TenantRow {
  id: string;
  shop_name: string;
  owner_name: string;
  phone: string;
  slug: string | null;
  created_at: string;
  email: string;
  products: string | number;
  customers: string | number;
  sales_count: string | number;
  gmv: string | number;
  last_sale_at: string | null;
}

function mapTenant(row: TenantRow): AdminTenant {
  return {
    id: row.id,
    shop_name: row.shop_name,
    owner_name: row.owner_name,
    email: row.email,
    phone: row.phone,
    slug: row.slug,
    created_at: row.created_at,
    products: n(row.products),
    customers: n(row.customers),
    sales_count: n(row.sales_count),
    gmv: n(row.gmv),
    last_sale_at: row.last_sale_at,
  };
}

export async function listAdminTenants(opts: { search?: string; limit?: number } = {}): Promise<AdminTenant[]> {
  const db = await getDb();
  const search = (opts.search ?? '').trim().toLowerCase();
  const pattern = `%${search}%`;
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 200);

  const res = await db.query<TenantRow>(
    `SELECT ${TENANT_METRICS}, t.id, t.shop_name, t.owner_name, t.phone, t.slug, t.created_at, u.email
       FROM tenants t
       JOIN auth_users u ON u.id = t.owner_user_id
      WHERE $1 = ''
         OR LOWER(t.shop_name) LIKE $2
         OR LOWER(t.owner_name) LIKE $2
         OR LOWER(u.email) LIKE $2
      ORDER BY t.created_at DESC
      LIMIT $3`,
    [search, pattern, limit]
  );
  return res.rows.map(mapTenant);
}

export async function getAdminTenant(id: string): Promise<AdminTenantDetail> {
  const db = await getDb();
  const res = await db.query<TenantRow & { outstanding_credit: string | number; sales_30d: string | number }>(
    `SELECT ${TENANT_METRICS},
       (SELECT COALESCE((SELECT SUM(s.total_amount) FROM sales s WHERE s.tenant_id = t.id AND s.customer_id IS NOT NULL), 0)
              - COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.tenant_id = t.id AND p.customer_id IS NOT NULL), 0)
        ) AS outstanding_credit,
       (SELECT COUNT(*) FROM sales s WHERE s.tenant_id = t.id AND s.created_at >= NOW() - INTERVAL '30 days') AS sales_30d,
       t.id, t.shop_name, t.owner_name, t.phone, t.slug, t.created_at, u.email
       FROM tenants t
       JOIN auth_users u ON u.id = t.owner_user_id
      WHERE t.id = $1`,
    [id]
  );
  const row = res.rows[0];
  if (!row) throw new ServiceError(404, 'TENANT_NOT_FOUND', 'Magasin introuvable.');
  return { ...mapTenant(row), outstanding_credit: n(row.outstanding_credit), sales_30d: n(row.sales_30d) };
}
