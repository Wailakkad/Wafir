-- TijaraDesk v2: WhatsApp tickets/reminders + product categories + public catalog.

-- 1) Shop-level WhatsApp settings + shareable catalog slug
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS whatsapp_number TEXT;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS whatsapp_ticket_template TEXT;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS reminder_template TEXT;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS slug TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_tenants_slug ON tenants (slug) WHERE slug IS NOT NULL;

-- 2) Categories (per shop, unique case-insensitive name)
CREATE TABLE IF NOT EXISTS categories (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_categories_tenant UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_tenant_name
  ON categories (tenant_id, LOWER(name));

-- 3) Products: category link + description
ALTER TABLE products ADD COLUMN IF NOT EXISTS category_id UUID;
ALTER TABLE products ADD COLUMN IF NOT EXISTS description TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_products_category'
  ) THEN
    -- Composite FK keeps cross-shop assignments impossible.
    -- Deleting a category is handled in deleteCategory() (products are uncategorized first),
    -- because ON DELETE SET NULL would also try to NULL the non-nullable tenant_id.
    ALTER TABLE products
      ADD CONSTRAINT fk_products_category FOREIGN KEY (tenant_id, category_id)
      REFERENCES categories(tenant_id, id) ON DELETE RESTRICT;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_products_tenant_category ON products (tenant_id, category_id);

-- 4) Message history (tickets sent + credit reminders)
CREATE TABLE IF NOT EXISTS message_logs (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id UUID,
  sale_id UUID,
  kind TEXT NOT NULL CHECK (kind IN ('ticket', 'reminder')),
  phone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent')),
  created_by UUID NOT NULL REFERENCES auth_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_message_logs_tenant UNIQUE (tenant_id, id),
  CONSTRAINT fk_message_logs_customer FOREIGN KEY (tenant_id, customer_id)
    REFERENCES customers(tenant_id, id) ON DELETE SET NULL,
  CONSTRAINT fk_message_logs_sale FOREIGN KEY (tenant_id, sale_id)
    REFERENCES sales(tenant_id, id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_message_logs_tenant_customer
  ON message_logs (tenant_id, customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_message_logs_tenant_kind
  ON message_logs (tenant_id, kind, created_at DESC);
