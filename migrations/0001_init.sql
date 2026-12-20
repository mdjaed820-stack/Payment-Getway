-- TakaPulse Cloudflare D1 Schema Migration (v2 Production)
-- Compatible with Auto Web Delivery (zero runtime CREATE TABLE)

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'merchant' CHECK (role IN ('merchant', 'admin')),
  password_hash TEXT NOT NULL DEFAULT '',
  business_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  google_sub TEXT NOT NULL DEFAULT '',
  bkash_number TEXT NOT NULL DEFAULT '',
  nagad_number TEXT NOT NULL DEFAULT '',
  rocket_number TEXT NOT NULL DEFAULT '',
  webhook_url TEXT NOT NULL DEFAULT '',
  webhook_secret TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  label TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  requests_today INTEGER NOT NULL DEFAULT 0,
  last_used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  revoked_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS pay_devices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  device_name TEXT NOT NULL,
  sim_slot TEXT NOT NULL DEFAULT 'SIM 1',
  device_token_hash TEXT NOT NULL UNIQUE,
  token_prefix TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'online' CHECK (status IN ('online', 'offline', 'revoked')),
  battery_level INTEGER NOT NULL DEFAULT 100,
  app_version TEXT NOT NULL DEFAULT '2.4.2',
  sms_received_count INTEGER NOT NULL DEFAULT 0,
  last_heartbeat_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  source_site TEXT NOT NULL DEFAULT 'BoostGrid',
  customer_name TEXT NOT NULL DEFAULT '',
  customer_phone TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL DEFAULT 'MFS' CHECK (method IN ('MFS', 'USDT_BEP20')),
  provider TEXT NOT NULL CHECK (provider IN ('bkash', 'nagad', 'rocket')),
  amount_bdt REAL NOT NULL CHECK (amount_bdt > 0),
  amount_usdt REAL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'expired', 'failed')),
  matched_trx_id TEXT,
  matched_sms_id TEXT,
  redirect_url TEXT NOT NULL DEFAULT '',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  expires_at TEXT NOT NULL,
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sms_logs (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('bkash', 'nagad', 'rocket')),
  sender_address TEXT NOT NULL DEFAULT '',
  sender_number TEXT NOT NULL DEFAULT '',
  trx_id TEXT NOT NULL,
  amount_bdt REAL NOT NULL CHECK (amount_bdt > 0),
  raw_body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unused' CHECK (status IN ('unused', 'matched', 'manual', 'ignored')),
  matched_invoice_id TEXT,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  matched_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (device_id) REFERENCES pay_devices(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (matched_invoice_id) REFERENCES invoices(id) ON DELETE SET NULL,
  UNIQUE (trx_id, provider)
);

CREATE TABLE IF NOT EXISTS webhook_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  invoice_id TEXT,
  source_site TEXT NOT NULL DEFAULT '',
  target_url TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'delivered' CHECK (status IN ('delivered', 'failed')),
  http_status INTEGER NOT NULL DEFAULT 0,
  signature_header TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL DEFAULT '{}',
  response_snippet TEXT NOT NULL DEFAULT '',
  attempt_count INTEGER NOT NULL DEFAULT 1,
  delivered_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS fraud_blacklist (
  id TEXT PRIMARY KEY,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('sender', 'trx_id')),
  value TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  blocked_by TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (entry_type, value)
);

CREATE TABLE IF NOT EXISTS fraud_attempts (
  id TEXT PRIMARY KEY,
  ip_address TEXT NOT NULL,
  invoice_id TEXT NOT NULL DEFAULT '',
  trx_id TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL DEFAULT 'bkash',
  reason TEXT NOT NULL DEFAULT '',
  flagged INTEGER NOT NULL DEFAULT 0,
  cooldown_until TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS used_bep20_txs (
  tx_hash TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL,
  amount_usdt REAL NOT NULL CHECK (amount_usdt > 0),
  sender TEXT NOT NULL DEFAULT '',
  verified_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS gateway_settings (
  id TEXT PRIMARY KEY,
  bep20_wallet_address TEXT NOT NULL DEFAULT '',
  bep20_api_url TEXT NOT NULL DEFAULT '',
  usdt_bdt_rate REAL NOT NULL DEFAULT 122,
  site_name TEXT NOT NULL DEFAULT 'TakaPulse',
  site_tagline TEXT NOT NULL DEFAULT 'Personal Payment Gateway & SMS Auto-Verifier',
  site_url TEXT NOT NULL DEFAULT '',
  logo_url TEXT NOT NULL DEFAULT '',
  favicon_url TEXT NOT NULL DEFAULT '',
  google_auth_enabled INTEGER NOT NULL DEFAULT 0,
  google_client_id TEXT NOT NULL DEFAULT '',
  google_client_secret_enc TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Required Performance Indexes
CREATE INDEX IF NOT EXISTS idx_sms_trx_provider ON sms_logs (trx_id, provider, status);
CREATE INDEX IF NOT EXISTS idx_invoices_track ON invoices (track_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_used_bep20_txs_hash ON used_bep20_txs (tx_hash);

-- Secondary Operational & Anti-Fraud Indexes
CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys (key_hash, status);
CREATE INDEX IF NOT EXISTS idx_pay_devices_user ON pay_devices (user_id, status);
CREATE INDEX IF NOT EXISTS idx_pay_devices_token ON pay_devices (device_token_hash);
CREATE INDEX IF NOT EXISTS idx_sms_logs_user_received ON sms_logs (user_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_user_created ON invoices (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_site_status ON invoices (user_id, source_site, status);
CREATE INDEX IF NOT EXISTS idx_webhook_logs_user_created ON webhook_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_fraud_blacklist_lookup ON fraud_blacklist (entry_type, value);
CREATE INDEX IF NOT EXISTS idx_fraud_attempts_ip_inv ON fraud_attempts (ip_address, invoice_id, created_at DESC);
