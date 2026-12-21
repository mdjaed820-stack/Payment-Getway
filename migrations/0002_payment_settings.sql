-- Dynamic Key-Value Settings Table for Payment Gateways & Fallback Methods
-- Compatible with Auto Web Delivery (zero runtime DDL)

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
