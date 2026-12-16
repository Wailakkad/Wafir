import crypto from 'crypto';
import { getDb, withTransaction, type DbExecutor, type Queryable } from '../db/client.ts';
import { hashPassword, verifyPassword } from '../security/auth.ts';
import type {
  Category,
  Customer,
  DashboardData,
  Debtor,
  Payment,
  Product,
  PublicCatalog,
  Sale,
  SaleItem,
  StockMovement,
} from '../../src/shared/types.ts';

export class ServiceError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/* ------------------------------------------------------------------ money */

export function toCents(value: number | string): number {
  return Math.round(Number(value) * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}

/* ------------------------------------------------------- casablanca dates */

function tzOffsetMs(tz: string, date: Date): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = dtf.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(map.hour) % 24,
    Number(map.minute),
    Number(map.second)
  );
  return asUtc - date.getTime();
}

/** UTC boundaries [start, end) of "today" in Africa/Casablanca. */
export function casablancaDayRange(now = new Date()): { startIso: string; endIso: string } {
  const dayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(now);
  const naive = new Date(`${dayStr}T00:00:00Z`);
  const offset = tzOffsetMs('Africa/Casablanca', naive);
  const start = new Date(naive.getTime() - offset);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

export function casablancaDateStamp(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' })
    .format(now)
    .replace(/-/g, '');
}

/** Convert a YYYY-MM-DD calendar date to the UTC instant of its Casablanca midnight. */
export function casablancaDateToUtc(dateStr: string): Date {
  const naive = new Date(`${dateStr}T00:00:00Z`);
  const offset = tzOffsetMs('Africa/Casablanca', naive);
  return new Date(naive.getTime() - offset);
}

/* ------------------------------------------------------------------ rows */

interface ProductRow {
  id: string;
  tenant_id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  piece_price: string | number;
  pieces_per_carton: number | null;
  carton_price: string | number | null;
  stock_pieces: number;
  low_stock_threshold: number;
  category_id: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

interface SaleRow {
  id: string;
  tenant_id: string;
  sale_number: string;
  customer_id: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  total_amount: string | number;
  amount_received: string | number;
  status: 'completed';
  created_by: string;
  created_at: string;
}

interface SaleItemRow {
  id: string;
  tenant_id: string;
  sale_id: string;
  product_id: string;
  product_name: string;
  selling_unit: 'piece' | 'carton';
  quantity: number;
  pieces_per_unit: number;
  unit_price: string | number;
  line_total: string | number;
  pieces_deducted: number;
  created_at: string;
}

interface PaymentRow {
  id: string;
  tenant_id: string;
  customer_id: string | null;
  customer_name?: string | null;
  sale_id: string | null;
  amount: string | number;
  type: 'checkout' | 'account_payment';
  method: 'cash';
  note: string;
  created_at: string;
}

interface CustomerRow {
  id: string;
  tenant_id: string;
  name: string;
  phone: string | null;
  created_at: string;
  updated_at: string;
  balance?: string | number;
}

interface MovementRow {
  id: string;
  tenant_id: string;
  product_id: string;
  product_name?: string;
  movement_type: 'initial' | 'restock' | 'sale' | 'correction';
  quantity_delta: number;
  stock_after: number;
  sale_id: string | null;
  note: string;
  created_at: string;
}

export function mapProduct(r: ProductRow): Product {
  return {
    ...r,
    piece_price: Number(r.piece_price),
    carton_price: r.carton_price == null ? null : Number(r.carton_price),
  };
}

export function mapSale(r: SaleRow): Sale {
  return {
    ...r,
    total_amount: Number(r.total_amount),
    amount_received: Number(r.amount_received),
  };
}

export function mapSaleItem(r: SaleItemRow): SaleItem {
  return { ...r, unit_price: Number(r.unit_price), line_total: Number(r.line_total) };
}

export function mapPayment(r: PaymentRow): Payment {
  return { ...r, amount: Number(r.amount) };
}

export function mapCustomer(r: CustomerRow): Customer {
  const { balance, ...rest } = r;
  return balance === undefined ? { ...rest } : { ...rest, balance: Number(balance) };
}

/* ------------------------------------------------------------------ auth */

export interface RegisterInput {
  ownerName: string;
  shopName: string;
  phone: string;
  email: string;
  password: string;
}

export async function registerTenant(input: RegisterInput): Promise<{ userId: string; tenantId: string }> {
  const userId = crypto.randomUUID();
  const tenantId = crypto.randomUUID();

  try {
    await withTransaction(async (tx) => {
      await tx.query(
        `INSERT INTO auth_users (id, email, password_hash, full_name) VALUES ($1, $2, $3, $4)`,
        [userId, input.email, hashPassword(input.password), input.ownerName]
      );
      await tx.query(
        `INSERT INTO tenants (id, owner_user_id, shop_name, owner_name, phone) VALUES ($1, $2, $3, $4, $5)`,
        [tenantId, userId, input.shopName, input.ownerName, input.phone]
      );
    });
  } catch (err) {
    if (err instanceof Error && /idx_auth_users_email_lower|duplicate key/i.test(err.message)) {
      throw new ServiceError(409, 'EMAIL_TAKEN', 'Un compte existe déjà avec cet email.');
    }
    throw err;
  }
  return { userId, tenantId };
}

export async function authenticateUser(email: string, password: string) {
  const db = await getDb();
  const res = await db.query<{ id: string; email: string; full_name: string; password_hash: string }>(
    `SELECT id, email, full_name, password_hash FROM auth_users WHERE LOWER(email) = $1`,
    [email.toLowerCase()]
  );
  const user = res.rows[0];
  if (!user || !verifyPassword(password, user.password_hash)) {
    throw new ServiceError(401, 'INVALID_CREDENTIALS', 'Email ou mot de passe incorrect.');
  }
  return { id: user.id, email: user.email, full_name: user.full_name };
}

/* --------------------------------------------------------------- balance */

export async function computeBalanceCents(db: Queryable, tenantId: string, customerId: string): Promise<number> {
  const res = await db.query<{ balance: string | number }>(
    `SELECT
       COALESCE((SELECT SUM(total_amount) FROM sales WHERE tenant_id = $1 AND customer_id = $2), 0)
       - COALESCE((SELECT SUM(amount) FROM payments WHERE tenant_id = $1 AND customer_id = $2), 0)
       AS balance`,
    [tenantId, customerId]
  );
  return toCents(res.rows[0]?.balance ?? 0);
}

/* -------------------------------------------------------------- products */

export interface ProductCreateInput {
  name: string;
  piece_price: number;
  pieces_per_carton?: number | null;
  carton_price?: number | null;
  low_stock_threshold: number;
  image_url?: string | null;
  description?: string | null;
  category_id?: string | null;
  initial_cartons: number;
  initial_pieces: number;
}

export async function createProduct(tenantId: string, userId: string, input: ProductCreateInput): Promise<Product> {
  const ppc = input.pieces_per_carton ?? null;
  const initialPieces =
    input.initial_pieces + (input.initial_cartons > 0 ? input.initial_cartons * (ppc ?? 0) : 0);
  const id = crypto.randomUUID();

  return withTransaction(async (tx) => {
    const categoryId = await resolveCategoryId(tx, tenantId, input.category_id ?? null);
    const res = await tx.query<ProductRow>(
      `INSERT INTO products (id, tenant_id, name, description, category_id, image_url, piece_price, pieces_per_carton, carton_price, stock_pieces, low_stock_threshold)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        id,
        tenantId,
        input.name,
        input.description ?? null,
        categoryId,
        input.image_url ?? null,
        fromCents(toCents(input.piece_price)),
        ppc,
        input.carton_price != null ? fromCents(toCents(input.carton_price)) : null,
        initialPieces,
        input.low_stock_threshold,
      ]
    );
    const product = mapProduct(res.rows[0]);

    if (initialPieces > 0) {
      await tx.query(
        `INSERT INTO stock_movements (id, tenant_id, product_id, movement_type, quantity_delta, stock_after, note, created_by)
         VALUES ($1, $2, $3, 'initial', $4, $4, '', $5)`,
        [crypto.randomUUID(), tenantId, id, initialPieces, userId]
      );
    }
    return product;
  });
}

export interface ProductUpdateInput {
  name: string;
  piece_price: number;
  pieces_per_carton?: number | null;
  carton_price?: number | null;
  low_stock_threshold: number;
  image_url?: string | null;
  description?: string | null;
  category_id?: string | null;
}

export async function updateProduct(
  tenantId: string,
  productId: string,
  input: ProductUpdateInput
): Promise<Product> {
  const db = await getDb();
  const categoryId = await resolveCategoryId(db, tenantId, input.category_id ?? null);
  const res = await db.query<ProductRow>(
    `UPDATE products SET
       name = $3,
       piece_price = $4,
       pieces_per_carton = $5,
       carton_price = $6,
       low_stock_threshold = $7,
       image_url = $8,
       description = $9,
       category_id = $10,
       updated_at = NOW()
     WHERE tenant_id = $1 AND id = $2
     RETURNING *`,
    [
      tenantId,
      productId,
      input.name,
      fromCents(toCents(input.piece_price)),
      input.pieces_per_carton ?? null,
      input.carton_price != null ? fromCents(toCents(input.carton_price)) : null,
      input.low_stock_threshold,
      input.image_url ?? null,
      input.description ?? null,
      categoryId,
    ]
  );
  if (!res.rows[0]) throw new ServiceError(404, 'PRODUCT_NOT_FOUND', 'Produit introuvable.');
  return mapProduct(res.rows[0]);
}

export async function setProductArchived(
  tenantId: string,
  productId: string,
  isArchived: boolean
): Promise<Product> {
  const res = await (await getDb()).query<ProductRow>(
    `UPDATE products SET is_archived = $3, updated_at = NOW() WHERE tenant_id = $1 AND id = $2 RETURNING *`,
    [tenantId, productId, isArchived]
  );
  if (!res.rows[0]) throw new ServiceError(404, 'PRODUCT_NOT_FOUND', 'Produit introuvable.');
  return mapProduct(res.rows[0]);
}

export async function listProducts(
  tenantId: string,
  opts: { search?: string; includeArchived?: boolean; categoryId?: string; all?: boolean } = {}
): Promise<Product[]> {
  const params: unknown[] = [tenantId];
  let sql = `SELECT * FROM products WHERE tenant_id = $1`;
  if (!opts.includeArchived && !opts.all) sql += ` AND is_archived = FALSE`;
  if (opts.search) {
    params.push(`%${opts.search}%`);
    sql += ` AND name ILIKE $${params.length}`;
  }
  if (opts.categoryId === 'none') {
    sql += ` AND category_id IS NULL`;
  } else if (opts.categoryId) {
    params.push(opts.categoryId);
    sql += ` AND category_id = $${params.length}`;
  }
  sql += ` ORDER BY is_archived, name`;
  const res = await (await getDb()).query<ProductRow>(sql, params);
  return res.rows.map(mapProduct);
}

/* ------------------------------------------------------------ categories */

export interface CategoryRow {
  id: string;
  tenant_id: string;
  name: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export async function listCategories(tenantId: string): Promise<Category[]> {
  const res = await (await getDb()).query<CategoryRow>(
    `SELECT * FROM categories WHERE tenant_id = $1 ORDER BY sort_order, name`,
    [tenantId]
  );
  return res.rows;
}

export async function createCategory(tenantId: string, name: string): Promise<Category> {
  try {
    const res = await (await getDb()).query<CategoryRow>(
      `INSERT INTO categories (id, tenant_id, name, sort_order)
       SELECT $1, $2, $3, COALESCE(MAX(sort_order), 0) + 1 FROM categories WHERE tenant_id = $2
       RETURNING *`,
      [crypto.randomUUID(), tenantId, name]
    );
    return res.rows[0];
  } catch (err) {
    if (err instanceof Error && /duplicate key|idx_categories_tenant_name/i.test(err.message)) {
      throw new ServiceError(409, 'CATEGORY_EXISTS', 'Une catégorie portant ce nom existe déjà.');
    }
    throw err;
  }
}

export async function updateCategory(tenantId: string, categoryId: string, name: string): Promise<Category> {
  try {
    const res = await (await getDb()).query<CategoryRow>(
      `UPDATE categories SET name = $3, updated_at = NOW() WHERE tenant_id = $1 AND id = $2 RETURNING *`,
      [tenantId, categoryId, name]
    );
    if (!res.rows[0]) throw new ServiceError(404, 'CATEGORY_NOT_FOUND', 'Catégorie introuvable.');
    return res.rows[0];
  } catch (err) {
    if (err instanceof Error && /duplicate key|idx_categories_tenant_name/i.test(err.message)) {
      throw new ServiceError(409, 'CATEGORY_EXISTS', 'Une catégorie portant ce nom existe déjà.');
    }
    throw err;
  }
}

export async function deleteCategory(tenantId: string, categoryId: string): Promise<void> {
  await withTransaction(async (tx) => {
    const found = await tx.query<{ id: string }>(
      `SELECT id FROM categories WHERE tenant_id = $1 AND id = $2`,
      [tenantId, categoryId]
    );
    if (!found.rows[0]) throw new ServiceError(404, 'CATEGORY_NOT_FOUND', 'Catégorie introuvable.');
    // Uncategorise first: the composite FK rejects the delete while products still reference it.
    await tx.query(
      `UPDATE products SET category_id = NULL, updated_at = NOW()
       WHERE tenant_id = $1 AND category_id = $2`,
      [tenantId, categoryId]
    );
    await tx.query(`DELETE FROM categories WHERE tenant_id = $1 AND id = $2`, [tenantId, categoryId]);
  });
}

async function resolveCategoryId(db: Queryable, tenantId: string, categoryId: string | null): Promise<string | null> {
  if (!categoryId) return null;
  const res = await db.query<{ id: string }>(
    `SELECT id FROM categories WHERE tenant_id = $1 AND id = $2`,
    [tenantId, categoryId]
  );
  if (!res.rows[0]) throw new ServiceError(404, 'CATEGORY_NOT_FOUND', 'Catégorie introuvable.');
  return res.rows[0].id;
}

/* ----------------------------------------------------------------- stock */

export interface RestockInput {
  product_id: string;
  cartons: number;
  pieces: number;
  note: string;
}

export interface CorrectionInput {
  product_id: string;
  counted_cartons: number;
  counted_pieces: number;
  note: string;
}

async function lockProduct(tx: DbExecutor, tenantId: string, productId: string): Promise<ProductRow> {
  const res = await tx.query<ProductRow>(
    `SELECT * FROM products WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
    [tenantId, productId]
  );
  if (!res.rows[0]) throw new ServiceError(404, 'PRODUCT_NOT_FOUND', 'Produit introuvable.');
  return res.rows[0];
}

function cartonPieces(product: ProductRow, cartons: number): number {
  if (cartons > 0 && !product.pieces_per_carton) {
    throw new ServiceError(400, 'PRODUCT_NOT_SOLD_BY_CARTON', 'Ce produit ne se vend pas en carton.');
  }
  return cartons * (product.pieces_per_carton ?? 0);
}

export async function restockProduct(
  tenantId: string,
  userId: string,
  input: RestockInput
): Promise<{ product: Product; movement: StockMovement }> {
  return withTransaction(async (tx) => {
    const product = await lockProduct(tx, tenantId, input.product_id);
    const cartonAdd = cartonPieces(product, input.cartons);
    const delta = cartonAdd + input.pieces;
    if (delta <= 0) {
      throw new ServiceError(400, 'RESTOCK_EMPTY', 'Ajoutez au moins une pièce ou un carton.');
    }
    const updated = await tx.query<ProductRow>(
      `UPDATE products SET stock_pieces = stock_pieces + $3, updated_at = NOW()
       WHERE tenant_id = $1 AND id = $2 RETURNING *`,
      [tenantId, input.product_id, delta]
    );
    const after = updated.rows[0];
    const mv = await tx.query<MovementRow>(
      `INSERT INTO stock_movements (id, tenant_id, product_id, movement_type, quantity_delta, stock_after, note, created_by)
       VALUES ($1, $2, $3, 'restock', $4, $5, $6, $7) RETURNING *`,
      [crypto.randomUUID(), tenantId, input.product_id, delta, after.stock_pieces, input.note, userId]
    );
    return { product: mapProduct(after), movement: mv.rows[0] };
  });
}

export async function correctProductStock(
  tenantId: string,
  userId: string,
  input: CorrectionInput
): Promise<{ product: Product; movement: StockMovement }> {
  return withTransaction(async (tx) => {
    const product = await lockProduct(tx, tenantId, input.product_id);
    const countedCartonPieces = cartonPieces(product, input.counted_cartons);
    const counted = countedCartonPieces + input.counted_pieces;
    const delta = counted - product.stock_pieces;
    if (delta === 0) {
      throw new ServiceError(400, 'STOCK_UNCHANGED', 'Le comptage est identique au stock actuel.');
    }
    const updated = await tx.query<ProductRow>(
      `UPDATE products SET stock_pieces = $3, updated_at = NOW()
       WHERE tenant_id = $1 AND id = $2 RETURNING *`,
      [tenantId, input.product_id, counted]
    );
    const after = updated.rows[0];
    const mv = await tx.query<MovementRow>(
      `INSERT INTO stock_movements (id, tenant_id, product_id, movement_type, quantity_delta, stock_after, note, created_by)
       VALUES ($1, $2, $3, 'correction', $4, $5, $6, $7) RETURNING *`,
      [crypto.randomUUID(), tenantId, input.product_id, delta, counted, input.note, userId]
    );
    return { product: mapProduct(after), movement: mv.rows[0] };
  });
}

export async function listStockMovements(
  tenantId: string,
  opts: { productId?: string; limit?: number } = {}
): Promise<StockMovement[]> {
  const params: unknown[] = [tenantId];
  let sql = `SELECT m.*, p.name AS product_name
             FROM stock_movements m
             JOIN products p ON p.id = m.product_id AND p.tenant_id = m.tenant_id
             WHERE m.tenant_id = $1`;
  if (opts.productId) {
    params.push(opts.productId);
    sql += ` AND m.product_id = $${params.length}`;
  }
  sql += ` ORDER BY m.created_at DESC LIMIT ${Math.min(opts.limit ?? 50, 200)}`;
  const res = await (await getDb()).query<MovementRow>(sql, params);
  return res.rows;
}

/* ------------------------------------------------------------------ sales */

export interface CheckoutItemInput {
  product_id: string;
  unit: 'piece' | 'carton';
  quantity: number;
}

export interface CheckoutInput {
  tenantId: string;
  userId: string;
  customer_id: string | null;
  items: CheckoutItemInput[];
  amount_received: number;
  idempotency_key: string;
}

export interface CheckoutResult {
  sale: Sale;
  items: SaleItem[];
  customerBalance: number | null;
  deduplicated: boolean;
}

async function loadSaleBundle(db: Queryable, tenantId: string, saleId: string): Promise<CheckoutResult> {
  const saleRes = await db.query<SaleRow>(
    `SELECT s.*, c.name AS customer_name, c.phone AS customer_phone
     FROM sales s LEFT JOIN customers c ON c.id = s.customer_id AND c.tenant_id = s.tenant_id
     WHERE s.tenant_id = $1 AND s.id = $2`,
    [tenantId, saleId]
  );
  const sale = mapSale(saleRes.rows[0]);
  const itemsRes = await db.query<SaleItemRow>(
    `SELECT * FROM sale_items WHERE tenant_id = $1 AND sale_id = $2 ORDER BY created_at, id`,
    [tenantId, saleId]
  );
  let customerBalance: number | null = null;
  if (sale.customer_id) {
    customerBalance = fromCents(await computeBalanceCents(db, tenantId, sale.customer_id));
  }
  return {
    sale,
    items: itemsRes.rows.map(mapSaleItem),
    customerBalance,
    deduplicated: false,
  };
}

export async function checkoutSale(input: CheckoutInput): Promise<CheckoutResult> {
  const { tenantId, userId, customer_id, items, amount_received, idempotency_key } = input;

  const result = await withTransaction(async (tx) => {
    const pre = await tx.query<{ id: string }>(
      `SELECT id FROM sales WHERE tenant_id = $1 AND idempotency_key = $2`,
      [tenantId, idempotency_key]
    );
    if (pre.rows[0]) {
      const bundle = await loadSaleBundle(tx, tenantId, pre.rows[0].id);
      bundle.deduplicated = true;
      return bundle;
    }

    await tx.query(`SELECT id FROM tenants WHERE id = $1 FOR UPDATE`, [tenantId]);

    const recheck = await tx.query<{ id: string }>(
      `SELECT id FROM sales WHERE tenant_id = $1 AND idempotency_key = $2`,
      [tenantId, idempotency_key]
    );
    if (recheck.rows[0]) {
      const bundle = await loadSaleBundle(tx, tenantId, recheck.rows[0].id);
      bundle.deduplicated = true;
      return bundle;
    }

    const productIds = [...new Set(items.map((i) => i.product_id))];
    const prodRes = await tx.query<ProductRow>(
      `SELECT * FROM products WHERE tenant_id = $1 AND id = ANY($2::uuid[]) ORDER BY id FOR UPDATE`,
      [tenantId, productIds]
    );
    const productMap = new Map(prodRes.rows.map((p) => [p.id, p]));

    interface Line {
      product: ProductRow;
      unit: 'piece' | 'carton';
      quantity: number;
      piecesPerUnit: number;
      unitPriceCents: number;
      lineTotalCents: number;
      piecesDeducted: number;
    }
    const lines: Line[] = [];
    const requestedDeduct = new Map<string, number>();

    for (const item of items) {
      const product = productMap.get(item.product_id);
      if (!product) {
        throw new ServiceError(404, 'PRODUCT_NOT_FOUND', 'Produit introuvable.');
      }
      if (product.is_archived) {
        throw new ServiceError(409, 'PRODUCT_ARCHIVED', `« ${product.name} » est archivé.`);
      }
      let unitPriceCents: number;
      let piecesPerUnit: number;
      if (item.unit === 'carton') {
        if (!product.pieces_per_carton || product.carton_price == null) {
          throw new ServiceError(400, 'PRODUCT_NOT_SOLD_BY_CARTON', `« ${product.name} » ne se vend pas en carton.`);
        }
        unitPriceCents = toCents(product.carton_price);
        piecesPerUnit = product.pieces_per_carton;
      } else {
        unitPriceCents = toCents(product.piece_price);
        piecesPerUnit = 1;
      }
      const piecesDeducted = item.quantity * piecesPerUnit;
      const lineTotalCents = item.quantity * unitPriceCents;
      requestedDeduct.set(product.id, (requestedDeduct.get(product.id) ?? 0) + piecesDeducted);
      lines.push({ product, unit: item.unit, quantity: item.quantity, piecesPerUnit, unitPriceCents, lineTotalCents, piecesDeducted });
    }

    for (const [pid, deduct] of requestedDeduct) {
      const product = productMap.get(pid)!;
      if (product.stock_pieces < deduct) {
        throw new ServiceError(
          409,
          'INSUFFICIENT_STOCK',
          `Stock insuffisant pour « ${product.name} » : ${product.stock_pieces} pièce(s) disponible(s).`
        );
      }
    }

    const totalCents = lines.reduce((sum, l) => sum + l.lineTotalCents, 0);
    const receivedCents = toCents(amount_received);

    let customerName: string | null = null;
    let customerBalanceCents: number | null = null;

    if (customer_id) {
      const custRes = await tx.query<CustomerRow>(
        `SELECT * FROM customers WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
        [tenantId, customer_id]
      );
      if (!custRes.rows[0]) throw new ServiceError(404, 'CUSTOMER_NOT_FOUND', 'Client introuvable.');
      customerName = custRes.rows[0].name;
      customerBalanceCents = await computeBalanceCents(tx, tenantId, customer_id);
      const maxCents = customerBalanceCents + totalCents;
      if (receivedCents > maxCents) {
        throw new ServiceError(
          409,
          'PAYMENT_EXCEEDS_BALANCE',
          `Le montant reçu dépasse le solde possible (${fromCents(maxCents)} DH).`
        );
      }
      customerBalanceCents = customerBalanceCents + totalCents - receivedCents;
    } else {
      if (receivedCents !== totalCents) {
        throw new ServiceError(
          400,
          'WALK_IN_FULL_PAYMENT',
          'Le client sans compte doit payer la totalité de la vente.'
        );
      }
    }

    const countRes = await tx.query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM sales WHERE tenant_id = $1`,
      [tenantId]
    );
    const saleNumber = `V-${casablancaDateStamp()}-${String(countRes.rows[0].n + 1).padStart(4, '0')}`;
    const saleId = crypto.randomUUID();

    await tx.query(
      `INSERT INTO sales (id, tenant_id, sale_number, customer_id, total_amount, amount_received, status, idempotency_key, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, 'completed', $7, $8)`,
      [
        saleId,
        tenantId,
        saleNumber,
        customer_id,
        fromCents(totalCents),
        fromCents(receivedCents),
        idempotency_key,
        userId,
      ]
    );

    for (const line of lines) {
      await tx.query(
        `INSERT INTO sale_items (id, tenant_id, sale_id, product_id, product_name, selling_unit, quantity, pieces_per_unit, unit_price, line_total, pieces_deducted)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          crypto.randomUUID(),
          tenantId,
          saleId,
          line.product.id,
          line.product.name,
          line.unit,
          line.quantity,
          line.piecesPerUnit,
          fromCents(line.unitPriceCents),
          fromCents(line.lineTotalCents),
          line.piecesDeducted,
        ]
      );
    }

    for (const [pid, deduct] of requestedDeduct) {
      const product = productMap.get(pid)!;
      const stockAfter = product.stock_pieces - deduct;
      await tx.query(
        `UPDATE products SET stock_pieces = $3, updated_at = NOW() WHERE tenant_id = $1 AND id = $2`,
        [tenantId, pid, stockAfter]
      );
      await tx.query(
        `INSERT INTO stock_movements (id, tenant_id, product_id, movement_type, quantity_delta, stock_after, sale_id, note, created_by)
         VALUES ($1, $2, $3, 'sale', $4, $5, $6, '', $7)`,
        [crypto.randomUUID(), tenantId, pid, -deduct, stockAfter, saleId, userId]
      );
    }

    if (receivedCents > 0) {
      await tx.query(
        `INSERT INTO payments (id, tenant_id, customer_id, sale_id, amount, type, method, note, created_by)
         VALUES ($1, $2, $3, $4, $5, 'checkout', 'cash', '', $6)`,
        [crypto.randomUUID(), tenantId, customer_id, saleId, fromCents(receivedCents), userId]
      );
    }

    const bundle = await loadSaleBundle(tx, tenantId, saleId);
    void customerName;
    return bundle;
  });

  return result;
}

export async function listSales(
  tenantId: string,
  opts: { search?: string; from?: string; to?: string; limit?: number } = {}
): Promise<Sale[]> {
  const params: unknown[] = [tenantId];
  let sql = `SELECT s.*, c.name AS customer_name
             FROM sales s LEFT JOIN customers c ON c.id = s.customer_id AND c.tenant_id = s.tenant_id
             WHERE s.tenant_id = $1`;
  if (opts.search) {
    params.push(`%${opts.search}%`);
    sql += ` AND (s.sale_number ILIKE $${params.length} OR c.name ILIKE $${params.length})`;
  }
  if (opts.from) {
    params.push(casablancaDateToUtc(opts.from).toISOString());
    sql += ` AND s.created_at >= $${params.length}`;
  }
  if (opts.to) {
    const end = casablancaDateToUtc(opts.to);
    const endNext = new Date(end.getTime() + 24 * 60 * 60 * 1000);
    params.push(endNext.toISOString());
    sql += ` AND s.created_at < $${params.length}`;
  }
  sql += ` ORDER BY s.created_at DESC LIMIT ${Math.min(opts.limit ?? 100, 500)}`;
  const res = await (await getDb()).query<SaleRow>(sql, params);
  return res.rows.map(mapSale);
}

export async function getSaleDetail(tenantId: string, saleId: string): Promise<CheckoutResult> {
  const db = await getDb();
  const exists = await db.query<{ id: string }>(`SELECT id FROM sales WHERE tenant_id = $1 AND id = $2`, [
    tenantId,
    saleId,
  ]);
  if (!exists.rows[0]) throw new ServiceError(404, 'SALE_NOT_FOUND', 'Vente introuvable.');
  return loadSaleBundle(db, tenantId, saleId);
}

/* -------------------------------------------------------------- customers */

export interface CustomerCreateInput {
  name: string;
  phone?: string | null;
}

export async function createCustomer(tenantId: string, input: CustomerCreateInput): Promise<Customer> {
  const res = await (await getDb()).query<CustomerRow>(
    `INSERT INTO customers (id, tenant_id, name, phone) VALUES ($1, $2, $3, $4) RETURNING *`,
    [crypto.randomUUID(), tenantId, input.name, input.phone || null]
  );
  return mapCustomer(res.rows[0]);
}

export async function listCustomers(tenantId: string, opts: { search?: string } = {}): Promise<Customer[]> {
  const params: unknown[] = [tenantId];
  let sql = `SELECT c.*,
       COALESCE(s.total, 0) - COALESCE(p.total, 0) AS balance
     FROM customers c
     LEFT JOIN (
       SELECT customer_id, SUM(total_amount) AS total FROM sales WHERE tenant_id = $1 GROUP BY customer_id
     ) s ON s.customer_id = c.id
     LEFT JOIN (
       SELECT customer_id, SUM(amount) AS total FROM payments WHERE tenant_id = $1 AND customer_id IS NOT NULL GROUP BY customer_id
     ) p ON p.customer_id = c.id
     WHERE c.tenant_id = $1`;
  if (opts.search) {
    params.push(`%${opts.search}%`);
    sql += ` AND (c.name ILIKE $${params.length} OR c.phone ILIKE $${params.length})`;
  }
  sql += ` ORDER BY c.name`;
  const res = await (await getDb()).query<CustomerRow>(sql, params);
  return res.rows.map(mapCustomer);
}

export interface CustomerDetail {
  customer: Customer;
  balance: number;
  sales: Sale[];
  payments: Payment[];
  statement: Array<{
    at: string;
    type: 'sale' | 'payment';
    label: string;
    amount: number;
    balance_after: number;
  }>;
}

export async function getCustomerDetail(tenantId: string, customerId: string): Promise<CustomerDetail> {
  const db = await getDb();
  const custRes = await db.query<CustomerRow>(`SELECT * FROM customers WHERE tenant_id = $1 AND id = $2`, [
    tenantId,
    customerId,
  ]);
  if (!custRes.rows[0]) throw new ServiceError(404, 'CUSTOMER_NOT_FOUND', 'Client introuvable.');

  const salesRes = await db.query<SaleRow>(
    `SELECT s.*, c.name AS customer_name FROM sales s
     JOIN customers c ON c.id = s.customer_id AND c.tenant_id = s.tenant_id
     WHERE s.tenant_id = $1 AND s.customer_id = $2 ORDER BY s.created_at DESC`,
    [tenantId, customerId]
  );
  const payRes = await db.query<PaymentRow>(
    `SELECT p.*, c.name AS customer_name FROM payments p
     JOIN customers c ON c.id = p.customer_id AND c.tenant_id = p.tenant_id
     WHERE p.tenant_id = $1 AND p.customer_id = $2 ORDER BY p.created_at DESC`,
    [tenantId, customerId]
  );

  const balanceCents = await computeBalanceCents(db, tenantId, customerId);

  const entries = [
    ...salesRes.rows.map((s) => ({
      at: s.created_at,
      type: 'sale' as const,
      label: s.sale_number,
      cents: toCents(s.total_amount),
    })),
    ...payRes.rows.map((p) => ({
      at: p.created_at,
      type: 'payment' as const,
      label: p.type === 'checkout' ? `Vente ${p.sale_id ? '' : ''}`.trim() : 'Encaissement',
      cents: -toCents(p.amount),
    })),
  ].sort((a, b) => {
    if (a.at !== b.at) return a.at < b.at ? -1 : 1;
    if (a.type !== b.type) return a.type === 'sale' ? -1 : 1;
    return 0;
  });

  let running = 0;
  const statement = entries.map((e) => {
    running += e.cents;
    return { at: e.at, type: e.type, label: e.label, amount: fromCents(e.cents), balance_after: fromCents(running) };
  });
  statement.reverse();

  return {
    customer: mapCustomer(custRes.rows[0]),
    balance: fromCents(balanceCents),
    sales: salesRes.rows.map(mapSale),
    payments: payRes.rows.map(mapPayment),
    statement,
  };
}

export async function recordAccountPayment(
  tenantId: string,
  userId: string,
  customerId: string,
  input: { amount: number; note: string; idempotency_key?: string }
): Promise<{ payment: Payment; balanceAfter: number; deduplicated: boolean }> {
  return withTransaction(async (tx) => {
    if (input.idempotency_key) {
      const pre = await tx.query<PaymentRow>(
        `SELECT * FROM payments WHERE tenant_id = $1 AND idempotency_key = $2`,
        [tenantId, input.idempotency_key]
      );
      if (pre.rows[0]) {
        const bal = await computeBalanceCents(tx, tenantId, customerId);
        return { payment: mapPayment(pre.rows[0]), balanceAfter: fromCents(bal), deduplicated: true };
      }
    }

    const custRes = await tx.query<CustomerRow>(
      `SELECT * FROM customers WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
      [tenantId, customerId]
    );
    if (!custRes.rows[0]) throw new ServiceError(404, 'CUSTOMER_NOT_FOUND', 'Client introuvable.');

    const balanceCents = await computeBalanceCents(tx, tenantId, customerId);
    const amountCents = toCents(input.amount);
    if (amountCents > balanceCents) {
      throw new ServiceError(
        409,
        'PAYMENT_EXCEEDS_BALANCE',
        `Le montant dépasse le solde dû (${fromCents(balanceCents)} DH).`
      );
    }

    const res = await tx.query<PaymentRow>(
      `INSERT INTO payments (id, tenant_id, customer_id, sale_id, amount, type, method, note, idempotency_key, created_by)
       VALUES ($1, $2, $3, NULL, $4, 'account_payment', 'cash', $5, $6, $7) RETURNING *`,
      [crypto.randomUUID(), tenantId, customerId, fromCents(amountCents), input.note, input.idempotency_key ?? null, userId]
    );
    return { payment: mapPayment(res.rows[0]), balanceAfter: fromCents(balanceCents - amountCents), deduplicated: false };
  });
}

/* -------------------------------------------------------------- dashboard */

export async function getDashboard(tenantId: string): Promise<DashboardData> {
  const db = await getDb();
  const { startIso, endIso } = casablancaDayRange();

  const hasRes = await db.query<{ exists: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM products WHERE tenant_id = $1 AND is_archived = FALSE) AS exists`,
    [tenantId]
  );

  const salesRes = await db.query<{ total: string | number; n: number }>(
    `SELECT COALESCE(SUM(total_amount), 0) AS total, COUNT(*)::int AS n
     FROM sales WHERE tenant_id = $1 AND created_at >= $2 AND created_at < $3`,
    [tenantId, startIso, endIso]
  );

  const collectedRes = await db.query<{ total: string | number }>(
    `SELECT COALESCE(SUM(amount), 0) AS total
     FROM payments WHERE tenant_id = $1 AND created_at >= $2 AND created_at < $3`,
    [tenantId, startIso, endIso]
  );

  const creditRes = await db.query<{ total: string | number }>(
    `SELECT
       COALESCE((SELECT SUM(total_amount) FROM sales WHERE tenant_id = $1 AND customer_id IS NOT NULL), 0)
       - COALESCE((SELECT SUM(amount) FROM payments WHERE tenant_id = $1 AND customer_id IS NOT NULL), 0)
       AS total`,
    [tenantId]
  );

  const lowRes = await db.query<ProductRow>(
    `SELECT * FROM products
     WHERE tenant_id = $1 AND is_archived = FALSE AND stock_pieces <= low_stock_threshold
     ORDER BY stock_pieces ASC LIMIT 10`,
    [tenantId]
  );

  const recentRes = await db.query<SaleRow>(
    `SELECT s.*, c.name AS customer_name
     FROM sales s LEFT JOIN customers c ON c.id = s.customer_id AND c.tenant_id = s.tenant_id
     WHERE s.tenant_id = $1 ORDER BY s.created_at DESC LIMIT 10`,
    [tenantId]
  );

  return {
    hasProducts: hasRes.rows[0]?.exists ?? false,
    todaySalesTotal: Number(salesRes.rows[0]?.total ?? 0),
    salesCountToday: salesRes.rows[0]?.n ?? 0,
    todayCollected: Number(collectedRes.rows[0]?.total ?? 0),
    outstandingCredit: Number(creditRes.rows[0]?.total ?? 0),
    lowStockProducts: lowRes.rows.map(mapProduct),
    recentSales: recentRes.rows.map(mapSale),
  };
}

/* --------------------------------------------------------------- settings */

export async function getShopSettings(tenantId: string) {
  const db = await getDb();
  const res = await db.query<ShopSettingsRow>(`SELECT * FROM tenants WHERE id = $1`, [tenantId]);
  if (!res.rows[0]) throw new ServiceError(404, 'NO_SHOP', 'Magasin introuvable.');
  const userRes = await db.query<{ email: string }>(`SELECT email FROM auth_users WHERE id = $1`, [
    res.rows[0].owner_user_id,
  ]);
  return { shop: res.rows[0], email: userRes.rows[0]?.email ?? '' };
}

export async function updateShopSettings(
  tenantId: string,
  userId: string,
  input: {
    shop_name: string;
    owner_name: string;
    phone: string;
    default_language: 'fr' | 'ar';
  }
) {
  return withTransaction(async (tx) => {
    const res = await tx.query(
      `UPDATE tenants SET shop_name = $2, owner_name = $3, phone = $4, default_language = $5, updated_at = NOW()
       WHERE id = $1 RETURNING *`,
      [tenantId, input.shop_name, input.owner_name, input.phone, input.default_language]
    );
    await tx.query(`UPDATE auth_users SET full_name = $2, updated_at = NOW() WHERE id = $1`, [
      userId,
      input.owner_name,
    ]);
    return res.rows[0];
  });
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
  const db = await getDb();
  const res = await db.query<{ password_hash: string }>(`SELECT password_hash FROM auth_users WHERE id = $1`, [
    userId,
  ]);
  if (!res.rows[0] || !verifyPassword(currentPassword, res.rows[0].password_hash)) {
    throw new ServiceError(401, 'INVALID_CREDENTIALS', 'Mot de passe actuel incorrect.');
  }
  await db.query(`UPDATE auth_users SET password_hash = $2, updated_at = NOW() WHERE id = $1`, [
    userId,
    hashPassword(newPassword),
  ]);
}

export async function changeEmail(userId: string, email: string, password: string): Promise<string> {
  const db = await getDb();
  const res = await db.query<{ password_hash: string }>(`SELECT password_hash FROM auth_users WHERE id = $1`, [
    userId,
  ]);
  if (!res.rows[0] || !verifyPassword(password, res.rows[0].password_hash)) {
    throw new ServiceError(401, 'INVALID_CREDENTIALS', 'Mot de passe incorrect.');
  }
  try {
    const upd = await db.query<{ email: string }>(
      `UPDATE auth_users SET email = $2, updated_at = NOW() WHERE id = $1 RETURNING email`,
      [userId, email]
    );
    return upd.rows[0].email;
  } catch (err) {
    if (err instanceof Error && /duplicate key|idx_auth_users_email_lower/i.test(err.message)) {
      throw new ServiceError(409, 'EMAIL_TAKEN', 'Un compte existe déjà avec cet email.');
    }
    throw err;
  }
}

/* ------------------------------------------------------- whatsapp / slug */

export function slugifyShop(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
  return base || 'shop';
}

export interface WhatsappSettingsInput {
  whatsapp_number?: string | null;
  whatsapp_ticket_template?: string | null;
  reminder_template?: string | null;
  slug?: string | null;
}

export async function updateShopWhatsapp(
  tenantId: string,
  input: WhatsappSettingsInput
): Promise<ShopSettingsRow> {
  const db = await getDb();
  const current = await db.query<ShopSettingsRow>(`SELECT * FROM tenants WHERE id = $1`, [tenantId]);
  if (!current.rows[0]) throw new ServiceError(404, 'NO_SHOP', 'Magasin introuvable.');

  let slug = input.slug === undefined ? current.rows[0].slug : input.slug || null;
  if (slug) {
    slug = slugifyShop(slug);
    const clash = await db.query<{ id: string }>(
      `SELECT id FROM tenants WHERE slug = $1 AND id <> $2`,
      [slug, tenantId]
    );
    if (clash.rows[0]) slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
  }

  const res = await db.query<ShopSettingsRow>(
    `UPDATE tenants SET
       whatsapp_number = $2,
       whatsapp_ticket_template = $3,
       reminder_template = $4,
       slug = $5,
       updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [
      tenantId,
      input.whatsapp_number === undefined ? current.rows[0].whatsapp_number : input.whatsapp_number || null,
      input.whatsapp_ticket_template === undefined
        ? current.rows[0].whatsapp_ticket_template
        : input.whatsapp_ticket_template || null,
      input.reminder_template === undefined ? current.rows[0].reminder_template : input.reminder_template || null,
      slug,
    ]
  );
  return res.rows[0];
}

export interface ShopSettingsRow {
  id: string;
  owner_user_id: string;
  shop_name: string;
  owner_name: string;
  phone: string;
  default_language: 'fr' | 'ar';
  whatsapp_number: string | null;
  whatsapp_ticket_template: string | null;
  reminder_template: string | null;
  slug: string | null;
  created_at: string;
  updated_at: string;
}

/* ------------------------------------------------------------- reminders */

export async function listDebtors(tenantId: string): Promise<Debtor[]> {
  const res = await (await getDb()).query<{
    id: string;
    name: string;
    phone: string | null;
    balance: string | number;
    last_reminder_at: string | null;
  }>(
    `SELECT c.id, c.name, c.phone,
            COALESCE(s.total, 0) - COALESCE(p.total, 0) AS balance,
            (SELECT MAX(m.created_at) FROM message_logs m
              WHERE m.tenant_id = c.tenant_id AND m.customer_id = c.id AND m.kind = 'reminder'
            ) AS last_reminder_at
     FROM customers c
     LEFT JOIN (
       SELECT customer_id, SUM(total_amount) AS total FROM sales
       WHERE tenant_id = $1 AND customer_id IS NOT NULL GROUP BY customer_id
     ) s ON s.customer_id = c.id
     LEFT JOIN (
       SELECT customer_id, SUM(amount) AS total FROM payments
       WHERE tenant_id = $1 AND customer_id IS NOT NULL GROUP BY customer_id
     ) p ON p.customer_id = c.id
     WHERE c.tenant_id = $1
       AND COALESCE(s.total, 0) - COALESCE(p.total, 0) > 0
     ORDER BY balance DESC, c.name`,
    [tenantId]
  );
  return res.rows.map((r) => ({ ...r, balance: Number(r.balance) }));
}

export interface MessageLogInput {
  kind: 'ticket' | 'reminder';
  phone: string;
  customer_id?: string | null;
  sale_id?: string | null;
}

export async function recordMessageLog(
  tenantId: string,
  userId: string,
  input: MessageLogInput
): Promise<{ id: string; created_at: string }> {
  const res = await (await getDb()).query<{ id: string; created_at: string }>(
    `INSERT INTO message_logs (id, tenant_id, customer_id, sale_id, kind, phone, status, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, 'sent', $7)
     RETURNING id, created_at`,
    [crypto.randomUUID(), tenantId, input.customer_id ?? null, input.sale_id ?? null, input.kind, input.phone, userId]
  );
  return res.rows[0];
}

/* --------------------------------------------------------- public catalog */

export async function getPublicCatalog(slug: string): Promise<PublicCatalog | null> {
  const db = await getDb();
  const shopRes = await db.query<ShopSettingsRow>(
    `SELECT * FROM tenants WHERE LOWER(slug) = LOWER($1)`,
    [slug]
  );
  const shop = shopRes.rows[0];
  if (!shop) return null;

  const catRes = await db.query<{ id: string; name: string }>(
    `SELECT id, name FROM categories WHERE tenant_id = $1 ORDER BY sort_order, name`,
    [shop.id]
  );

  const prodRes = await db.query<{
    id: string;
    name: string;
    description: string | null;
    image_url: string | null;
    piece_price: string | number;
    pieces_per_carton: number | null;
    carton_price: string | number | null;
    stock_pieces: number;
    category_id: string | null;
    category_name: string | null;
  }>(
    `SELECT p.id, p.name, p.description, p.image_url, p.piece_price, p.pieces_per_carton,
            p.carton_price, p.stock_pieces, p.category_id, c.name AS category_name
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id AND c.tenant_id = p.tenant_id
     WHERE p.tenant_id = $1 AND p.is_archived = FALSE
     ORDER BY c.name NULLS LAST, p.name`,
    [shop.id]
  );

  return {
    shop_name: shop.shop_name,
    owner_name: shop.owner_name,
    phone: shop.phone,
    whatsapp_number: shop.whatsapp_number,
    categories: catRes.rows,
    products: prodRes.rows.map((p) => ({
      ...p,
      piece_price: Number(p.piece_price),
      carton_price: p.carton_price == null ? null : Number(p.carton_price),
    })),
  };
}

/* ---------------------------------------------------------------- health */

export async function getDbHealth(): Promise<{ ok: boolean; now: string }> {
  const res = await (await getDb()).query<{ now: string }>(`SELECT NOW()::text AS now`);
  return { ok: true, now: res.rows[0]?.now ?? '' };
}
