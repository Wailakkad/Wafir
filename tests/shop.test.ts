import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'http';
import { PGlite } from '@electric-sql/pglite';
import { closeDb, injectDbForTests, type TestDbHandle } from '../server/db/client.ts';
import { runMigrations } from '../server/db/migrate.ts';
import { createApiApp } from '../server/app.ts';
import { ensurePlatformAdmin, ensurePlatformAdminFromEnv } from '../server/services/adminService.ts';
import { formatStock, stockBreakdown, suggestCartonPrice } from '../src/lib/utils.ts';
import {
  buildReminderMessage,
  buildTicketMessage,
  buildWaLink,
  normalizeWaPhone,
  renderTemplate,
} from '../src/lib/whatsapp.ts';

let server: Server;
let baseUrl: string;
let pglite: PGlite;

async function api(path: string, opts: { method?: string; token?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'TijaraDesk',
  };
  if (opts.token) {
    headers['Authorization'] = `Bearer ${opts.token}`;
  }
  const res = await fetch(`${baseUrl}${path}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, data: json as any };
}

beforeAll(async () => {
  pglite = new PGlite();
  await pglite.waitReady;
  await runMigrations(pglite as unknown as Parameters<typeof runMigrations>[0]);
  injectDbForTests(pglite as unknown as TestDbHandle);

  const app = createApiApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await closeDb();
});

describe('TijaraDesk — acceptance tests', () => {
  let tokenA = '';
  let tokenB = '';
  let p1 = ''; // Huile: 100 pç/carton, carton 400, pièce 5, stock 312
  let p2 = ''; // Sucre: 50 pç/carton, carton 250, pièce 6, stock 200
  let p3 = ''; // Lait: pièce only, stock 5, seuil 20 (stock bas)
  let customerId = '';
  let sale820Id = '';
  let walkInSaleId = '';

  it('1. registration goes straight to an empty shop dashboard (no onboarding)', async () => {
    const res = await api('/api/dashboard');
    expect(res.status).toBe(401);

    const reg = await api('/api/auth/register', {
      method: 'POST',
      body: {
        ownerName: 'Hassan Tazi',
        shopName: 'Grossiste Darb Omar',
        phone: '0661000001',
        email: 'hassan@darbomar.ma',
        password: 'Password123!',
      },
    });
    expect(reg.status).toBe(201);
    expect(reg.data.session.shop).toBeTruthy();
    expect(reg.data.session.shop.shop_name).toBe('Grossiste Darb Omar');
    expect(reg.data.session.shop.owner_name).toBe('Hassan Tazi');
    tokenA = reg.data.token;

    const dash = await api('/api/dashboard', { token: tokenA });
    expect(dash.status).toBe(200);
    expect(dash.data.hasProducts).toBe(false);
    expect(dash.data.salesCountToday).toBe(0);
    expect(dash.data.todaySalesTotal).toBe(0);
    expect(dash.data.lowStockProducts).toEqual([]);
    expect(dash.data.recentSales).toEqual([]);

    const login = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'hassan@darbomar.ma', password: 'Password123!' },
    });
    expect(login.status).toBe(200);
    expect(login.data.session.shop.shop_name).toBe('Grossiste Darb Omar');
  });

  it('2. creates a product with carton configuration — stock math (312 pieces)', async () => {
    const create = await api('/api/products', {
      method: 'POST',
      token: tokenA,
      body: {
        name: 'Huile de table 5L',
        piece_price: 5,
        pieces_per_carton: 100,
        carton_price: 400,
        low_stock_threshold: 10,
        initial_cartons: 3,
        initial_pieces: 12,
      },
    });
    expect(create.status).toBe(201);
    p1 = create.data.product.id;
    expect(create.data.product.stock_pieces).toBe(312);

    const movements = await api('/api/stock/movements', { token: tokenA });
    const initial = movements.data.movements.find((m: any) => m.product_id === p1);
    expect(initial.movement_type).toBe('initial');
    expect(initial.quantity_delta).toBe(312);
    expect(initial.stock_after).toBe(312);
  });

  it('3. sells 2 cartons + 4 pieces — 820 DH, 204 pieces deducted, 108 left', async () => {
    const sale = await api('/api/sales', {
      method: 'POST',
      token: tokenA,
      body: {
        customer_id: null,
        items: [
          { product_id: p1, unit: 'carton', quantity: 2 },
          { product_id: p1, unit: 'piece', quantity: 4 },
        ],
        amount_received: 820,
        idempotency_key: 'sale-820-0001',
      },
    });
    expect(sale.status).toBe(201);
    expect(sale.data.sale.total_amount).toBe(820);
    expect(sale.data.sale.amount_received).toBe(820);
    expect(sale.data.sale.sale_number).toMatch(/^V-\d{8}-\d{4}$/);
    expect(sale.data.customerBalance).toBeNull();

    sale820Id = sale.data.sale.id;

    const prod = await api('/api/products', { token: tokenA });
    const row = prod.data.products.find((x: any) => x.id === p1);
    expect(row.stock_pieces).toBe(108);

    // display: 108 pieces with 100/carton → "1 carton + 8 pièces"
    expect(formatStock(108, 100)).toBe('1 carton + 8 pièces');
    expect(formatStock(312, 100)).toBe('3 cartons + 12 pièces');
    expect(formatStock(5, null)).toBe('5 pièces');

    const dash = await api('/api/dashboard', { token: tokenA });
    expect(dash.data.todaySalesTotal).toBe(820);
    expect(dash.data.salesCountToday).toBe(1);
    expect(dash.data.recentSales[0].sale_number).toBe(sale.data.sale.sale_number);
  });

  it('4. strict multi-tenant isolation between shop A and shop B', async () => {
    const regB = await api('/api/auth/register', {
      method: 'POST',
      body: {
        ownerName: 'Fatima Amrani',
        shopName: 'Grossiste Souss',
        phone: '0661000002',
        email: 'fatima@souss.ma',
        password: 'Password123!',
      },
    });
    expect(regB.status).toBe(201);
    tokenB = regB.data.token;

    const prodB = await api('/api/products', { token: tokenB });
    expect(prodB.data.products).toEqual([]);

    const custB = await api('/api/customers', { token: tokenB });
    expect(custB.data.customers).toEqual([]);

    const dashB = await api('/api/dashboard', { token: tokenB });
    expect(dashB.data.hasProducts).toBe(false);
    expect(dashB.data.recentSales).toEqual([]);

    const editA = await api(`/api/products/${p1}`, {
      method: 'PUT',
      token: tokenB,
      body: { name: 'Hacked', piece_price: 1, low_stock_threshold: 0 },
    });
    expect(editA.status).toBe(404);

    const archiveA = await api(`/api/products/${p1}/archive`, {
      method: 'POST',
      token: tokenB,
      body: { is_archived: true },
    });
    expect(archiveA.status).toBe(404);

    const restockA = await api('/api/stock/restock', {
      method: 'POST',
      token: tokenB,
      body: { product_id: p1, pieces: 999 },
    });
    expect(restockA.status).toBe(404);

    const saleB = await api('/api/sales', {
      method: 'POST',
      token: tokenB,
      body: {
        items: [{ product_id: p1, unit: 'piece', quantity: 1 }],
        amount_received: 5,
        idempotency_key: 'cross-tenant-sale-01',
      },
    });
    expect(saleB.status).toBe(404);

    const saleAFromB = await api(`/api/sales/${sale820Id}`, { token: tokenB });
    expect(saleAFromB.status).toBe(404);
  });

  it('5. walk-in sales must be fully paid', async () => {
    const underpaid = await api('/api/sales', {
      method: 'POST',
      token: tokenA,
      body: {
        customer_id: null,
        items: [{ product_id: p1, unit: 'piece', quantity: 1 }],
        amount_received: 4,
        idempotency_key: 'walkin-underpay-01',
      },
    });
    expect(underpaid.status).toBe(400);
    expect(underpaid.data.error).toBe('WALK_IN_FULL_PAYMENT');

    const exact = await api('/api/sales', {
      method: 'POST',
      token: tokenA,
      body: {
        customer_id: null,
        items: [{ product_id: p1, unit: 'piece', quantity: 1 }],
        amount_received: 5,
        idempotency_key: 'walkin-exact-01',
      },
    });
    expect(exact.status).toBe(201);
    expect(exact.data.sale.total_amount).toBe(5);
    walkInSaleId = exact.data.sale.id;

    const prod = await api('/api/products', { token: tokenA });
    const row = prod.data.products.find((x: any) => x.id === p1);
    expect(row.stock_pieces).toBe(107);
  });

  it('6. customer can make full, partial, or credit purchases', async () => {
    const cust = await api('/api/customers', {
      method: 'POST',
      token: tokenA,
      body: { name: 'Karim Bennani', phone: '0662112233' },
    });
    expect(cust.status).toBe(201);
    customerId = cust.data.customer.id;

    const p2res = await api('/api/products', {
      method: 'POST',
      token: tokenA,
      body: {
        name: 'Sucre en poudre 1kg',
        piece_price: 6,
        pieces_per_carton: 50,
        carton_price: 250,
        low_stock_threshold: 5,
        initial_pieces: 200,
      },
    });
    expect(p2res.status).toBe(201);
    p2 = p2res.data.product.id;
    expect(p2res.data.product.stock_pieces).toBe(200);

    // full payment
    const full = await api('/api/sales', {
      method: 'POST',
      token: tokenA,
      body: {
        customer_id: customerId,
        items: [{ product_id: p2, unit: 'carton', quantity: 1 }],
        amount_received: 250,
        idempotency_key: 'cust-full-01',
      },
    });
    expect(full.status).toBe(201);
    expect(full.data.sale.total_amount).toBe(250);
    expect(full.data.customerBalance).toBe(0);

    // partial payment
    const partial = await api('/api/sales', {
      method: 'POST',
      token: tokenA,
      body: {
        customer_id: customerId,
        items: [{ product_id: p2, unit: 'carton', quantity: 1 }],
        amount_received: 100,
        idempotency_key: 'cust-partial-01',
      },
    });
    expect(partial.status).toBe(201);
    expect(partial.data.customerBalance).toBe(150);

    // credit purchase (nothing received now)
    const credit = await api('/api/sales', {
      method: 'POST',
      token: tokenA,
      body: {
        customer_id: customerId,
        items: [{ product_id: p2, unit: 'piece', quantity: 2 }],
        amount_received: 0,
        idempotency_key: 'cust-credit-01',
      },
    });
    expect(credit.status).toBe(201);
    expect(credit.data.sale.amount_received).toBe(0);
    expect(credit.data.customerBalance).toBe(162);

    const detail = await api(`/api/customers/${customerId}`, { token: tokenA });
    expect(detail.data.balance).toBe(162);
    expect(detail.data.sales.length).toBe(3);
  });

  it('7. customer balance = sales − payments; account payments reduce it', async () => {
    const detail = await api(`/api/customers/${customerId}`, { token: tokenA });
    const salesSum = detail.data.sales.reduce((s: number, x: any) => s + x.total_amount, 0);
    const checkoutPaid = detail.data.payments
      .filter((x: any) => x.type === 'checkout')
      .reduce((s: number, x: any) => s + x.amount, 0);
    expect(salesSum).toBe(512);
    expect(checkoutPaid).toBe(350);
    expect(detail.data.balance).toBe(salesSum - checkoutPaid);

    const pay = await api(`/api/customers/${customerId}/payments`, {
      method: 'POST',
      token: tokenA,
      body: { amount: 62, note: 'Espèces', idempotency_key: 'acct-pay-01' },
    });
    expect(pay.status).toBe(201);
    expect(pay.data.balanceAfter).toBe(100);

    const retry = await api(`/api/customers/${customerId}/payments`, {
      method: 'POST',
      token: tokenA,
      body: { amount: 62, note: 'Espèces', idempotency_key: 'acct-pay-01' },
    });
    expect(retry.status).toBe(200);
    expect(retry.data.deduplicated).toBe(true);

    const after = await api(`/api/customers/${customerId}`, { token: tokenA });
    expect(after.data.balance).toBe(100);
    expect(after.data.statement.length).toBeGreaterThan(0);
    expect(after.data.statement[0].balance_after).toBe(100);
  });

  it('8. a payment can never make the balance negative', async () => {
    const tooMuch = await api(`/api/customers/${customerId}/payments`, {
      method: 'POST',
      token: tokenA,
      body: { amount: 500, idempotency_key: 'acct-pay-too-much' },
    });
    expect(tooMuch.status).toBe(409);
    expect(tooMuch.data.error).toBe('PAYMENT_EXCEEDS_BALANCE');

    const overCheckout = await api('/api/sales', {
      method: 'POST',
      token: tokenA,
      body: {
        customer_id: customerId,
        items: [{ product_id: p2, unit: 'piece', quantity: 1 }],
        amount_received: 200, // max = 100 balance + 6 sale = 106
        idempotency_key: 'cust-over-received-01',
      },
    });
    expect(overCheckout.status).toBe(409);
    expect(overCheckout.data.error).toBe('PAYMENT_EXCEEDS_BALANCE');

    const detail = await api(`/api/customers/${customerId}`, { token: tokenA });
    expect(detail.data.balance).toBe(100);
    expect(detail.data.sales.length).toBe(3);
  });

  it('9. receipt keeps product snapshots when the product is edited', async () => {
    const before = await api(`/api/sales/${sale820Id}`, { token: tokenA });
    expect(before.status).toBe(200);
    const cartonLine = before.data.items.find((i: any) => i.selling_unit === 'carton');
    const pieceLine = before.data.items.find((i: any) => i.selling_unit === 'piece');
    expect(cartonLine.product_name).toBe('Huile de table 5L');
    expect(cartonLine.unit_price).toBe(400);
    expect(pieceLine.unit_price).toBe(5);
    expect(pieceLine.quantity).toBe(4);

    const edit = await api(`/api/products/${p1}`, {
      method: 'PUT',
      token: tokenA,
      body: {
        name: 'Huile premium 5L',
        piece_price: 9,
        pieces_per_carton: 100,
        carton_price: 450,
        low_stock_threshold: 10,
      },
    });
    expect(edit.status).toBe(200);
    expect(edit.data.product.stock_pieces).toBe(107);

    const after = await api(`/api/sales/${sale820Id}`, { token: tokenA });
    expect(after.data.sale.total_amount).toBe(820);
    const cartonAfter = after.data.items.find((i: any) => i.selling_unit === 'carton');
    const pieceAfter = after.data.items.find((i: any) => i.selling_unit === 'piece');
    expect(cartonAfter.product_name).toBe('Huile de table 5L');
    expect(cartonAfter.unit_price).toBe(400);
    expect(pieceAfter.unit_price).toBe(5);
    expect(pieceAfter.product_name).toBe('Huile de table 5L');
  });

  it('10. insufficient stock is rejected atomically — nothing changes', async () => {
    const prodBefore = await api('/api/products', { token: tokenA });
    const stockBefore = prodBefore.data.products.find((x: any) => x.id === p1).stock_pieces;
    const salesBefore = await api('/api/sales', { token: tokenA });
    const salesCountBefore = salesBefore.data.sales.length;
    const custBefore = await api(`/api/customers/${customerId}`, { token: tokenA });
    const paymentsCountBefore = custBefore.data.payments.length;

    const oversell = await api('/api/sales', {
      method: 'POST',
      token: tokenA,
      body: {
        customer_id: null,
        items: [{ product_id: p1, unit: 'carton', quantity: 2 }], // needs 200 pieces, only 107 left
        amount_received: 800,
        idempotency_key: 'oversell-01',
      },
    });
    expect(oversell.status).toBe(409);
    expect(oversell.data.error).toBe('INSUFFICIENT_STOCK');

    const prodAfter = await api('/api/products', { token: tokenA });
    expect(prodAfter.data.products.find((x: any) => x.id === p1).stock_pieces).toBe(stockBefore);

    const salesAfter = await api('/api/sales', { token: tokenA });
    expect(salesAfter.data.sales.length).toBe(salesCountBefore);

    const custAfter = await api(`/api/customers/${customerId}`, { token: tokenA });
    expect(custAfter.data.payments.length).toBe(paymentsCountBefore);
  });

  it('11. stock movements: restock, correction and sale are all recorded', async () => {
    const restock = await api('/api/stock/restock', {
      method: 'POST',
      token: tokenA,
      body: { product_id: p2, cartons: 1, pieces: 0, note: 'Réception fournisseur' },
    });
    expect(restock.status).toBe(200);
    expect(restock.data.product.stock_pieces).toBe(148);
    expect(restock.data.movement.quantity_delta).toBe(50);
    expect(restock.data.movement.stock_after).toBe(148);

    const correction = await api('/api/stock/correction', {
      method: 'POST',
      token: tokenA,
      body: { product_id: p2, counted_cartons: 0, counted_pieces: 140, note: 'Inventaire rayon' },
    });
    expect(correction.status).toBe(200);
    expect(correction.data.product.stock_pieces).toBe(140);
    expect(correction.data.movement.movement_type).toBe('correction');
    expect(correction.data.movement.quantity_delta).toBe(-8);
    expect(correction.data.movement.stock_after).toBe(140);

    const unchanged = await api('/api/stock/correction', {
      method: 'POST',
      token: tokenA,
      body: { product_id: p2, counted_cartons: 0, counted_pieces: 140 },
    });
    expect(unchanged.status).toBe(400);
    expect(unchanged.data.error).toBe('STOCK_UNCHANGED');

    const movements = await api('/api/stock/movements', { token: tokenA });
    const types = new Set(movements.data.movements.map((m: any) => m.movement_type));
    expect(types.has('initial')).toBe(true);
    expect(types.has('sale')).toBe(true);
    expect(types.has('restock')).toBe(true);
    expect(types.has('correction')).toBe(true);

    const p1Sales = movements.data.movements.filter(
      (m: any) => m.product_id === p1 && m.movement_type === 'sale'
    );
    expect(p1Sales.length).toBe(2);
    expect(p1Sales.map((m: any) => m.quantity_delta).sort((a: number, b: number) => a - b)).toEqual([-204, -1]);
    expect(p1Sales.map((m: any) => m.stock_after).sort((a: number, b: number) => a - b)).toEqual([107, 108]);

    const stock = await api('/api/stock', { token: tokenA });
    expect(stock.data.products.find((x: any) => x.id === p2).stock_pieces).toBe(140);
  });

  it('12. low-stock products appear on dashboard and stock page', async () => {
    const p3res = await api('/api/products', {
      method: 'POST',
      token: tokenA,
      body: {
        name: 'Lait en poudre 900g',
        piece_price: 40,
        low_stock_threshold: 20,
        initial_pieces: 5,
      },
    });
    expect(p3res.status).toBe(201);
    p3 = p3res.data.product.id;
    expect(p3res.data.product.pieces_per_carton).toBeNull();
    expect(p3res.data.product.carton_price).toBeNull();

    const dash = await api('/api/dashboard', { token: tokenA });
    expect(dash.data.hasProducts).toBe(true);
    const lowIds = dash.data.lowStockProducts.map((x: any) => x.id);
    expect(lowIds).toContain(p3);
    expect(lowIds).not.toContain(p1);

    const stock = await api('/api/stock', { token: tokenA });
    const p3row = stock.data.products.find((x: any) => x.id === p3);
    expect(p3row.stock_pieces).toBe(5);
    expect(formatStock(p3row.stock_pieces, p3row.pieces_per_carton)).toBe('5 pièces');
  });

  it('13. duplicate checkout with the same idempotency key creates only one sale', async () => {
    const body = {
      customer_id: null,
      items: [{ product_id: p3, unit: 'piece', quantity: 2 }],
      amount_received: 80,
      idempotency_key: 'idem-checkout-0001',
    };

    const first = await api('/api/sales', { method: 'POST', token: tokenA, body });
    expect(first.status).toBe(201);

    const second = await api('/api/sales', { method: 'POST', token: tokenA, body });
    expect(second.status).toBe(200);
    expect(second.data.deduplicated).toBe(true);
    expect(second.data.sale.id).toBe(first.data.sale.id);

    const prod = await api('/api/products', { token: tokenA });
    expect(prod.data.products.find((x: any) => x.id === p3).stock_pieces).toBe(3);

    const sales = await api('/api/sales', { token: tokenA });
    const matches = sales.data.sales.filter((s: any) => s.id === first.data.sale.id);
    expect(matches.length).toBe(1);

    const dash = await api('/api/dashboard', { token: tokenA });
    expect(dash.data.salesCountToday).toBe(6);
    expect(dash.data.todaySalesTotal).toBe(820 + 5 + 250 + 250 + 12 + 80);
  });

  it('14. credit story: 100 on credit → pay 30 → +20 → statement traces every step', async () => {
    // Isolated customer + product (10 DH/piece) so amounts match the story exactly.
    const cust = await api('/api/customers', {
      method: 'POST',
      token: tokenA,
      body: { name: 'Story Client', phone: null },
    });
    expect(cust.status).toBe(201);
    const cid = cust.data.customer.id;

    const prod = await api('/api/products', {
      method: 'POST',
      token: tokenA,
      body: { name: 'Story Product', piece_price: 10, initial_pieces: 12 },
    });
    expect(prod.status).toBe(201);
    const storyProduct = prod.data.product.id;

    // Day 1: client takes 100 DH on credit (10 pieces × 10, nothing paid)
    const s1 = await api('/api/sales', {
      method: 'POST',
      token: tokenA,
      body: {
        customer_id: cid,
        items: [{ product_id: storyProduct, unit: 'piece', quantity: 10 }],
        amount_received: 0,
        idempotency_key: 'story-sale-100',
      },
    });
    expect(s1.status).toBe(201);
    expect(s1.data.customerBalance).toBe(100);

    // Client hands over 30 DH → credit becomes 70
    const pay = await api(`/api/customers/${cid}/payments`, {
      method: 'POST',
      token: tokenA,
      body: { amount: 30, note: 'Espèces', idempotency_key: 'story-pay-30' },
    });
    expect(pay.status).toBe(201);
    expect(pay.data.balanceAfter).toBe(70);

    // Two days later: +20 DH more goods, no money → credit 90
    const s2 = await api('/api/sales', {
      method: 'POST',
      token: tokenA,
      body: {
        customer_id: cid,
        items: [{ product_id: storyProduct, unit: 'piece', quantity: 2 }],
        amount_received: 0,
        idempotency_key: 'story-sale-20',
      },
    });
    expect(s2.status).toBe(201);
    expect(s2.data.customerBalance).toBe(90);

    // Statement (newest first) must show the full trail with running balance
    const detail = await api(`/api/customers/${cid}`, { token: tokenA });
    expect(detail.data.balance).toBe(90);
    const st = detail.data.statement;
    expect(st.length).toBe(3);
    expect(st[0]).toMatchObject({ type: 'sale', amount: 20, balance_after: 90 });
    expect(st[1]).toMatchObject({ type: 'payment', amount: -30, balance_after: 70 });
    expect(st[2]).toMatchObject({ type: 'sale', amount: 100, balance_after: 100 });

    // The customers list carries the same balance the detail page shows
    const list = await api('/api/customers?search=Story', { token: tokenA });
    const row = list.data.customers.find((x: any) => x.id === cid);
    expect(row.balance).toBe(90);
  });

  it('15. WhatsApp settings + shareable public catalog slug', async () => {
    const before = await api('/api/settings', { token: tokenA });
    expect(before.data.shop.whatsapp_number).toBeNull();
    expect(before.data.shop.slug).toBeNull();

    const save = await api('/api/settings/whatsapp', {
      method: 'POST',
      token: tokenA,
      body: {
        whatsapp_number: '0661999888',
        whatsapp_ticket_template: 'Ticket {ticket} : {total} MAD',
        reminder_template: 'Solde {solde} MAD chez {boutique}',
        slug: 'darb-omar',
      },
    });
    expect(save.status).toBe(200);
    expect(save.data.shop.whatsapp_number).toBe('0661999888');
    expect(save.data.shop.whatsapp_ticket_template).toBe('Ticket {ticket} : {total} MAD');
    expect(save.data.shop.slug).toBe('darb-omar');

    // The session returned by /auth/me carries the WhatsApp number too
    const me = await api('/api/auth/me', { token: tokenA });
    expect(me.data.session.shop.whatsapp_number).toBe('0661999888');

    // Public catalog is readable without authentication
    const pub = await api('/api/public/catalog/darb-omar');
    expect(pub.status).toBe(200);
    expect(pub.data.shop_name).toBe('Grossiste Darb Omar');
    expect(pub.data.whatsapp_number).toBe('0661999888');
    expect(pub.data.products.length).toBeGreaterThan(0);
    expect(pub.data.products.every((p: any) => p.piece_price > 0)).toBe(true);

    const missing = await api('/api/public/catalog/does-not-exist');
    expect(missing.status).toBe(404);

    // A second shop cannot steal an existing slug
    const clash = await api('/api/settings/whatsapp', {
      method: 'POST',
      token: tokenB,
      body: { slug: 'darb-omar' },
    });
    expect(clash.status).toBe(200);
    expect(clash.data.shop.slug).not.toBe('darb-omar');
    expect(clash.data.shop.slug.startsWith('darb-omar-')).toBe(true);

    const pubB = await api(`/api/public/catalog/${clash.data.shop.slug}`);
    expect(pubB.data.shop_name).toBe('Grossiste Souss');
    expect(pubB.data.products).toEqual([]);

    // Archived products never appear in the public catalog
    const archived = await api(`/api/products/${p2}/archive`, {
      method: 'POST',
      token: tokenA,
      body: { is_archived: true },
    });
    expect(archived.status).toBe(200);
    const afterArchive = await api('/api/public/catalog/darb-omar');
    expect(afterArchive.data.products.find((p: any) => p.id === p2)).toBeUndefined();
    await api(`/api/products/${p2}/archive`, {
      method: 'POST',
      token: tokenA,
      body: { is_archived: false },
    });
  });

  it('16. categories: CRUD, product assignment, filtering and isolation', async () => {
    const boissons = await api('/api/categories', {
      method: 'POST',
      token: tokenA,
      body: { name: 'Boissons' },
    });
    expect(boissons.status).toBe(201);
    const catId = boissons.data.category.id;

    const epicerie = await api('/api/categories', {
      method: 'POST',
      token: tokenA,
      body: { name: 'Épicerie' },
    });
    expect(epicerie.status).toBe(201);

    // Same name twice in the same shop is rejected (case-insensitive)
    const again = await api('/api/categories', {
      method: 'POST',
      token: tokenA,
      body: { name: 'boissons' },
    });
    expect(again.status).toBe(409);
    expect(again.data.error).toBe('CATEGORY_EXISTS');

    // Shop B sees nothing of A's categories (it may create its own)
    const listB = await api('/api/categories', { token: tokenB });
    expect(listB.data.categories).toEqual([]);

    // Assign Huile to Boissons
    const assign = await api(`/api/products/${p1}`, {
      method: 'PUT',
      token: tokenA,
      body: {
        name: 'Huile premium 5L',
        piece_price: 9,
        pieces_per_carton: 100,
        carton_price: 450,
        low_stock_threshold: 10,
        category_id: catId,
        description: 'Huile de table en bidon 5L',
      },
    });
    expect(assign.status).toBe(200);
    expect(assign.data.product.category_id).toBe(catId);
    expect(assign.data.product.description).toBe('Huile de table en bidon 5L');

    const filtered = await api(`/api/products?category_id=${catId}`, { token: tokenA });
    expect(filtered.data.products.map((p: any) => p.id)).toEqual([p1]);

    const none = await api('/api/products?category_id=none', { token: tokenA });
    expect(none.data.products.map((p: any) => p.id)).not.toContain(p1);

    // A product cannot be attached to another shop's category
    const crossCat = await api('/api/categories', {
      method: 'POST',
      token: tokenB,
      body: { name: 'Cross' },
    });
    const crossAssign = await api(`/api/products/${p1}`, {
      method: 'PUT',
      token: tokenA,
      body: {
        name: 'Huile premium 5L',
        piece_price: 9,
        pieces_per_carton: 100,
        carton_price: 450,
        low_stock_threshold: 10,
        category_id: crossCat.data.category.id,
      },
    });
    expect(crossAssign.status).toBe(404);
    expect(crossAssign.data.error).toBe('CATEGORY_NOT_FOUND');

    // Renaming
    const renamed = await api(`/api/categories/${catId}`, {
      method: 'PATCH',
      token: tokenA,
      body: { name: 'Boissons & Jus' },
    });
    expect(renamed.status).toBe(200);
    expect(renamed.data.category.name).toBe('Boissons & Jus');

    // Deleting the category leaves the product uncategorized (ON DELETE SET NULL)
    const del = await api(`/api/categories/${catId}`, { method: 'DELETE', token: tokenA });
    expect(del.status).toBe(200);
    const after = await api(`/api/products/${p1}`, { method: 'PUT', token: tokenA, body: {
      name: 'Huile premium 5L',
      piece_price: 9,
      pieces_per_carton: 100,
      carton_price: 450,
      low_stock_threshold: 10,
    }});
    expect(after.status).toBe(200);
    expect(after.data.product.category_id).toBeNull();

    const missing = await api(`/api/categories/${catId}`, { method: 'DELETE', token: tokenA });
    expect(missing.status).toBe(404);
  });

  it('17. reminders list only debtors and record sent messages', async () => {
    const zero = await api('/api/customers', {
      method: 'POST',
      token: tokenA,
      body: { name: 'Zero Balance', phone: '0670000000' },
    });
    expect(zero.status).toBe(201);

    const rem = await api('/api/reminders', { token: tokenA });
    expect(rem.status).toBe(200);
    const names = rem.data.debtors.map((d: any) => d.name);
    expect(names).toContain('Karim Bennani');
    expect(names).toContain('Story Client');
    expect(names).not.toContain('Zero Balance');

    const karim = rem.data.debtors.find((d: any) => d.id === customerId);
    expect(karim.balance).toBe(100);
    expect(karim.phone).toBe('0662112233');
    expect(karim.last_reminder_at).toBeNull();

    // Shop B has no customers → no debtors
    const remB = await api('/api/reminders', { token: tokenB });
    expect(remB.data.debtors).toEqual([]);

    // Recording a reminder surfaces as "last reminder"
    const log = await api('/api/messages/log', {
      method: 'POST',
      token: tokenA,
      body: { kind: 'reminder', phone: '0662112233', customer_id: customerId },
    });
    expect(log.status).toBe(201);

    const rem2 = await api('/api/reminders', { token: tokenA });
    const karim2 = rem2.data.debtors.find((d: any) => d.id === customerId);
    expect(karim2.last_reminder_at).toBeTruthy();

    // A settled customer disappears from the reminder list
    const settle = await api(`/api/customers/${customerId}/payments`, {
      method: 'POST',
      token: tokenA,
      body: { amount: 100, idempotency_key: 'settle-karim-01' },
    });
    expect(settle.status).toBe(201);
    const rem3 = await api('/api/reminders', { token: tokenA });
    expect(rem3.data.debtors.map((d: any) => d.id)).not.toContain(customerId);

    // Invalid payloads are rejected
    const bad = await api('/api/messages/log', {
      method: 'POST',
      token: tokenA,
      body: { kind: 'nonsense', phone: '0662112233' },
    });
    expect(bad.status).toBe(400);
    expect(bad.data.error).toBe('VALIDATION_ERROR');
  });
});

describe('stock display helpers (box logic)', () => {
  it('stockBreakdown splits pieces into boxes + remainder with a fill fraction', () => {
    // 20 boxes × 100 = 2000, sell 50 → 1950 = 19 boxes + half a box
    const b = stockBreakdown(1950, 100);
    expect(b.boxes).toBe(19);
    expect(b.remainder).toBe(50);
    expect(b.fraction).toBeCloseTo(0.5, 5);

    // exact multiple → full current box
    const exact = stockBreakdown(2000, 100);
    expect(exact.boxes).toBe(20);
    expect(exact.remainder).toBe(0);
    expect(exact.fraction).toBe(1);

    // empty stock
    const empty = stockBreakdown(0, 100);
    expect(empty.boxes).toBe(0);
    expect(empty.remainder).toBe(0);
    expect(empty.fraction).toBe(0);

    // product not sold by box
    const noBox = stockBreakdown(42, null);
    expect(noBox.boxes).toBe(0);
    expect(noBox.remainder).toBe(42);
    expect(noBox.piecesPerCarton).toBeNull();
  });

  it('suggestCartonPrice = prix pièce × pièces par boîte, rounded to centimes', () => {
    expect(suggestCartonPrice(4, 100)).toBe(400);
    expect(suggestCartonPrice('4.50', 100)).toBe(450);
    expect(suggestCartonPrice('0.333', 10)).toBe(3.33);
    expect(suggestCartonPrice(4, null)).toBeNull();
    expect(suggestCartonPrice(4, 0)).toBeNull();
  });

  it('formatStock reads the box math for the UI (19 cartons + 50 pièces)', () => {
    expect(formatStock(1950, 100)).toBe('19 cartons + 50 pièces');
    expect(formatStock(1900, 100)).toBe('19 cartons');
    expect(formatStock(50, null)).toBe('50 pièces');
  });
});

describe('WhatsApp helpers (free wa.me deep links)', () => {
  it('normalizeWaPhone accepts every Moroccan input format', () => {
    expect(normalizeWaPhone('0661234567')).toBe('661234567');
    expect(normalizeWaPhone('+212 661 23 45 67')).toBe('661234567');
    expect(normalizeWaPhone('212661234567')).toBe('661234567');
    expect(normalizeWaPhone('00212661234567')).toBe('661234567');
    expect(normalizeWaPhone('661 23 45 67')).toBe('661234567');
    expect(normalizeWaPhone('07 12 34 56 78')).toBe('712345678');
  });

  it('normalizeWaPhone rejects empty or nonsense input', () => {
    expect(normalizeWaPhone(null)).toBeNull();
    expect(normalizeWaPhone(undefined)).toBeNull();
    expect(normalizeWaPhone('')).toBeNull();
    expect(normalizeWaPhone('abc')).toBeNull();
    expect(normalizeWaPhone('12345')).toBeNull();
  });

  it('buildWaLink encodes the message into a wa.me URL', () => {
    expect(buildWaLink('0661234567', 'Bonjour')).toBe(
      `https://wa.me/661234567?text=${encodeURIComponent('Bonjour')}`
    );
    expect(buildWaLink('bad', 'Bonjour')).toBeNull();
    expect(buildWaLink(null, 'Bonjour')).toBeNull();
  });

  it('renderTemplate substitutes known placeholders and keeps unknown ones', () => {
    expect(renderTemplate('Bonjour {client}, solde {solde} MAD', { client: 'Karim', solde: '100' })).toBe(
      'Bonjour Karim, solde 100 MAD'
    );
    expect(renderTemplate('Hello {nope} and {client}', { client: 'X' })).toBe('Hello {nope} and X');
  });

  it('buildTicketMessage renders the sale snapshot with totals', () => {
    const shop = {
      id: 't1',
      shop_name: 'Grossiste Darb Omar',
      owner_name: 'Hassan',
      phone: '0661000001',
      whatsapp_number: '0661999888',
      whatsapp_ticket_template: null,
      reminder_template: null,
      slug: 'darb-omar',
      default_language: 'fr',
    } as any;
    const sale = {
      sale_number: 'V-20261215-0001',
      total_amount: 820,
      amount_received: 500,
      customer_name: 'Karim',
      created_at: '2026-12-15T10:00:00.000Z',
    } as any;
    const items = [
      {
        product_name: 'Huile premium 5L',
        selling_unit: 'carton',
        pieces_per_unit: 100,
        quantity: 2,
        unit_price: 400,
        line_total: 800,
      },
    ] as any;

    const msg = buildTicketMessage({ shop, sale, items, lang: 'fr', template: null });
    expect(msg).toContain('Grossiste Darb Omar');
    expect(msg).toContain('V-20261215-0001');
    expect(msg).toContain('Huile premium 5L');
    expect(msg).toContain('Total : 820 MAD');
    expect(msg).toContain('Payé : 500 MAD');
    expect(msg).toContain('Reste sur le compte : 320 MAD');

    // Custom template wins over the default one (line items are appended)
    const custom = buildTicketMessage({ shop, sale, items, lang: 'fr', template: 'N° {ticket} = {total}' });
    expect(custom.startsWith('N° V-20261215-0001 = 820')).toBe(true);
    expect(custom).toContain('Huile premium 5L');
  });

  it('buildReminderMessage fills client, balance and shop', () => {
    const shop = {
      shop_name: 'Grossiste Darb Omar',
      whatsapp_number: '0661999888',
      reminder_template: null,
    } as any;
    const msg = buildReminderMessage({ shop, customerName: 'Karim', balance: 100, lang: 'fr' });
    expect(msg).toContain('Karim');
    expect(msg).toContain('100 MAD');
    expect(msg).toContain('Grossiste Darb Omar');
  });
});

describe('Platform admin (read-only SaaS back office)', () => {
  const adminEmail = 'owner@tijaradesk.ma';
  const adminPassword = 'Platform123!';
  let adminToken = '';
  let merchantToken = '';

  const raw = (path: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TijaraDesk', ...(init.headers ?? {}) },
    });

  it('18. no env → no admin account is ever created', async () => {
    delete process.env.ADMIN_EMAIL;
    delete process.env.ADMIN_PASSWORD;
    delete process.env.ADMIN_NAME;

    await ensurePlatformAdminFromEnv();

    const probe = await api('/api/admin/login', {
      method: 'POST',
      body: { email: 'ghost@tijaradesk.ma', password: 'Whatever123!' },
    });
    expect(probe.status).toBe(401);
    expect(probe.data.error).toBe('INVALID_CREDENTIALS');
  });

  it('19. env seed creates the admin, then re-syncs when the password changes', async () => {
    process.env.ADMIN_EMAIL = adminEmail;
    process.env.ADMIN_PASSWORD = adminPassword;
    process.env.ADMIN_NAME = 'Platform Owner';

    expect(await ensurePlatformAdminFromEnv()).toBeUndefined();

    const first = await api('/api/admin/login', {
      method: 'POST',
      body: { email: adminEmail, password: adminPassword },
    });
    expect(first.status).toBe(200);
    expect(first.data.admin.email).toBe(adminEmail);
    expect(first.data.admin.full_name).toBe('Platform Owner');
    adminToken = first.data.token;

    // Password rotation: env wins over the stored hash
    process.env.ADMIN_PASSWORD = 'RotatedPass456!';
    await ensurePlatformAdminFromEnv();

    const oldPw = await api('/api/admin/login', {
      method: 'POST',
      body: { email: adminEmail, password: adminPassword },
    });
    expect(oldPw.status).toBe(401);

    const newPw = await api('/api/admin/login', {
      method: 'POST',
      body: { email: adminEmail, password: 'RotatedPass456!' },
    });
    expect(newPw.status).toBe(200);
    adminToken = newPw.data.token;

    delete process.env.ADMIN_EMAIL;
    delete process.env.ADMIN_PASSWORD;
    delete process.env.ADMIN_NAME;
  });

  it('20. admin login sets its own cookie, never the merchant one', async () => {
    const adminLogin = await raw('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ email: adminEmail, password: 'RotatedPass456!' }),
    });
    expect(adminLogin.status).toBe(200);
    const adminCookie = adminLogin.headers.get('set-cookie') ?? '';
    expect(adminCookie).toContain('td_admin_session=');
    expect(adminCookie).not.toContain('td_session=');

    const merchantLogin = await raw('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'hassan@darbomar.ma', password: 'Password123!' }),
    });
    expect(merchantLogin.status).toBe(200);
    const merchantCookie = merchantLogin.headers.get('set-cookie') ?? '';
    expect(merchantCookie).toContain('td_session=');
    expect(merchantCookie).not.toContain('td_admin_session=');
    merchantToken = ((await merchantLogin.json()) as { token: string }).token;
    expect(merchantToken).toBeTruthy();

    // Wrong credentials stay deliberately vague
    const bad = await api('/api/admin/login', {
      method: 'POST',
      body: { email: adminEmail, password: 'nope' },
    });
    expect(bad.status).toBe(401);
    expect(bad.data.error).toBe('INVALID_CREDENTIALS');
  });

  it('21. admin and merchant sessions cannot cross over', async () => {
    const me = await api('/api/admin/me', { token: adminToken });
    expect(me.status).toBe(200);
    expect(me.data.admin.email).toBe(adminEmail);

    const noToken = await api('/api/admin/stats');
    expect(noToken.status).toBe(401);

    const merchantOnAdmin = await api('/api/admin/stats', { token: merchantToken });
    expect(merchantOnAdmin.status).toBe(401);

    const merchantOnAdminMe = await api('/api/admin/me', { token: merchantToken });
    expect(merchantOnAdminMe.status).toBe(401);

    const adminOnMerchant = await api('/api/dashboard', { token: adminToken });
    expect(adminOnMerchant.status).toBe(401);

    const adminOnMerchantWrite = await api('/api/products', { method: 'POST', token: adminToken, body: {} });
    expect(adminOnMerchantWrite.status).toBe(401);
  });

  it('22. platform stats aggregate every shop', async () => {
    const res = await api('/api/admin/stats', { token: adminToken });
    expect(res.status).toBe(200);

    expect(res.data.shops).toBe(2);
    expect(res.data.accounts).toBe(2);
    expect(res.data.shopsWithoutSales).toBe(1); // shop B never sold anything
    expect(res.data.activeShops30d).toBe(1);
    expect(res.data.shops7d).toBe(2);
    expect(res.data.shops30d).toBe(2);
    expect(res.data.shopsThisMonth).toBe(2);
    expect(res.data.products).toBeGreaterThan(0);
    expect(res.data.customers).toBeGreaterThan(0);
    expect(res.data.salesCount).toBeGreaterThan(0);
    expect(res.data.gmv).toBeGreaterThan(0);
    expect(res.data.collected).toBeGreaterThan(0);
    expect(res.data.outstandingCredit).toBeGreaterThanOrEqual(0);

    expect(res.data.recentTenants).toHaveLength(2);
    expect(res.data.recentTenants[0].shop_name).toBe('Grossiste Souss'); // newest first
    expect(res.data.recentTenants[1].shop_name).toBe('Grossiste Darb Omar');
  });

  it('23. tenant directory: metrics, search and detail', async () => {
    const all = await api('/api/admin/tenants', { token: adminToken });
    expect(all.status).toBe(200);
    expect(all.data.tenants).toHaveLength(2);

    const souss = all.data.tenants.find((t: any) => t.shop_name === 'Grossiste Souss');
    expect(souss.email).toBe('fatima@souss.ma');
    expect(souss.sales_count).toBe(0);
    expect(souss.gmv).toBe(0);
    expect(souss.products).toBe(0);
    expect(souss.last_sale_at).toBeNull();

    const darb = all.data.tenants.find((t: any) => t.shop_name === 'Grossiste Darb Omar');
    expect(darb.email).toBe('hassan@darbomar.ma');
    expect(darb.sales_count).toBeGreaterThan(0);
    expect(darb.gmv).toBeGreaterThan(0);
    expect(darb.products).toBeGreaterThan(0);
    expect(darb.last_sale_at).toBeTruthy();

    const searched = await api('/api/admin/tenants?search=souss', { token: adminToken });
    expect(searched.data.tenants).toHaveLength(1);
    expect(searched.data.tenants[0].shop_name).toBe('Grossiste Souss');

    const byEmail = await api('/api/admin/tenants?search=hassan@', { token: adminToken });
    expect(byEmail.data.tenants).toHaveLength(1);

    const detail = await api(`/api/admin/tenants/${darb.id}`, { token: adminToken });
    expect(detail.status).toBe(200);
    expect(detail.data.tenant.shop_name).toBe('Grossiste Darb Omar');
    expect(detail.data.tenant.sales_30d).toBeGreaterThan(0);
    expect(detail.data.tenant.outstanding_credit).toBeGreaterThanOrEqual(0);

    const missing = await api('/api/admin/tenants/00000000-0000-4000-8000-000000000000', {
      token: adminToken,
    });
    expect(missing.status).toBe(404);
    expect(missing.data.error).toBe('TENANT_NOT_FOUND');
  });

  it('24. ensurePlatformAdmin is idempotent and only touches the named account', async () => {
    expect(
      await ensurePlatformAdmin({ email: 'Second@Admin.ma', password: 'SecondPass1!', fullName: 'Second Admin' })
    ).toBe('created');
    expect(
      await ensurePlatformAdmin({ email: 'second@admin.ma', password: 'SecondPass1!', fullName: 'Second Admin' })
    ).toBe('unchanged');
    expect(
      await ensurePlatformAdmin({ email: 'second@admin.ma', password: 'SecondPass1!', fullName: 'Renamed Admin' })
    ).toBe('synced');

    const login = await api('/api/admin/login', {
      method: 'POST',
      body: { email: 'second@admin.ma', password: 'SecondPass1!' },
    });
    expect(login.status).toBe(200);
    expect(login.data.admin.full_name).toBe('Renamed Admin');

    // The first admin is untouched
    const original = await api('/api/admin/login', {
      method: 'POST',
      body: { email: adminEmail, password: 'RotatedPass456!' },
    });
    expect(original.status).toBe(200);
  });
});
