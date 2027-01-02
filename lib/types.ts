export type PaymentProvider = 'bkash' | 'nagad' | 'rocket';

export type PaymentMethod = 'MFS' | 'USDT_BEP20';

export type InvoiceStatus = 'pending' | 'verified' | 'expired' | 'failed';

export type SmsStatus = 'unused' | 'matched' | 'manual' | 'ignored';

export type DeviceStatus = 'online' | 'offline' | 'revoked';

export type WebhookDeliveryStatus = 'delivered' | 'failed';

export type BlacklistEntryType = 'sender' | 'trx_id';

export type MerchantPlanStatus = 'active' | 'pending' | 'expired';

export type SubscriptionPaymentStatus = 'pending' | 'approved' | 'rejected';

export interface D1Meta {
  changes?: number;
  last_row_id?: number;
  duration?: number;
}

export interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: D1Meta;
}

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  run(): Promise<D1Result>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatementLike[]): Promise<D1Result<T>[]>;
}

export interface R2ObjectBodyLike {
  arrayBuffer(): Promise<ArrayBuffer>;
  httpMetadata?: { contentType?: string };
}

export interface R2BucketLike {
  put(
    key: string,
    value: ArrayBuffer | Uint8Array | string,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectBodyLike | null>;
}

export interface AssetsFetcherLike {
  fetch(input: Request | URL | string, init?: RequestInit): Promise<Response>;
}

export interface HonoBindings {
  ASSETS?: AssetsFetcherLike;
  DB?: D1DatabaseLike;
  MEDIA_BUCKET?: R2BucketLike;
  ADMIN_PASSCODE?: string;
  APP_URL?: string;
  R2_PREFIX?: string;
  R2_MEDIA_PREFIX?: string;
  DEPLOYMENT_ID?: string;
  MASTER_R2_BUCKET?: string;
  SETTINGS_ENCRYPTION_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  ENVIRONMENT?: string;
  APP_VERSION?: string;
  PACKAGE_SLUG?: string;
  MASTER_PANEL_URL?: string;
  DEPLOYMENT_UPDATE_TOKEN?: string;
  TAKAPULSE_BASE_URL?: string;
  TAKAPULSE_BRAND_KEY?: string;
  ZXSTUDIO_API_URL?: string;
  ZXSTUDIO_BRIDGE_SECRET?: string;
}

export interface HonoVariables {
  requestId: string;
  merchantUserId?: string;
  apiKeyId?: string;
  deviceId?: string;
  adminAuthenticated?: boolean;
}

export type HonoAppEnv = {
  Bindings: HonoBindings;
  Variables: HonoVariables;
};

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  role: 'merchant' | 'admin';
  password_hash?: string;
  business_name: string;
  avatar_url?: string;
  google_sub?: string;
  bkash_number: string;
  nagad_number: string;
  rocket_number: string;
  webhook_url: string;
  webhook_secret: string;
  plan_name?: string;
  plan_status?: MerchantPlanStatus;
  plan_expires_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionPaymentRecord {
  id: string;
  user_id: string;
  plan_name: string;
  provider: PaymentProvider;
  amount_bdt: number;
  trx_id: string;
  sender_number: string;
  status: SubscriptionPaymentStatus;
  admin_note: string;
  reviewed_at: string | null;
  created_at: string;
}

export interface MerchantSubscriptionSummary {
  plan_name: string;
  plan_status: MerchantPlanStatus;
  effective_status: MerchantPlanStatus;
  is_active: boolean;
  plan_expires_at: string | null;
  days_remaining: number;
  monthly_price_bdt: number;
  payment_numbers: {
    bkash: string;
    nagad: string;
    rocket: string;
  };
  recent_payments: SubscriptionPaymentRecord[];
}

export interface ApiKeyRecord {
  id: string;
  user_id: string;
  label: string;
  key_prefix: string;
  key_hash: string;
  status: 'active' | 'revoked';
  requests_today: number;
  last_used_at: string | null;
  created_at: string;
  revoked_at: string | null;
}

export interface PayDeviceRecord {
  id: string;
  user_id: string;
  device_name: string;
  sim_slot: string;
  device_token_hash: string;
  token_prefix: string;
  status: DeviceStatus;
  battery_level: number;
  app_version: string;
  sms_received_count: number;
  last_heartbeat_at: string;
  created_at: string;
}

export interface SmsLogRecord {
  id: string;
  device_id: string;
  user_id: string;
  provider: PaymentProvider;
  sender_address: string;
  sender_number: string;
  trx_id: string;
  amount_bdt: number;
  raw_body: string;
  status: SmsStatus;
  matched_invoice_id: string | null;
  received_at: string;
  matched_at: string | null;
  created_at: string;
}

export interface InvoiceRecord {
  id: string;
  track_id: string;
  user_id: string;
  source_site: string;
  customer_name: string;
  customer_phone: string;
  method?: PaymentMethod;
  provider: PaymentProvider;
  amount_bdt: number;
  amount_usdt?: number | null;
  status: InvoiceStatus;
  matched_trx_id: string | null;
  matched_sms_id: string | null;
  redirect_url: string;
  metadata_json: string;
  expires_at: string;
  verified_at: string | null;
  created_at: string;
}

export interface UsedBep20TxRecord {
  tx_hash: string;
  invoice_id: string;
  amount_usdt: number;
  sender: string;
  verified_at: string;
}

export interface GatewaySettingsRecord {
  bep20_wallet_address: string;
  bep20_api_url: string;
  usdt_bdt_rate: number;
  site_name: string;
  site_tagline: string;
  site_url: string;
  logo_url: string;
  favicon_url: string;
  google_auth_enabled: boolean;
  google_client_id: string;
  google_client_secret_configured: boolean;
  updated_at: string;
}

export interface StoredGatewaySettingsRecord extends Omit<GatewaySettingsRecord, 'google_client_secret_configured'> {
  google_client_secret_enc: string;
}

export interface PublicBrandingPayload {
  site_name: string;
  site_tagline: string;
  site_url: string;
  logo_url: string;
  favicon_url: string;
  google_auth_enabled: boolean;
}

export interface AuthUserPayload {
  id: string;
  email: string;
  name: string;
  role: 'merchant' | 'admin';
  business_name: string;
  avatar_url: string;
  auth_provider: 'google' | 'password';
}

export interface WebhookLogRecord {
  id: string;
  user_id: string;
  invoice_id: string | null;
  source_site: string;
  target_url: string;
  event_type: string;
  status: WebhookDeliveryStatus;
  http_status: number;
  signature_header: string;
  payload_json: string;
  response_snippet: string;
  attempt_count: number;
  delivered_at: string | null;
  created_at: string;
}

export interface FraudBlacklistRecord {
  id: string;
  entry_type: BlacklistEntryType;
  value: string;
  reason: string;
  blocked_by: string;
  created_at: string;
}

export interface FraudAttemptRecord {
  id: string;
  ip_address: string;
  invoice_id: string;
  trx_id: string;
  provider: PaymentProvider;
  reason: string;
  flagged: boolean;
  cooldown_until: string | null;
  created_at: string;
}

export interface PublicInvoicePayload {
  id: string;
  track_id: string;
  source_site: string;
  merchant_name: string;
  method: PaymentMethod;
  provider: PaymentProvider;
  amount_bdt: number;
  amount_usdt: number | null;
  status: InvoiceStatus;
  matched_trx_id: string | null;
  customer_name: string;
  redirect_url: string;
  expires_at: string;
  verified_at: string | null;
  created_at: string;
  payment_numbers: {
    bkash: string;
    nagad: string;
    rocket: string;
  };
  enabled_providers?: PaymentProvider[];
  takapulse_enabled?: boolean;
  takapulse_checkout_url?: string | null;
  bep20?: {
    wallet_address: string;
    contract_address: string;
    network: string;
  };
}

export interface AdminPaymentSettingsPayload {
  takapulse_enabled: boolean;
  takapulse_base_url: string;
  has_brand_key: boolean;
  manual_bkash_enabled: boolean;
  manual_bkash_number: string;
  manual_nagad_enabled: boolean;
  manual_nagad_number: string;
  manual_rocket_enabled: boolean;
  manual_rocket_number: string;
  updated_at: string;
}

export interface PublicManualPaymentMethod {
  provider: PaymentProvider;
  label: string;
  number: string;
}

export interface PublicPaymentMethodsPayload {
  takapulse_enabled: boolean;
  manual_methods: PublicManualPaymentMethod[];
}

export interface SiteRevenueSummary {
  site_name: string;
  key_prefix: string;
  status: 'active' | 'revoked';
  daily_verified_bdt: number;
  monthly_verified_bdt: number;
  verified_count_today: number;
  verified_count_month: number;
  api_requests_today: number;
}

export interface MerchantDashboardStats {
  daily_verified_bdt: number;
  monthly_verified_bdt: number;
  matched_count: number;
  unmatched_count: number;
  pending_invoices: number;
  online_devices: number;
  total_devices: number;
  api_requests_today: number;
  failed_webhooks: number;
}

export interface MerchantOverviewResponse {
  merchant: Omit<UserRecord, 'webhook_secret'> & { webhook_secret_preview: string };
  subscription: MerchantSubscriptionSummary;
  stats: MerchantDashboardStats;
  site_revenues: SiteRevenueSummary[];
  api_keys: Array<Omit<ApiKeyRecord, 'key_hash'>>;
  devices: Array<Omit<PayDeviceRecord, 'device_token_hash'>>;
  sms_logs: SmsLogRecord[];
  invoices: InvoiceRecord[];
  webhook_logs: WebhookLogRecord[];
  webhook_endpoint: string;
  heartbeat_endpoint: string;
}

export interface AdminMerchantSummary {
  id: string;
  name: string;
  business_name: string;
  email: string;
  plan_name: string;
  plan_status: MerchantPlanStatus;
  effective_plan_status: MerchantPlanStatus;
  plan_expires_at: string | null;
  days_remaining: number;
  daily_verified_bdt: number;
  api_requests_today: number;
  active_keys: number;
  online_devices: number;
  total_devices: number;
  created_at: string;
}

export interface AdminSubscriptionPaymentRow extends SubscriptionPaymentRecord {
  merchant_name: string;
  merchant_email: string;
  business_name: string;
}

export interface AdminOverviewResponse {
  totals: {
    global_verified_bdt: number;
    online_devices: number;
    offline_devices: number;
    unmatched_sms: number;
    total_merchants: number;
    active_subscriptions: number;
    pending_plan_payments: number;
    total_api_requests: number;
    blacklist_count: number;
    flagged_attempts: number;
    used_bep20_count: number;
  };
  settings: GatewaySettingsRecord;
  used_bep20_txs: UsedBep20TxRecord[];
  devices: Array<Omit<PayDeviceRecord, 'device_token_hash'> & { merchant_name: string }>;
  sms_queue: Array<SmsLogRecord & { merchant_name: string }>;
  pending_invoices: Array<InvoiceRecord & { merchant_name: string }>;
  merchants: AdminMerchantSummary[];
  subscription_payments: AdminSubscriptionPaymentRow[];
  blacklist: FraudBlacklistRecord[];
  fraud_alerts: FraudAttemptRecord[];
}

export interface AdminUpdateStatusResponse {
  ok: boolean;
  configured: boolean;
  update_available: boolean;
  current_version: string;
  latest_version?: string;
  release_notes?: string;
  published_at?: string;
}

export type ApkBuildStatus = 'idle' | 'queued' | 'building' | 'ready' | 'failed';

export interface ApkBuildStateRecord {
  status: ApkBuildStatus;
  build_id: string;
  app_name: string;
  package_suffix: string;
  logo_url: string;
  base_url: string;
  download_url: string;
  error_message: string;
  requested_at: string;
  updated_at: string;
}

export interface ApkStatusResponse {
  ok: boolean;
  configured: boolean;
  missing_env_vars?: string[];
  bridge_host?: string;
  base_url: string;
  brand_key_configured: boolean;
  brand_key_masked: string;
  build: ApkBuildStateRecord;
}
