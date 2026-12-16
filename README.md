# TijaraDesk

Online POS, stock manager and customer credit notebook for wholesalers and shops in Morocco (Darb Omar, Casablanca and beyond). One shop per owner, everything in the browser, French + Arabic (RTL), prices in MAD, timezone Africa/Casablanca.

## What it does

- **Register / login** — owner name, shop name, phone, email, password → straight to an empty dashboard.
- **New sale (POS)** — search products, add pieces or cartons, walk-in (« Passager ») or registered customer, amount received now vs. remaining on the customer's account. Walk-in sales must be fully paid; customers can pay fully, partially, or on credit.
- **Sales** — searchable list with date filters, sale detail with printable receipt (thermal 80 mm or A4). Receipts keep product name/price snapshots forever.
- **Products** — piece price, optional carton size + carton price, initial stock, low-stock threshold, image, archive/restore. Stock is always tracked in **pieces**.
- **Stock** — restock (cartons + pieces), physical correction, and a simple movement history (initial / entrée / vente / correction).
- **Customers & Crédit** — balance = sales − payments, chronological account statement, record cash payments (never below zero).
- **Dashboard** — sales today, cash collected today, outstanding customer credit, low-stock alerts, recent sales.
- **WhatsApp tickets** — shop owner enters his WhatsApp number once, then sends any receipt to the client's number through a free `wa.me` link (no API, no fees). Ticket message is templated.
- **Credit reminders** — a debtor list (name, phone, amount owed, last reminder) with a templated message and a one-tap / guided "send to all" queue; every send is logged.
- **Catalogue** — all products in a card grid with category chips, live search and a product detail page; categories are managed inline.
- **Public catalogue** — shareable `/c/:slug` link (no login) showing non-archived products with a "Commander sur WhatsApp" button.
- **Settings** — shop name, owner name, phone, interface language, email and password, WhatsApp number + message templates, public catalogue link.
- **Platform admin (`/admin`)** — a separate back office for the platform owner: its own `platform_admins` account, its own login and cookie, read-only metrics (shops, accounts, products, customers, GMV, collected, outstanding credit, growth) and a searchable directory of every shop with per-shop detail. Created from `ADMIN_EMAIL` / `ADMIN_PASSWORD` on boot.

## Stack

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS 4, react-router, react-hook-form + zod, lucide-react.
- **Backend:** Express (same process serves the API and, in dev, the Vite app).
- **Database:** PostgreSQL (Supabase pooler by default) with plain `pg`. SQL migrations in [`migrations/`](migrations/) run automatically on boot.
- **Auth:** scrypt password hashing, HMAC-signed session token in an `HttpOnly` cookie, CSRF protection via `X-Requested-With`.
- **Tests:** vitest against an in-memory [PGlite](https://pglite.dev/) database running the *same* migration SQL — no external services needed.

## Getting started

```bash
npm install --legacy-peer-deps
cp .env.example .env   # fill in SUPABASE_DB_* or DATABASE_URL + SESSION_SECRET
npm run dev            # http://localhost:3100
```

Set `ADMIN_EMAIL` + `ADMIN_PASSWORD` (min 8 chars) in `.env` to enable the platform back office at `/admin/login`; both are re-synced on every boot, so leave them blank to have no admin account at all.

## Deploying to Vercel

The app deploys as **one** Vercel project: the static build from `dist/` plus the Express API as a serverless function (`api/server.ts`), which keeps `/api` same-origin so cookies and CSRF keep working. Supabase stays your database.

- `vercel.json` routes `/api/*` → `api/server.ts` and everything else → `index.html` (SPA).
- `api/server.ts` runs migrations (advisory-locked so cold starts can't race) and the admin seed once per instance.
- Product images go to Supabase Storage; local disk is only a development fallback.
- Set `NODEJS_HELPERS=0` in the project env vars so Express parses bodies itself.

```bash
npm run lint && npm test && npm run build   # verify before pushing
npm run simulate:vercel                     # boots api/server.ts the way Vercel will
```

Useful scripts:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start dev server (API + Vite) |
| `npm run build` | Production build to `dist/` |
| `npm start` | Production server |
| `npm run migrate` | Apply pending SQL migrations and exit |
| `npm run lint` | Type-check (`tsc --noEmit`) |
| `npm test` | Run the acceptance test suite |
| `npm run simulate:vercel` | Boot `api/server.ts` on a random port and smoke-test it |

## Project layout

```
migrations/           SQL schema (runs automatically on boot)
api/server.ts         Vercel function entry (boot + export the Express app)
vercel.json           Static build + /api and SPA rewrites
server/
  app.ts              Express app + routers + error handler
  routes/             auth, platform admin, products/stock, sales, customers, dashboard/settings
  services/shopService.ts   All business rules (checkout, balances, stock)
  services/adminService.ts  Platform metrics + platform admin credentials
  security/auth.ts    Passwords, session tokens, cookies, CSRF, guards
  db/client.ts        pg pool (+ test-only DB injection)
  db/migrate.ts       Migration runner
src/
  pages/app/          Dashboard, POS, Sales, Products, Stock, Customers, Settings
  pages/admin/        Platform back office (login, metrics, tenant directory)
  shared/             Types + zod schemas shared by client and server
  lib/                api client, admin api client, i18n (fr/ar), formatting helpers
tests/shop.test.ts    33 acceptance tests
```

## Business rules (enforced server-side)

- Money math uses integer centimes; totals are never computed from floats.
- Checkout runs in one transaction with row locks: tenant → products → customer. Sale numbers are `V-YYYYMMDD-NNNN` per shop.
- Insufficient stock rejects the whole sale (409) — no partial writes.
- Walk-in sales: `amount_received` must equal the total. Customers: `amount_received ≤ balance + total`, so a balance can never go negative.
- `idempotency_key` is unique per shop: retried checkouts return the original sale (HTTP 200, `deduplicated: true`).
- Stock always moves with a `stock_movements` row (`initial`, `restock`, `sale`, `correction`).
