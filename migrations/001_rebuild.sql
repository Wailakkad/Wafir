-- TijaraDesk rebuild: fresh simplified schema for wholesalers/suppliers (Darb Omar).
-- WARNING: drops the previous MVP tables. Run only on fresh or development databases.

DROP TABLE IF EXISTS payment_allocations CASCADE;
DROP TABLE IF EXISTS payments CASCADE;
DROP TABLE IF EXISTS sale_items CASCADE;
DROP TABLE IF EXISTS sales CASCADE;
DROP TABLE IF EXISTS customer_ledger CASCADE;
DROP TABLE IF EXISTS stock_movements CASCADE;
DROP TABLE IF EXISTS customers CASCADE;
DROP TABLE IF EXISTS products CASCADE;
DROP TABLE IF EXISTS categories CASCADE;
DROP TABLE IF EXISTS subscriptions CASCADE;
DROP TABLE IF EXISTS tenant_members CASCADE;
DROP TABLE IF EXISTS audit_logs CASCADE;
DROP TABLE IF EXISTS platform_admins CASCADE;
DROP TABLE IF EXISTS platform_settings CASCADE;
DROP TABLE IF EXISTS password_reset_tokens CASCADE;
DROP TABLE IF EXISTS auth_users CASCADE;
DROP TABLE IF EXISTS tenants CASCADE;

CREATE TABLE auth_users (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX idx_auth_users_email_lower ON auth_users (LOWER(email));

CREATE TABLE tenants (
  id UUID PRIMARY KEY,
  owner_user_id UUID NOT NULL UNIQUE REFERENCES auth_users(id) ON DELETE CASCADE,
  shop_name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  default_language TEXT NOT NULL DEFAULT 'fr' CHECK (default_language IN ('fr', 'ar')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE products (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  image_url TEXT,
  piece_price NUMERIC(14, 2) NOT NULL CHECK (piece_price >= 0),
  pieces_per_carton INTEGER CHECK (pieces_per_carton IS NULL OR pieces_per_carton > 0),
  carton_price NUMERIC(14, 2) CHECK (carton_price IS NULL OR carton_price > 0),
  stock_pieces INTEGER NOT NULL DEFAULT 0 CHECK (stock_pieces >= 0),
  low_stock_threshold INTEGER NOT NULL DEFAULT 0 CHECK (low_stock_threshold >= 0),
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_products_tenant UNIQUE (tenant_id, id),
  CONSTRAINT chk_carton_fields_together CHECK (
    (pieces_per_carton IS NULL) = (carton_price IS NULL)
  )
);

CREATE INDEX idx_products_tenant_name ON products (tenant_id, name);
CREATE INDEX idx_products_tenant_active ON products (tenant_id, is_archived);

CREATE TABLE customers (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_customers_tenant UNIQUE (tenant_id, id)
);

CREATE INDEX idx_customers_tenant_name ON customers (tenant_id, name);
CREATE INDEX idx_customers_tenant_phone ON customers (tenant_id, phone);

CREATE TABLE sales (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  sale_number TEXT NOT NULL,
  customer_id UUID,
  total_amount NUMERIC(14, 2) NOT NULL CHECK (total_amount >= 0),
  amount_received NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (amount_received >= 0),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed')),
  idempotency_key TEXT,
  created_by UUID NOT NULL REFERENCES auth_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_sales_tenant UNIQUE (tenant_id, id),
  CONSTRAINT uq_sales_tenant_number UNIQUE (tenant_id, sale_number),
  CONSTRAINT uq_sales_tenant_idem UNIQUE (tenant_id, idempotency_key),
  CONSTRAINT fk_sales_customer FOREIGN KEY (tenant_id, customer_id)
    REFERENCES customers(tenant_id, id) ON DELETE SET NULL
);

CREATE INDEX idx_sales_tenant_created ON sales (tenant_id, created_at DESC);
CREATE INDEX idx_sales_tenant_customer ON sales (tenant_id, customer_id);

CREATE TABLE sale_items (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  sale_id UUID NOT NULL,
  product_id UUID NOT NULL,
  product_name TEXT NOT NULL,
  selling_unit TEXT NOT NULL CHECK (selling_unit IN ('piece', 'carton')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  pieces_per_unit INTEGER NOT NULL CHECK (pieces_per_unit > 0),
  unit_price NUMERIC(14, 2) NOT NULL CHECK (unit_price >= 0),
  line_total NUMERIC(14, 2) NOT NULL CHECK (line_total >= 0),
  pieces_deducted INTEGER NOT NULL CHECK (pieces_deducted > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_sale_items_tenant UNIQUE (tenant_id, id),
  CONSTRAINT fk_sale_items_sale FOREIGN KEY (tenant_id, sale_id)
    REFERENCES sales(tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_sale_items_product FOREIGN KEY (tenant_id, product_id)
    REFERENCES products(tenant_id, id) ON DELETE RESTRICT
);

CREATE INDEX idx_sale_items_tenant_sale ON sale_items (tenant_id, sale_id);

CREATE TABLE payments (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id UUID,
  sale_id UUID,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  type TEXT NOT NULL CHECK (type IN ('checkout', 'account_payment')),
  method TEXT NOT NULL DEFAULT 'cash' CHECK (method IN ('cash')),
  note TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT,
  created_by UUID NOT NULL REFERENCES auth_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_payments_tenant UNIQUE (tenant_id, id),
  CONSTRAINT uq_payments_tenant_idem UNIQUE (tenant_id, idempotency_key),
  CONSTRAINT fk_payments_customer FOREIGN KEY (tenant_id, customer_id)
    REFERENCES customers(tenant_id, id) ON DELETE SET NULL,
  CONSTRAINT fk_payments_sale FOREIGN KEY (tenant_id, sale_id)
    REFERENCES sales(tenant_id, id) ON DELETE SET NULL
);

CREATE INDEX idx_payments_tenant_customer ON payments (tenant_id, customer_id, created_at DESC);

CREATE TABLE stock_movements (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  product_id UUID NOT NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('initial', 'restock', 'sale', 'correction')),
  quantity_delta INTEGER NOT NULL,
  stock_after INTEGER NOT NULL CHECK (stock_after >= 0),
  sale_id UUID,
  note TEXT NOT NULL DEFAULT '',
  created_by UUID NOT NULL REFERENCES auth_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_stock_movements_tenant UNIQUE (tenant_id, id),
  CONSTRAINT fk_stock_movements_product FOREIGN KEY (tenant_id, product_id)
    REFERENCES products(tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_stock_movements_sale FOREIGN KEY (tenant_id, sale_id)
    REFERENCES sales(tenant_id, id) ON DELETE SET NULL
);

CREATE INDEX idx_stock_movements_tenant_product ON stock_movements (tenant_id, product_id, created_at DESC);
CREATE INDEX idx_stock_movements_tenant_created ON stock_movements (tenant_id, created_at DESC);
