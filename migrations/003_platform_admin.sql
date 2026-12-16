-- Platform SaaS admin: owner-facing back office (read-only platform stats).
-- Separate from auth_users/tenants so an admin never owns a shop.

CREATE TABLE IF NOT EXISTS platform_admins (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_admins_email
  ON platform_admins (LOWER(email));
