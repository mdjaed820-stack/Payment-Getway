-- TakaPulse Cloudflare D1 Migration 0003: Merchant 30-Day Subscription Plans
-- Compatible with Auto Web Delivery (zero runtime DDL)

ALTER TABLE users ADD COLUMN plan_name TEXT NOT NULL DEFAULT 'Pro Monthly (30 Days)';
ALTER TABLE users ADD COLUMN plan_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE users ADD COLUMN plan_expires_at TEXT;

CREATE TABLE IF NOT EXISTS subscription_payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  plan_name TEXT NOT NULL DEFAULT 'Pro Monthly (30 Days)',
  provider TEXT NOT NULL CHECK (provider IN ('bkash', 'nagad', 'rocket')),
  amount_bdt REAL NOT NULL CHECK (amount_bdt > 0),
  trx_id TEXT NOT NULL,
  sender_number TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE (trx_id, provider)
);

CREATE INDEX IF NOT EXISTS idx_sub_payments_user_created ON subscription_payments (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sub_payments_status_created ON subscription_payments (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_users_plan_status ON users (plan_status, plan_expires_at);
