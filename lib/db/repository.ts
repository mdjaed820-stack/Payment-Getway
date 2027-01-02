import {
  DEFAULT_BEP20_WALLET_ADDRESS,
  normalizeTxHash,
  normalizeWalletAddress,
  USDT_BEP20_CONTRACT,
  USDT_BEP20_NETWORK,
  verifyBep20UsdtTransfer,
} from '../bep20';
import {
  decryptSettingSecret,
  generateShortId,
  generateToken,
  hashPasscode,
  normalizeBdPhone,
  normalizeTrxId,
  sha256Hex,
  signWebhookPayload,
  validateSafeExternalUrl,
  verifyPasscode,
} from '../security';
import { buildSampleSmsBody, PROVIDER_META } from '../sms-parser';
import type {
  AdminMerchantSummary,
  AdminOverviewResponse,
  AdminPaymentSettingsPayload,
  AdminSubscriptionPaymentRow,
  ApiKeyRecord,
  ApkBuildStateRecord,
  ApkBuildStatus,
  AuthUserPayload,
  BlacklistEntryType,
  D1DatabaseLike,
  DeviceStatus,
  FraudAttemptRecord,
  FraudBlacklistRecord,
  GatewaySettingsRecord,
  InvoiceRecord,
  MerchantOverviewResponse,
  MerchantPlanStatus,
  MerchantSubscriptionSummary,
  PayDeviceRecord,
  PaymentMethod,
  PaymentProvider,
  PublicBrandingPayload,
  PublicInvoicePayload,
  PublicManualPaymentMethod,
  PublicPaymentMethodsPayload,
  SiteRevenueSummary,
  SmsLogRecord,
  StoredGatewaySettingsRecord,
  SubscriptionPaymentRecord,
  UsedBep20TxRecord,
  UserRecord,
  WebhookDeliveryStatus,
  WebhookLogRecord,
} from '../types';

export const DEFAULT_MERCHANT_ID = 'usr_merchant_primary';
const DEFAULT_SETTINGS_ID = 'global';
const DEFAULT_USDT_BDT_RATE = 122;
export const DEFAULT_SITE_NAME = 'TakaPulse';
export const DEFAULT_SITE_TAGLINE = 'Personal Payment Gateway & SMS Auto-Verifier';
export const DEFAULT_PLAN_NAME = 'Pro Monthly (30 Days)';
export const DEFAULT_MONTHLY_PRICE_BDT = 500;

const COOLDOWN_WINDOW_MS = 5 * 60_000;
const COOLDOWN_DURATION_MS = 90_000;
const FAILED_ATTEMPT_THRESHOLD = 3;

interface MemoryStoreState {
  initialized: boolean;
  users: UserRecord[];
  api_keys: ApiKeyRecord[];
  pay_devices: PayDeviceRecord[];
  sms_logs: SmsLogRecord[];
  invoices: InvoiceRecord[];
  webhook_logs: WebhookLogRecord[];
  fraud_blacklist: FraudBlacklistRecord[];
  fraud_attempts: FraudAttemptRecord[];
  used_bep20_txs: UsedBep20TxRecord[];
  subscription_payments: SubscriptionPaymentRecord[];
  gateway_settings: StoredGatewaySettingsRecord;
  settings: Record<string, { value: string; updated_at: string }>;
}

const globalMemory = globalThis as unknown as {
  __takapulseMemoryStoreV2?: MemoryStoreState;
};

function nowIso(): string {
  return new Date().toISOString();
}

function minutesAgoIso(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

function minutesFromNowIso(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

function daysFromNowIso(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

function extendIsoByDays(currentIso: string | null | undefined, days: number): string {
  const nowMs = Date.now();
  const existingMs = currentIso ? Date.parse(currentIso) : Number.NaN;
  const baseMs = Number.isFinite(existingMs) && existingMs > nowMs ? existingMs : nowMs;
  return new Date(baseMs + days * 86_400_000).toISOString();
}

export function computeUserPlanState(user: Pick<UserRecord, 'plan_name' | 'plan_status' | 'plan_expires_at'>): {
  plan_name: string;
  plan_status: MerchantPlanStatus;
  effective_status: MerchantPlanStatus;
  is_active: boolean;
  plan_expires_at: string | null;
  days_remaining: number;
} {
  const planName = (user.plan_name || '').trim() || DEFAULT_PLAN_NAME;
  const rawStatus: MerchantPlanStatus =
    user.plan_status === 'active' || user.plan_status === 'pending' || user.plan_status === 'expired'
      ? user.plan_status
      : 'pending';
  const expiresAt = user.plan_expires_at ? String(user.plan_expires_at).trim() : null;
  const expMs = expiresAt ? Date.parse(expiresAt) : Number.NaN;
  const nowMs = Date.now();

  const hasFutureExpiry = Number.isFinite(expMs) && expMs > nowMs;
  const isActive = rawStatus === 'active' && hasFutureExpiry;
  const effectiveStatus: MerchantPlanStatus = isActive
    ? 'active'
    : rawStatus === 'active' && !hasFutureExpiry
      ? 'expired'
      : rawStatus;
  const daysRemaining = isActive ? Math.max(1, Math.ceil((expMs - nowMs) / 86_400_000)) : 0;

  return {
    plan_name: planName,
    plan_status: rawStatus,
    effective_status: effectiveStatus,
    is_active: isActive,
    plan_expires_at: expiresAt,
    days_remaining: daysRemaining,
  };
}

function isSameUtcDay(isoDate: string): boolean {
  const target = new Date(isoDate);
  const now = new Date();
  return (
    target.getUTCFullYear() === now.getUTCFullYear() &&
    target.getUTCMonth() === now.getUTCMonth() &&
    target.getUTCDate() === now.getUTCDate()
  );
}

function isSameUtcMonth(isoDate: string): boolean {
  const target = new Date(isoDate);
  const now = new Date();
  return (
    target.getUTCFullYear() === now.getUTCFullYear() &&
    target.getUTCMonth() === now.getUTCMonth()
  );
}

async function getMemoryStore(): Promise<MemoryStoreState> {
  if (globalMemory.__takapulseMemoryStoreV2?.initialized) {
    const existing = globalMemory.__takapulseMemoryStoreV2;
    if (!existing.used_bep20_txs) {
      existing.used_bep20_txs = [];
    }
    if (!existing.subscription_payments) {
      existing.subscription_payments = [];
    }
    if (!existing.gateway_settings) {
      existing.gateway_settings = {
        bep20_wallet_address: DEFAULT_BEP20_WALLET_ADDRESS,
        bep20_api_url: '',
        usdt_bdt_rate: DEFAULT_USDT_BDT_RATE,
        site_name: DEFAULT_SITE_NAME,
        site_tagline: DEFAULT_SITE_TAGLINE,
        site_url: '',
        logo_url: '',
        favicon_url: '',
        google_auth_enabled: false,
        google_client_id: '',
        google_client_secret_enc: '',
        updated_at: nowIso(),
      };
    } else {
      const gs = existing.gateway_settings;
      if (typeof gs.site_name !== 'string') gs.site_name = DEFAULT_SITE_NAME;
      if (typeof gs.site_tagline !== 'string') gs.site_tagline = DEFAULT_SITE_TAGLINE;
      if (typeof gs.site_url !== 'string') gs.site_url = '';
      if (typeof gs.logo_url !== 'string') gs.logo_url = '';
      if (typeof gs.favicon_url !== 'string') gs.favicon_url = '';
      if (typeof gs.google_auth_enabled !== 'boolean') gs.google_auth_enabled = false;
      if (typeof gs.google_client_id !== 'string') gs.google_client_id = '';
      if (typeof gs.google_client_secret_enc !== 'string') gs.google_client_secret_enc = '';
    }
    if (!existing.settings) {
      const ts = nowIso();
      existing.settings = {
        takapulse_enabled: { value: '0', updated_at: ts },
        takapulse_base_url: { value: '', updated_at: ts },
        takapulse_brand_key: { value: '', updated_at: ts },
        manual_bkash_enabled: { value: '1', updated_at: ts },
        manual_bkash_number: { value: existing.users[0]?.bkash_number || '01712345678', updated_at: ts },
        manual_nagad_enabled: { value: '1', updated_at: ts },
        manual_nagad_number: { value: existing.users[0]?.nagad_number || '01812345678', updated_at: ts },
        manual_rocket_enabled: { value: '1', updated_at: ts },
        manual_rocket_number: { value: existing.users[0]?.rocket_number || '019123456789', updated_at: ts },
      };
    }
    return existing;
  }

  const boostGridKeyHash = await sha256Hex('tp_live_preview_boostgrid_smm_01');
  const passDeskKeyHash = await sha256Hex('tp_live_preview_passdesk_saas_02');
  const teleSyncKeyHash = await sha256Hex('tp_live_preview_telesync_cloud_03');
  const autoWebKeyHash = await sha256Hex('tp_live_preview_autoweb_delivery_04');
  const secondaryApiKeyHash = await sha256Hex('tp_live_preview_sylhetshop_key_05');
  const demoDeviceTokenHash1 = await sha256Hex('tp_dev_preview_redmi_sim1_01');
  const demoDeviceTokenHash3 = await sha256Hex('tp_dev_preview_realme_sim1_03');

  const sample1 = buildSampleSmsBody('bkash', 1250, 'BKA9X2M7Q1', '01715442211');
  const sample2 = buildSampleSmsBody('nagad', 850, '72NG94K1P8', '01819334455');
  const sample3 = buildSampleSmsBody('bkash', 3400, 'BKA7P4R9W2', '01711887766');
  const sample4 = buildSampleSmsBody('rocket', 1950, '9841205541', '01911223344');
  const sample5 = buildSampleSmsBody('nagad', 2800, '81NG30D5L4', '01675990011');
  const sample6 = buildSampleSmsBody('bkash', 4500, 'BKA3M8V1N6', '01798112233');
  const sample7 = buildSampleSmsBody('bkash', 5200, 'BKA6Q1L8T9', '01733001199');
  const sample8 = buildSampleSmsBody('nagad', 1650, '93NG22F7K1', '01855112200');

  const demoSecret = 'whsec_demo_9f4e2a1b8c7d';
  const whPayload1 = JSON.stringify({
    event: 'payment.verified',
    invoice_id: 'inv_bg_902',
    track_id: 'TRK-2026-8838',
    source_site: 'BoostGrid',
    provider: 'bkash',
    trx_id: 'BKA7P4R9W2',
    amount_bdt: 3400,
  });
  const whPayload2 = JSON.stringify({
    event: 'payment.verified',
    invoice_id: 'inv_pd_901',
    track_id: 'TRK-2026-8835',
    source_site: 'PassDesk',
    provider: 'rocket',
    trx_id: '9841205541',
    amount_bdt: 1950,
  });
  const whPayload3 = JSON.stringify({
    event: 'payment.verified',
    invoice_id: 'inv_awd_904',
    track_id: 'TRK-2026-8840',
    source_site: 'Auto Web Delivery',
    provider: 'bkash',
    trx_id: 'BKA6Q1L8T9',
    amount_bdt: 5200,
  });

  const sig1 = await signWebhookPayload(whPayload1, demoSecret);
  const sig2 = await signWebhookPayload(whPayload2, demoSecret);
  const sig3 = await signWebhookPayload(whPayload3, demoSecret);

  const store: MemoryStoreState = {
    initialized: true,
    users: [
      {
        id: DEFAULT_MERCHANT_ID,
        email: 'ops@takapulse.com.bd',
        name: 'Tanvir Rahman',
        role: 'merchant',
        business_name: 'TakaPulse Merchant Hub',
        bkash_number: '01712345678',
        nagad_number: '01812345678',
        rocket_number: '019123456789',
        webhook_url: 'https://hooks.boostgrid.example/takapulse',
        webhook_secret: demoSecret,
        plan_name: DEFAULT_PLAN_NAME,
        plan_status: 'active',
        plan_expires_at: daysFromNowIso(26),
        created_at: daysAgoIso(32),
        updated_at: minutesAgoIso(18),
      },
      {
        id: 'usr_merchant_sylhet',
        email: 'billing@sylhetcloud.com.bd',
        name: 'Farhana Karim',
        role: 'merchant',
        business_name: 'SylhetCloud Hosting',
        bkash_number: '01799001122',
        nagad_number: '01899001122',
        rocket_number: '019990011224',
        webhook_url: 'https://api.sylhetcloud.example/webhooks/mfs',
        webhook_secret: 'whsec_demo_4a2c7e9f1b0d',
        plan_name: DEFAULT_PLAN_NAME,
        plan_status: 'expired',
        plan_expires_at: daysAgoIso(3),
        created_at: daysAgoIso(45),
        updated_at: minutesAgoIso(95),
      },
    ],
    api_keys: [
      {
        id: 'key_boostgrid_01',
        user_id: DEFAULT_MERCHANT_ID,
        label: 'BoostGrid',
        key_prefix: 'tp_live_bgsm',
        key_hash: boostGridKeyHash,
        status: 'active',
        requests_today: 264,
        last_used_at: minutesAgoIso(2),
        created_at: daysAgoIso(20),
        revoked_at: null,
      },
      {
        id: 'key_passdesk_02',
        user_id: DEFAULT_MERCHANT_ID,
        label: 'PassDesk',
        key_prefix: 'tp_live_pdsk',
        key_hash: passDeskKeyHash,
        status: 'active',
        requests_today: 118,
        last_used_at: minutesAgoIso(9),
        created_at: daysAgoIso(15),
        revoked_at: null,
      },
      {
        id: 'key_telesync_03',
        user_id: DEFAULT_MERCHANT_ID,
        label: 'TeleSync Cloud',
        key_prefix: 'tp_live_tlsc',
        key_hash: teleSyncKeyHash,
        status: 'active',
        requests_today: 94,
        last_used_at: minutesAgoIso(17),
        created_at: daysAgoIso(12),
        revoked_at: null,
      },
      {
        id: 'key_autoweb_04',
        user_id: DEFAULT_MERCHANT_ID,
        label: 'Auto Web Delivery',
        key_prefix: 'tp_live_awdl',
        key_hash: autoWebKeyHash,
        status: 'active',
        requests_today: 152,
        last_used_at: minutesAgoIso(5),
        created_at: daysAgoIso(10),
        revoked_at: null,
      },
      {
        id: 'key_sylhet_prod_01',
        user_id: 'usr_merchant_sylhet',
        label: 'WHMCS Billing Hook',
        key_prefix: 'tp_live_sylh',
        key_hash: secondaryApiKeyHash,
        status: 'active',
        requests_today: 192,
        last_used_at: minutesAgoIso(11),
        created_at: daysAgoIso(30),
        revoked_at: null,
      },
    ],
    pay_devices: [
      {
        id: 'dev_redmi_12c',
        user_id: DEFAULT_MERCHANT_ID,
        device_name: 'Redmi 12C · Primary Shared SIM',
        sim_slot: 'Dual SIM (bKash · Nagad · Rocket)',
        device_token_hash: demoDeviceTokenHash1,
        token_prefix: 'tp_dev_redm',
        status: 'online',
        battery_level: 88,
        app_version: '2.4.2',
        sms_received_count: 268,
        last_heartbeat_at: minutesAgoIso(1),
        created_at: daysAgoIso(25),
      },
      {
        id: 'dev_realme_c53',
        user_id: 'usr_merchant_sylhet',
        device_name: 'Realme C53 · Sylhet NOC',
        sim_slot: 'SIM 1 (Banglalink)',
        device_token_hash: demoDeviceTokenHash3,
        token_prefix: 'tp_dev_real',
        status: 'offline',
        battery_level: 19,
        app_version: '2.3.8',
        sms_received_count: 89,
        last_heartbeat_at: minutesAgoIso(47),
        created_at: daysAgoIso(30),
      },
    ],
    invoices: [
      {
        id: 'inv_demo_bkash_01',
        track_id: 'TRK-2026-8841',
        user_id: DEFAULT_MERCHANT_ID,
        source_site: 'BoostGrid',
        customer_name: 'Sadia Islam',
        customer_phone: '01715442211',
        method: 'MFS',
        provider: 'bkash',
        amount_bdt: 1250,
        amount_usdt: null,
        status: 'pending',
        matched_trx_id: null,
        matched_sms_id: null,
        redirect_url: '',
        metadata_json: '{"order_ref":"ORD-4491"}',
        expires_at: minutesFromNowIso(45),
        verified_at: null,
        created_at: minutesAgoIso(4),
      },
      {
        id: 'inv_demo_bep20_01',
        track_id: 'TRK-2026-8842',
        user_id: DEFAULT_MERCHANT_ID,
        source_site: 'TeleSync Cloud',
        customer_name: 'Imran Hossain',
        customer_phone: '',
        method: 'USDT_BEP20',
        provider: 'bkash',
        amount_bdt: 1525,
        amount_usdt: 12.5,
        status: 'pending',
        matched_trx_id: null,
        matched_sms_id: null,
        redirect_url: '',
        metadata_json: '{"network":"BSC / BEP20"}',
        expires_at: minutesFromNowIso(60),
        verified_at: null,
        created_at: minutesAgoIso(3),
      },
      {
        id: 'inv_awd_904',
        track_id: 'TRK-2026-8840',
        user_id: DEFAULT_MERCHANT_ID,
        source_site: 'Auto Web Delivery',
        customer_name: 'Ariful Islam',
        customer_phone: '01733001199',
        provider: 'bkash',
        amount_bdt: 5200,
        status: 'verified',
        matched_trx_id: 'BKA6Q1L8T9',
        matched_sms_id: 'sms_log_07',
        redirect_url: '',
        metadata_json: '{"plan":"Pro-Launch"}',
        expires_at: minutesAgoIso(6),
        verified_at: minutesAgoIso(12),
        created_at: minutesAgoIso(16),
      },
      {
        id: 'inv_bg_902',
        track_id: 'TRK-2026-8838',
        user_id: DEFAULT_MERCHANT_ID,
        source_site: 'BoostGrid',
        customer_name: 'Mahmudul Hasan',
        customer_phone: '01711887766',
        provider: 'bkash',
        amount_bdt: 3400,
        status: 'verified',
        matched_trx_id: 'BKA7P4R9W2',
        matched_sms_id: 'sms_log_03',
        redirect_url: '',
        metadata_json: '{"order_ref":"ORD-4488"}',
        expires_at: minutesAgoIso(10),
        verified_at: minutesAgoIso(19),
        created_at: minutesAgoIso(24),
      },
      {
        id: 'inv_ts_903',
        track_id: 'TRK-2026-8836',
        user_id: DEFAULT_MERCHANT_ID,
        source_site: 'TeleSync Cloud',
        customer_name: 'Mehedi Chowdhury',
        customer_phone: '01855112200',
        provider: 'nagad',
        amount_bdt: 1650,
        status: 'verified',
        matched_trx_id: '93NG22F7K1',
        matched_sms_id: 'sms_log_08',
        redirect_url: '',
        metadata_json: '{"plan":"Cloud-Sync"}',
        expires_at: minutesAgoIso(30),
        verified_at: minutesAgoIso(36),
        created_at: minutesAgoIso(41),
      },
      {
        id: 'inv_pd_901',
        track_id: 'TRK-2026-8835',
        user_id: DEFAULT_MERCHANT_ID,
        source_site: 'PassDesk',
        customer_name: 'Nusrat Jahan',
        customer_phone: '01911223344',
        provider: 'rocket',
        amount_bdt: 1950,
        status: 'verified',
        matched_trx_id: '9841205541',
        matched_sms_id: 'sms_log_04',
        redirect_url: '',
        metadata_json: '{"order_ref":"ORD-4482"}',
        expires_at: minutesAgoIso(40),
        verified_at: minutesAgoIso(52),
        created_at: minutesAgoIso(58),
      },
      {
        id: 'inv_dhaka_900',
        track_id: 'TRK-2026-8830',
        user_id: DEFAULT_MERCHANT_ID,
        source_site: 'PassDesk',
        customer_name: 'Rafiul Alam',
        customer_phone: '01819334455',
        provider: 'nagad',
        amount_bdt: 850,
        status: 'pending',
        matched_trx_id: null,
        matched_sms_id: null,
        redirect_url: '',
        metadata_json: '{"order_ref":"ORD-4495"}',
        expires_at: minutesFromNowIso(30),
        verified_at: null,
        created_at: minutesAgoIso(7),
      },
      // Earlier-this-month verified invoices for rich Monthly Breakdown
      {
        id: 'inv_bg_m01',
        track_id: 'TRK-2026-8104',
        user_id: DEFAULT_MERCHANT_ID,
        source_site: 'BoostGrid',
        customer_name: 'Rezaul Karim',
        customer_phone: '01721112233',
        provider: 'bkash',
        amount_bdt: 28500,
        status: 'verified',
        matched_trx_id: 'BKA1M9K2Z4',
        matched_sms_id: null,
        redirect_url: '',
        metadata_json: '{}',
        expires_at: daysAgoIso(3),
        verified_at: daysAgoIso(3),
        created_at: daysAgoIso(3),
      },
      {
        id: 'inv_pd_m01',
        track_id: 'TRK-2026-8092',
        user_id: DEFAULT_MERCHANT_ID,
        source_site: 'PassDesk',
        customer_name: 'Farzana Akter',
        customer_phone: '01822334455',
        provider: 'nagad',
        amount_bdt: 16400,
        status: 'verified',
        matched_trx_id: 'NGD4K8P1W9',
        matched_sms_id: null,
        redirect_url: '',
        metadata_json: '{}',
        expires_at: daysAgoIso(4),
        verified_at: daysAgoIso(4),
        created_at: daysAgoIso(4),
      },
      {
        id: 'inv_ts_m01',
        track_id: 'TRK-2026-8077',
        user_id: DEFAULT_MERCHANT_ID,
        source_site: 'TeleSync Cloud',
        customer_name: 'Shafiq Ahmed',
        customer_phone: '01933445566',
        provider: 'rocket',
        amount_bdt: 12900,
        status: 'verified',
        matched_trx_id: '9830192844',
        matched_sms_id: null,
        redirect_url: '',
        metadata_json: '{}',
        expires_at: daysAgoIso(5),
        verified_at: daysAgoIso(5),
        created_at: daysAgoIso(5),
      },
      {
        id: 'inv_awd_m01',
        track_id: 'TRK-2026-8051',
        user_id: DEFAULT_MERCHANT_ID,
        source_site: 'Auto Web Delivery',
        customer_name: 'Kamrul Hasan',
        customer_phone: '01744556677',
        provider: 'bkash',
        amount_bdt: 34200,
        status: 'verified',
        matched_trx_id: 'BKA8Z3C6V2',
        matched_sms_id: null,
        redirect_url: '',
        metadata_json: '{}',
        expires_at: daysAgoIso(2),
        verified_at: daysAgoIso(2),
        created_at: daysAgoIso(2),
      },
      {
        id: 'inv_sylhet_310',
        track_id: 'TRK-2026-8822',
        user_id: 'usr_merchant_sylhet',
        source_site: 'WHMCS Billing Hook',
        customer_name: 'Kazi Noman',
        customer_phone: '01798112233',
        provider: 'bkash',
        amount_bdt: 4500,
        status: 'verified',
        matched_trx_id: 'BKA3M8V1N6',
        matched_sms_id: 'sms_log_06',
        redirect_url: '',
        metadata_json: '{"plan":"VPS-4GB"}',
        expires_at: minutesAgoIso(80),
        verified_at: minutesAgoIso(92),
        created_at: minutesAgoIso(100),
      },
    ],
    sms_logs: [
      {
        id: 'sms_log_01',
        device_id: 'dev_redmi_12c',
        user_id: DEFAULT_MERCHANT_ID,
        provider: 'bkash',
        sender_address: sample1.sender_address,
        sender_number: '01715442211',
        trx_id: 'BKA9X2M7Q1',
        amount_bdt: 1250,
        raw_body: sample1.raw_body,
        status: 'unused',
        matched_invoice_id: null,
        received_at: minutesAgoIso(2),
        matched_at: null,
        created_at: minutesAgoIso(2),
      },
      {
        id: 'sms_log_02',
        device_id: 'dev_redmi_12c',
        user_id: DEFAULT_MERCHANT_ID,
        provider: 'nagad',
        sender_address: sample2.sender_address,
        sender_number: '01819334455',
        trx_id: '72NG94K1P8',
        amount_bdt: 850,
        raw_body: sample2.raw_body,
        status: 'unused',
        matched_invoice_id: null,
        received_at: minutesAgoIso(5),
        matched_at: null,
        created_at: minutesAgoIso(5),
      },
      {
        id: 'sms_log_07',
        device_id: 'dev_redmi_12c',
        user_id: DEFAULT_MERCHANT_ID,
        provider: 'bkash',
        sender_address: sample7.sender_address,
        sender_number: '01733001199',
        trx_id: 'BKA6Q1L8T9',
        amount_bdt: 5200,
        raw_body: sample7.raw_body,
        status: 'matched',
        matched_invoice_id: 'inv_awd_904',
        received_at: minutesAgoIso(13),
        matched_at: minutesAgoIso(12),
        created_at: minutesAgoIso(13),
      },
      {
        id: 'sms_log_03',
        device_id: 'dev_redmi_12c',
        user_id: DEFAULT_MERCHANT_ID,
        provider: 'bkash',
        sender_address: sample3.sender_address,
        sender_number: '01711887766',
        trx_id: 'BKA7P4R9W2',
        amount_bdt: 3400,
        raw_body: sample3.raw_body,
        status: 'matched',
        matched_invoice_id: 'inv_bg_902',
        received_at: minutesAgoIso(20),
        matched_at: minutesAgoIso(19),
        created_at: minutesAgoIso(20),
      },
      {
        id: 'sms_log_08',
        device_id: 'dev_redmi_12c',
        user_id: DEFAULT_MERCHANT_ID,
        provider: 'nagad',
        sender_address: sample8.sender_address,
        sender_number: '01855112200',
        trx_id: '93NG22F7K1',
        amount_bdt: 1650,
        raw_body: sample8.raw_body,
        status: 'matched',
        matched_invoice_id: 'inv_ts_903',
        received_at: minutesAgoIso(37),
        matched_at: minutesAgoIso(36),
        created_at: minutesAgoIso(37),
      },
      {
        id: 'sms_log_04',
        device_id: 'dev_redmi_12c',
        user_id: DEFAULT_MERCHANT_ID,
        provider: 'rocket',
        sender_address: sample4.sender_address,
        sender_number: '01911223344',
        trx_id: '9841205541',
        amount_bdt: 1950,
        raw_body: sample4.raw_body,
        status: 'matched',
        matched_invoice_id: 'inv_pd_901',
        received_at: minutesAgoIso(53),
        matched_at: minutesAgoIso(52),
        created_at: minutesAgoIso(53),
      },
      {
        id: 'sms_log_05',
        device_id: 'dev_redmi_12c',
        user_id: DEFAULT_MERCHANT_ID,
        provider: 'nagad',
        sender_address: sample5.sender_address,
        sender_number: '01675990011',
        trx_id: '81NG30D5L4',
        amount_bdt: 2800,
        raw_body: sample5.raw_body,
        status: 'unused',
        matched_invoice_id: null,
        received_at: minutesAgoIso(74),
        matched_at: null,
        created_at: minutesAgoIso(74),
      },
      {
        id: 'sms_log_06',
        device_id: 'dev_realme_c53',
        user_id: 'usr_merchant_sylhet',
        provider: 'bkash',
        sender_address: sample6.sender_address,
        sender_number: '01798112233',
        trx_id: 'BKA3M8V1N6',
        amount_bdt: 4500,
        raw_body: sample6.raw_body,
        status: 'matched',
        matched_invoice_id: 'inv_sylhet_310',
        received_at: minutesAgoIso(93),
        matched_at: minutesAgoIso(92),
        created_at: minutesAgoIso(93),
      },
    ],
    webhook_logs: [
      {
        id: 'wh_log_03',
        user_id: DEFAULT_MERCHANT_ID,
        invoice_id: 'inv_awd_904',
        source_site: 'Auto Web Delivery',
        target_url: 'https://hooks.autoweb.example/takapulse',
        event_type: 'payment.verified',
        status: 'delivered',
        http_status: 200,
        signature_header: sig3,
        payload_json: whPayload3,
        response_snippet: '{"received":true}',
        attempt_count: 1,
        delivered_at: minutesAgoIso(12),
        created_at: minutesAgoIso(12),
      },
      {
        id: 'wh_log_02',
        user_id: DEFAULT_MERCHANT_ID,
        invoice_id: 'inv_pd_901',
        source_site: 'PassDesk',
        target_url: 'https://hooks.passdesk.example/billing/webhook',
        event_type: 'payment.verified',
        status: 'failed',
        http_status: 503,
        signature_header: sig2,
        payload_json: whPayload2,
        response_snippet: 'Service Unavailable (site briefly offline during deploy)',
        attempt_count: 1,
        delivered_at: null,
        created_at: minutesAgoIso(52),
      },
      {
        id: 'wh_log_01',
        user_id: DEFAULT_MERCHANT_ID,
        invoice_id: 'inv_bg_902',
        source_site: 'BoostGrid',
        target_url: 'https://hooks.boostgrid.example/takapulse',
        event_type: 'payment.verified',
        status: 'delivered',
        http_status: 200,
        signature_header: sig1,
        payload_json: whPayload1,
        response_snippet: '{"received":true}',
        attempt_count: 1,
        delivered_at: minutesAgoIso(19),
        created_at: minutesAgoIso(19),
      },
    ],
    fraud_blacklist: [
      {
        id: 'blk_01',
        entry_type: 'sender',
        value: '01700998877',
        reason: 'Repeated fake SMS spoofing attempts',
        blocked_by: 'admin',
        created_at: daysAgoIso(2),
      },
      {
        id: 'blk_02',
        entry_type: 'trx_id',
        value: 'FAKE9911AA',
        reason: 'Disputed chargeback TrxID reused across sites',
        blocked_by: 'admin',
        created_at: daysAgoIso(1),
      },
    ],
    fraud_attempts: [
      {
        id: 'frd_01',
        ip_address: '103.144.201.42',
        invoice_id: 'inv_demo_bkash_01',
        trx_id: 'BKA7P4R9W2',
        provider: 'bkash',
        reason: 'Repeated duplicate TrxID claim attempts (3x in 2m)',
        flagged: true,
        cooldown_until: minutesAgoIso(4),
        created_at: minutesAgoIso(6),
      },
    ],
    used_bep20_txs: [],
    subscription_payments: [
      {
        id: 'subpay_demo_01',
        user_id: 'usr_merchant_sylhet',
        plan_name: DEFAULT_PLAN_NAME,
        provider: 'bkash',
        amount_bdt: DEFAULT_MONTHLY_PRICE_BDT,
        trx_id: 'BKA5R9M2X4',
        sender_number: '01799001122',
        status: 'pending',
        admin_note: '',
        reviewed_at: null,
        created_at: minutesAgoIso(35),
      },
    ],
    gateway_settings: {
      bep20_wallet_address: DEFAULT_BEP20_WALLET_ADDRESS,
      bep20_api_url: '',
      usdt_bdt_rate: DEFAULT_USDT_BDT_RATE,
      site_name: DEFAULT_SITE_NAME,
      site_tagline: DEFAULT_SITE_TAGLINE,
      site_url: '',
      logo_url: '',
      favicon_url: '',
      google_auth_enabled: false,
      google_client_id: '',
      google_client_secret_enc: '',
      updated_at: minutesAgoIso(18),
    },
    settings: {
      takapulse_enabled: { value: '0', updated_at: minutesAgoIso(18) },
      takapulse_base_url: { value: '', updated_at: minutesAgoIso(18) },
      takapulse_brand_key: { value: '', updated_at: minutesAgoIso(18) },
      manual_bkash_enabled: { value: '1', updated_at: minutesAgoIso(18) },
      manual_bkash_number: { value: '01712345678', updated_at: minutesAgoIso(18) },
      manual_nagad_enabled: { value: '1', updated_at: minutesAgoIso(18) },
      manual_nagad_number: { value: '01812345678', updated_at: minutesAgoIso(18) },
      manual_rocket_enabled: { value: '1', updated_at: minutesAgoIso(18) },
      manual_rocket_number: { value: '019123456789', updated_at: minutesAgoIso(18) },
    },
  };

  globalMemory.__takapulseMemoryStoreV2 = store;
  return store;
}

export interface CreateInvoiceInput {
  userId: string;
  sourceSite?: string;
  method?: PaymentMethod;
  provider: PaymentProvider;
  amountBdt: number;
  amountUsdt?: number;
  customerName?: string;
  customerPhone?: string;
  redirectUrl?: string;
  expiresInMinutes?: number;
  metadata?: Record<string, unknown>;
}

export interface VerifyPaymentInput {
  invoiceIdOrTrackId?: string;
  trxId: string;
  amountBdt: number;
  provider: PaymentProvider;
  userId?: string;
  clientIp?: string;
}

export interface VerifyPaymentResult {
  ok: boolean;
  code: number;
  error?: string;
  cooldown_seconds?: number;
  invoice?: InvoiceRecord;
  sms?: SmsLogRecord;
}

export class GatewayRepository {
  private readonly db?: D1DatabaseLike;

  constructor(db?: D1DatabaseLike) {
    this.db = db;
  }

  async resolveApiKey(rawApiKey: string): Promise<{ apiKey: ApiKeyRecord; user: UserRecord } | null> {
    const hash = await sha256Hex(rawApiKey.trim());

    if (this.db) {
      const apiKey = await this.db
        .prepare('SELECT * FROM api_keys WHERE key_hash = ? AND status = ? LIMIT 1')
        .bind(hash, 'active')
        .first<ApiKeyRecord>();
      if (!apiKey) return null;

      const user = await this.db
        .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
        .bind(apiKey.user_id)
        .first<UserRecord>();
      if (!user) return null;

      const now = nowIso();
      await this.db
        .prepare('UPDATE api_keys SET requests_today = requests_today + 1, last_used_at = ? WHERE id = ?')
        .bind(now, apiKey.id)
        .run();

      return { apiKey: { ...apiKey, requests_today: apiKey.requests_today + 1, last_used_at: now }, user };
    }

    const store = await getMemoryStore();
    const apiKey = store.api_keys.find((k) => k.key_hash === hash && k.status === 'active');
    if (!apiKey) return null;
    const user = store.users.find((u) => u.id === apiKey.user_id);
    if (!user) return null;
    apiKey.requests_today += 1;
    apiKey.last_used_at = nowIso();
    return { apiKey, user };
  }

  async resolveDeviceToken(rawToken: string): Promise<PayDeviceRecord | null> {
    const hash = await sha256Hex(rawToken.trim());
    if (this.db) {
      return this.db
        .prepare('SELECT * FROM pay_devices WHERE device_token_hash = ? AND status != ? LIMIT 1')
        .bind(hash, 'revoked')
        .first<PayDeviceRecord>();
    }
    const store = await getMemoryStore();
    return store.pay_devices.find((d) => d.device_token_hash === hash && d.status !== 'revoked') ?? null;
  }

  async isBlacklisted(entryType: BlacklistEntryType, rawValue: string): Promise<FraudBlacklistRecord | null> {
    const normalized = entryType === 'trx_id' ? normalizeTrxId(rawValue) : normalizeBdPhone(rawValue);
    if (!normalized) return null;

    if (this.db) {
      return this.db
        .prepare('SELECT * FROM fraud_blacklist WHERE entry_type = ? AND value = ? LIMIT 1')
        .bind(entryType, normalized)
        .first<FraudBlacklistRecord>();
    }

    const store = await getMemoryStore();
    return store.fraud_blacklist.find((b) => b.entry_type === entryType && b.value === normalized) ?? null;
  }

  async addBlacklistEntry(
    entryType: BlacklistEntryType,
    rawValue: string,
    reason: string
  ): Promise<{ ok: true; entry: FraudBlacklistRecord } | { ok: false; code: number; error: string }> {
    const normalized = entryType === 'trx_id' ? normalizeTrxId(rawValue) : normalizeBdPhone(rawValue);
    if (!normalized || normalized.length < 6) {
      return { ok: false, code: 400, error: 'Provide a valid phone number or TrxID.' };
    }
    const id = generateShortId('blk');
    const createdAt = nowIso();

    if (this.db) {
      const existing = await this.isBlacklisted(entryType, normalized);
      if (existing) {
        return { ok: false, code: 409, error: `${normalized} is already blacklisted.` };
      }
      await this.db
        .prepare(
          `INSERT INTO fraud_blacklist (id, entry_type, value, reason, blocked_by, created_at)
           VALUES (?, ?, ?, ?, 'admin', ?)`
        )
        .bind(id, entryType, normalized, reason.trim() || 'Flagged by admin', createdAt)
        .run();

      return {
        ok: true,
        entry: {
          id,
          entry_type: entryType,
          value: normalized,
          reason: reason.trim() || 'Flagged by admin',
          blocked_by: 'admin',
          created_at: createdAt,
        },
      };
    }

    const store = await getMemoryStore();
    const exists = store.fraud_blacklist.find((b) => b.entry_type === entryType && b.value === normalized);
    if (exists) {
      return { ok: false, code: 409, error: `${normalized} is already blacklisted.` };
    }
    const entry: FraudBlacklistRecord = {
      id,
      entry_type: entryType,
      value: normalized,
      reason: reason.trim() || 'Flagged by admin',
      blocked_by: 'admin',
      created_at: createdAt,
    };
    store.fraud_blacklist.unshift(entry);
    return { ok: true, entry };
  }

  async removeBlacklistEntry(id: string): Promise<boolean> {
    if (this.db) {
      const res = await this.db.prepare('DELETE FROM fraud_blacklist WHERE id = ?').bind(id).run();
      return (res.meta.changes ?? 0) > 0;
    }
    const store = await getMemoryStore();
    const idx = store.fraud_blacklist.findIndex((b) => b.id === id);
    if (idx === -1) return false;
    store.fraud_blacklist.splice(idx, 1);
    return true;
  }

  async checkVerifyCooldown(ipAddress: string, invoiceRef: string): Promise<{ blocked: boolean; remainingSeconds: number }> {
    const nowMs = Date.now();
    if (this.db) {
      const latest = await this.db
        .prepare(
          `SELECT cooldown_until FROM fraud_attempts
           WHERE ip_address = ? AND (invoice_id = ? OR ? = '') AND cooldown_until IS NOT NULL
           ORDER BY created_at DESC LIMIT 1`
        )
        .bind(ipAddress, invoiceRef, invoiceRef)
        .first<{ cooldown_until: string | null }>();
      if (latest?.cooldown_until) {
        const untilMs = new Date(latest.cooldown_until).getTime();
        if (untilMs > nowMs) {
          return { blocked: true, remainingSeconds: Math.ceil((untilMs - nowMs) / 1000) };
        }
      }
      return { blocked: false, remainingSeconds: 0 };
    }

    const store = await getMemoryStore();
    const active = store.fraud_attempts.find(
      (a) =>
        a.ip_address === ipAddress &&
        (!invoiceRef || a.invoice_id === invoiceRef) &&
        a.cooldown_until &&
        new Date(a.cooldown_until).getTime() > nowMs
    );
    if (active?.cooldown_until) {
      return {
        blocked: true,
        remainingSeconds: Math.ceil((new Date(active.cooldown_until).getTime() - nowMs) / 1000),
      };
    }
    return { blocked: false, remainingSeconds: 0 };
  }

  async recordFailedVerifyAttempt(input: {
    ipAddress: string;
    invoiceId: string;
    trxId: string;
    provider: PaymentProvider;
    reason: string;
    forceFlag?: boolean;
  }): Promise<{ flagged: boolean; cooldownSeconds: number }> {
    const nowMs = Date.now();
    const windowCutoff = new Date(nowMs - COOLDOWN_WINDOW_MS).toISOString();
    const id = generateShortId('frd');
    const createdAt = new Date(nowMs).toISOString();

    let recentCount = 0;
    if (this.db) {
      const countRow = await this.db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM fraud_attempts
           WHERE ip_address = ? AND invoice_id = ? AND created_at >= ?`
        )
        .bind(input.ipAddress, input.invoiceId, windowCutoff)
        .first<{ cnt: number }>();
      recentCount = Number(countRow?.cnt ?? 0) + 1;
    } else {
      const store = await getMemoryStore();
      recentCount =
        store.fraud_attempts.filter(
          (a) =>
            a.ip_address === input.ipAddress &&
            a.invoice_id === input.invoiceId &&
            a.created_at >= windowCutoff
        ).length + 1;
    }

    const shouldFlag = Boolean(input.forceFlag) || recentCount >= FAILED_ATTEMPT_THRESHOLD;
    const cooldownUntil = shouldFlag ? new Date(nowMs + COOLDOWN_DURATION_MS).toISOString() : null;
    const cooldownSeconds = shouldFlag ? Math.ceil(COOLDOWN_DURATION_MS / 1000) : 0;

    if (this.db) {
      await this.db
        .prepare(
          `INSERT INTO fraud_attempts
           (id, ip_address, invoice_id, trx_id, provider, reason, flagged, cooldown_until, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          input.ipAddress,
          input.invoiceId,
          input.trxId,
          input.provider,
          input.reason,
          shouldFlag ? 1 : 0,
          cooldownUntil,
          createdAt
        )
        .run();
    } else {
      const store = await getMemoryStore();
      store.fraud_attempts.unshift({
        id,
        ip_address: input.ipAddress,
        invoice_id: input.invoiceId,
        trx_id: input.trxId,
        provider: input.provider,
        reason: input.reason,
        flagged: shouldFlag,
        cooldown_until: cooldownUntil,
        created_at: createdAt,
      });
      if (store.fraud_attempts.length > 100) {
        store.fraud_attempts.length = 100;
      }
    }

    return { flagged: shouldFlag, cooldownSeconds };
  }

  async getOrCreateSessionSigningSecret(): Promise<string | undefined> {
    const g = globalThis as unknown as { __tpPersistedSessionSecret?: string };
    if (g.__tpPersistedSessionSecret) {
      return g.__tpPersistedSessionSecret;
    }
    if (this.db) {
      try {
        const existing = await this.db
          .prepare('SELECT value FROM settings WHERE key = ? LIMIT 1')
          .bind('session_signing_secret')
          .first<{ value: string }>();
        if (existing?.value && existing.value.trim().length >= 32) {
          g.__tpPersistedSessionSecret = existing.value.trim();
          return g.__tpPersistedSessionSecret;
        }
        const generated = generateToken('tp_sess', 24);
        await this.db
          .prepare(
            `INSERT OR IGNORE INTO settings (key, value, updated_at)
             VALUES (?, ?, ?)`
          )
          .bind('session_signing_secret', generated, nowIso())
          .run();
        const confirmed = await this.db
          .prepare('SELECT value FROM settings WHERE key = ? LIMIT 1')
          .bind('session_signing_secret')
          .first<{ value: string }>();
        const finalVal = confirmed?.value?.trim() || generated;
        g.__tpPersistedSessionSecret = finalVal;
        return finalVal;
      } catch {
        return undefined;
      }
    }
    const store = await getMemoryStore();
    if (!store.settings.session_signing_secret?.value) {
      store.settings.session_signing_secret = {
        value: generateToken('tp_sess', 24),
        updated_at: nowIso(),
      };
    }
    g.__tpPersistedSessionSecret = store.settings.session_signing_secret.value;
    return g.__tpPersistedSessionSecret;
  }

  async getMerchantSmsLogs(userId: string): Promise<SmsLogRecord[]> {
    if (this.db) {
      const res = await this.db
        .prepare('SELECT * FROM sms_logs WHERE user_id = ? ORDER BY received_at DESC LIMIT 100')
        .bind(userId)
        .all<SmsLogRecord>()
        .catch(() => ({ results: [] as SmsLogRecord[], success: true, meta: {} }));
      return res.results ?? [];
    }
    const store = await getMemoryStore();
    return [...store.sms_logs.filter((s) => s.user_id === userId)].sort((a, b) =>
      b.received_at.localeCompare(a.received_at)
    );
  }

  async getMerchantOverview(userId: string, baseUrl: string): Promise<MerchantOverviewResponse> {
    const adminPaySettings = await this.getPaymentGatewaySettingsAdmin().catch(() => ({
      takapulse_enabled: false,
      takapulse_base_url: '',
      has_brand_key: false,
      manual_bkash_enabled: true,
      manual_bkash_number: '01712345678',
      manual_nagad_enabled: true,
      manual_nagad_number: '01812345678',
      manual_rocket_enabled: true,
      manual_rocket_number: '019123456789',
      updated_at: nowIso(),
    }));
    const billingNumbers = {
      bkash: adminPaySettings.manual_bkash_number || '01712345678',
      nagad: adminPaySettings.manual_nagad_number || '01812345678',
      rocket: adminPaySettings.manual_rocket_number || '019123456789',
    };

    if (this.db) {
      const user = await this.db
        .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
        .bind(userId)
        .first<UserRecord>();
      if (!user) {
        throw new Error('Merchant account not found.');
      }

      const [keysRes, devicesRes, smsRes, invRes, whRes, subPayRes] = await Promise.all([
        this.db
          .prepare('SELECT * FROM api_keys WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
          .bind(userId)
          .all<ApiKeyRecord>()
          .catch(() => ({ results: [] as ApiKeyRecord[], success: true, meta: {} })),
        this.db
          .prepare('SELECT * FROM pay_devices WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
          .bind(userId)
          .all<PayDeviceRecord>()
          .catch(() => ({ results: [] as PayDeviceRecord[], success: true, meta: {} })),
        this.db
          .prepare('SELECT * FROM sms_logs WHERE user_id = ? ORDER BY received_at DESC LIMIT 60')
          .bind(userId)
          .all<SmsLogRecord>()
          .catch(() => ({ results: [] as SmsLogRecord[], success: true, meta: {} })),
        this.db
          .prepare('SELECT * FROM invoices WHERE user_id = ? ORDER BY created_at DESC LIMIT 80')
          .bind(userId)
          .all<InvoiceRecord>()
          .catch(() => ({ results: [] as InvoiceRecord[], success: true, meta: {} })),
        this.db
          .prepare('SELECT * FROM webhook_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
          .bind(userId)
          .all<WebhookLogRecord>()
          .catch(() => ({ results: [] as WebhookLogRecord[], success: true, meta: {} })),
        this.db
          .prepare('SELECT * FROM subscription_payments WHERE user_id = ? ORDER BY created_at DESC LIMIT 15')
          .bind(userId)
          .all<SubscriptionPaymentRecord>()
          .catch(() => ({ results: [] as SubscriptionPaymentRecord[], success: true, meta: {} })),
      ]);

      return this.buildMerchantOverviewPayload(
        user,
        keysRes.results ?? [],
        devicesRes.results ?? [],
        smsRes.results ?? [],
        invRes.results ?? [],
        whRes.results ?? [],
        subPayRes.results ?? [],
        billingNumbers,
        baseUrl
      );
    }

    const store = await getMemoryStore();
    const user = store.users.find((u) => u.id === userId);
    if (!user) {
      throw new Error('Merchant account not found.');
    }
    return this.buildMerchantOverviewPayload(
      user,
      store.api_keys.filter((k) => k.user_id === user.id),
      store.pay_devices.filter((d) => d.user_id === user.id),
      [...store.sms_logs.filter((s) => s.user_id === user.id)].sort((a, b) => b.received_at.localeCompare(a.received_at)),
      [...store.invoices.filter((i) => i.user_id === user.id)].sort((a, b) => b.created_at.localeCompare(a.created_at)),
      [...store.webhook_logs.filter((w) => w.user_id === user.id)].sort((a, b) => b.created_at.localeCompare(a.created_at)),
      [...store.subscription_payments.filter((p) => p.user_id === user.id)].sort((a, b) => b.created_at.localeCompare(a.created_at)),
      billingNumbers,
      baseUrl
    );
  }

  private buildMerchantOverviewPayload(
    user: UserRecord,
    apiKeys: ApiKeyRecord[],
    devices: PayDeviceRecord[],
    smsLogs: SmsLogRecord[],
    invoices: InvoiceRecord[],
    webhookLogs: WebhookLogRecord[],
    subPayments: SubscriptionPaymentRecord[],
    billingNumbers: { bkash: string; nagad: string; rocket: string },
    baseUrl: string
  ): MerchantOverviewResponse {
    const dailyVerifiedBdt = invoices
      .filter((inv) => inv.status === 'verified' && inv.verified_at && isSameUtcDay(inv.verified_at))
      .reduce((acc, inv) => acc + Number(inv.amount_bdt), 0);

    const monthlyVerifiedBdt = invoices
      .filter((inv) => inv.status === 'verified' && inv.verified_at && isSameUtcMonth(inv.verified_at))
      .reduce((acc, inv) => acc + Number(inv.amount_bdt), 0);

    const matchedCount = smsLogs.filter((s) => s.status === 'matched' || s.status === 'manual').length;
    const unmatchedCount = smsLogs.filter((s) => s.status === 'unused').length;
    const pendingInvoices = invoices.filter((i) => i.status === 'pending').length;
    const onlineDevices = devices.filter((d) => d.status === 'online').length;
    const apiRequestsToday = apiKeys.reduce((acc, k) => acc + Number(k.requests_today || 0), 0);
    const failedWebhooks = webhookLogs.filter((w) => w.status === 'failed').length;

    // Multi-site revenue breakdown across connected websites
    const siteMap = new Map<string, SiteRevenueSummary>();
    for (const key of apiKeys) {
      if (!siteMap.has(key.label)) {
        siteMap.set(key.label, {
          site_name: key.label,
          key_prefix: key.key_prefix,
          status: key.status,
          daily_verified_bdt: 0,
          monthly_verified_bdt: 0,
          verified_count_today: 0,
          verified_count_month: 0,
          api_requests_today: Number(key.requests_today || 0),
        });
      } else {
        const entry = siteMap.get(key.label)!;
        entry.api_requests_today += Number(key.requests_today || 0);
        if (key.status === 'active') entry.status = 'active';
      }
    }

    for (const inv of invoices) {
      if (inv.status !== 'verified' || !inv.verified_at) continue;
      const siteName = inv.source_site || 'Direct Checkout';
      if (!siteMap.has(siteName)) {
        siteMap.set(siteName, {
          site_name: siteName,
          key_prefix: 'tp_live',
          status: 'active',
          daily_verified_bdt: 0,
          monthly_verified_bdt: 0,
          verified_count_today: 0,
          verified_count_month: 0,
          api_requests_today: 0,
        });
      }
      const bucket = siteMap.get(siteName)!;
      if (isSameUtcMonth(inv.verified_at)) {
        bucket.monthly_verified_bdt = Math.round((bucket.monthly_verified_bdt + Number(inv.amount_bdt)) * 100) / 100;
        bucket.verified_count_month += 1;
      }
      if (isSameUtcDay(inv.verified_at)) {
        bucket.daily_verified_bdt = Math.round((bucket.daily_verified_bdt + Number(inv.amount_bdt)) * 100) / 100;
        bucket.verified_count_today += 1;
      }
    }

    const siteRevenues = Array.from(siteMap.values()).sort(
      (a, b) => b.monthly_verified_bdt - a.monthly_verified_bdt
    );

    const { webhook_secret, ...safeUser } = user;
    const normalizedBase = baseUrl.replace(/\/$/, '');
    const planState = computeUserPlanState(user);
    const subscription: MerchantSubscriptionSummary = {
      ...planState,
      monthly_price_bdt: DEFAULT_MONTHLY_PRICE_BDT,
      payment_numbers: billingNumbers,
      recent_payments: subPayments,
    };

    return {
      merchant: {
        ...safeUser,
        webhook_secret_preview: webhook_secret ? `${webhook_secret.slice(0, 10)}••••` : 'Not set',
      },
      subscription,
      stats: {
        daily_verified_bdt: Math.round(dailyVerifiedBdt * 100) / 100,
        monthly_verified_bdt: Math.round(monthlyVerifiedBdt * 100) / 100,
        matched_count: matchedCount,
        unmatched_count: unmatchedCount,
        pending_invoices: pendingInvoices,
        online_devices: onlineDevices,
        total_devices: devices.length,
        api_requests_today: apiRequestsToday,
        failed_webhooks: failedWebhooks,
      },
      site_revenues: siteRevenues,
      api_keys: apiKeys.map(({ key_hash: _ignored, ...rest }) => rest),
      devices: devices.map(({ device_token_hash: _ignored, ...rest }) => rest),
      sms_logs: smsLogs,
      invoices,
      webhook_logs: webhookLogs,
      webhook_endpoint: `${normalizedBase}/api/webhook/sms`,
      heartbeat_endpoint: `${normalizedBase}/api/webhook/heartbeat`,
    };
  }

  async updateMerchantSettings(
    userId: string,
    patch: {
      business_name?: string;
      bkash_number?: string;
      nagad_number?: string;
      rocket_number?: string;
      webhook_url?: string;
    }
  ): Promise<UserRecord> {
    const updatedAt = nowIso();
    if (this.db) {
      await this.db
        .prepare(
          `UPDATE users
           SET business_name = COALESCE(?, business_name),
               bkash_number = COALESCE(?, bkash_number),
               nagad_number = COALESCE(?, nagad_number),
               rocket_number = COALESCE(?, rocket_number),
               webhook_url = COALESCE(?, webhook_url),
               updated_at = ?
           WHERE id = ?`
        )
        .bind(
          patch.business_name ?? null,
          patch.bkash_number ?? null,
          patch.nagad_number ?? null,
          patch.rocket_number ?? null,
          patch.webhook_url ?? null,
          updatedAt,
          userId
        )
        .run();

      const updated = await this.db
        .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
        .bind(userId)
        .first<UserRecord>();
      if (!updated) throw new Error('Merchant not found.');
      return updated;
    }

    const store = await getMemoryStore();
    const user = store.users.find((u) => u.id === userId) ?? store.users[0];
    if (patch.business_name !== undefined) user.business_name = patch.business_name;
    if (patch.bkash_number !== undefined) user.bkash_number = patch.bkash_number;
    if (patch.nagad_number !== undefined) user.nagad_number = patch.nagad_number;
    if (patch.rocket_number !== undefined) user.rocket_number = patch.rocket_number;
    if (patch.webhook_url !== undefined) user.webhook_url = patch.webhook_url;
    user.updated_at = updatedAt;
    return user;
  }

  async createOrRotateApiKey(
    userId: string,
    label: string,
    rotateKeyId?: string
  ): Promise<{ apiKey: Omit<ApiKeyRecord, 'key_hash'>; rawKey: string }> {
    const rawKey = generateToken('tp_live', 20);
    const keyHash = await sha256Hex(rawKey);
    const keyPrefix = rawKey.slice(0, 12);
    const id = generateShortId('key');
    const createdAt = nowIso();

    if (this.db) {
      if (rotateKeyId) {
        await this.db
          .prepare('UPDATE api_keys SET status = ?, revoked_at = ? WHERE id = ? AND user_id = ?')
          .bind('revoked', createdAt, rotateKeyId, userId)
          .run();
      }
      await this.db
        .prepare(
          `INSERT INTO api_keys (id, user_id, label, key_prefix, key_hash, status, requests_today, created_at)
           VALUES (?, ?, ?, ?, ?, 'active', 0, ?)`
        )
        .bind(id, userId, label, keyPrefix, keyHash, createdAt)
        .run();

      return {
        rawKey,
        apiKey: {
          id,
          user_id: userId,
          label,
          key_prefix: keyPrefix,
          status: 'active',
          requests_today: 0,
          last_used_at: null,
          created_at: createdAt,
          revoked_at: null,
        },
      };
    }

    const store = await getMemoryStore();
    if (rotateKeyId) {
      const existing = store.api_keys.find((k) => k.id === rotateKeyId && k.user_id === userId);
      if (existing) {
        existing.status = 'revoked';
        existing.revoked_at = createdAt;
      }
    }

    const record: ApiKeyRecord = {
      id,
      user_id: userId,
      label,
      key_prefix: keyPrefix,
      key_hash: keyHash,
      status: 'active',
      requests_today: 0,
      last_used_at: null,
      created_at: createdAt,
      revoked_at: null,
    };
    store.api_keys.unshift(record);
    const { key_hash: _ignored, ...safeKey } = record;
    return { rawKey, apiKey: safeKey };
  }

  async revokeApiKey(userId: string, keyId: string): Promise<boolean> {
    const revokedAt = nowIso();
    if (this.db) {
      const res = await this.db
        .prepare('UPDATE api_keys SET status = ?, revoked_at = ? WHERE id = ? AND user_id = ? AND status = ?')
        .bind('revoked', revokedAt, keyId, userId, 'active')
        .run();
      return (res.meta.changes ?? 0) > 0;
    }

    const store = await getMemoryStore();
    const target = store.api_keys.find((k) => k.id === keyId && k.user_id === userId && k.status === 'active');
    if (!target) return false;
    target.status = 'revoked';
    target.revoked_at = revokedAt;
    return true;
  }

  async registerDevice(
    userId: string,
    deviceName: string,
    simSlot: string
  ): Promise<{ device: Omit<PayDeviceRecord, 'device_token_hash'>; rawToken: string }> {
    const rawToken = generateToken('tp_dev', 20);
    const tokenHash = await sha256Hex(rawToken);
    const tokenPrefix = rawToken.slice(0, 12);
    const id = generateShortId('dev');
    const now = nowIso();

    if (this.db) {
      await this.db
        .prepare(
          `INSERT INTO pay_devices
           (id, user_id, device_name, sim_slot, device_token_hash, token_prefix, status, battery_level, app_version, sms_received_count, last_heartbeat_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'online', 100, '2.4.2', 0, ?, ?)`
        )
        .bind(id, userId, deviceName, simSlot, tokenHash, tokenPrefix, now, now)
        .run();

      return {
        rawToken,
        device: {
          id,
          user_id: userId,
          device_name: deviceName,
          sim_slot: simSlot,
          token_prefix: tokenPrefix,
          status: 'online',
          battery_level: 100,
          app_version: '2.4.2',
          sms_received_count: 0,
          last_heartbeat_at: now,
          created_at: now,
        },
      };
    }

    const store = await getMemoryStore();
    const record: PayDeviceRecord = {
      id,
      user_id: userId,
      device_name: deviceName,
      sim_slot: simSlot,
      device_token_hash: tokenHash,
      token_prefix: tokenPrefix,
      status: 'online',
      battery_level: 100,
      app_version: '2.4.2',
      sms_received_count: 0,
      last_heartbeat_at: now,
      created_at: now,
    };
    store.pay_devices.unshift(record);
    const { device_token_hash: _ignored, ...safeDevice } = record;
    return { rawToken, device: safeDevice };
  }

  async rotateDeviceToken(
    userId: string,
    deviceId: string
  ): Promise<{ device: Omit<PayDeviceRecord, 'device_token_hash'>; rawToken: string } | null> {
    const rawToken = generateToken('tp_dev', 20);
    const tokenHash = await sha256Hex(rawToken);
    const tokenPrefix = rawToken.slice(0, 12);
    const now = nowIso();

    if (this.db) {
      const res = await this.db
        .prepare(
          `UPDATE pay_devices
           SET device_token_hash = ?, token_prefix = ?, last_heartbeat_at = ?, status = 'online'
           WHERE id = ? AND user_id = ?`
        )
        .bind(tokenHash, tokenPrefix, now, deviceId, userId)
        .run();
      if ((res.meta.changes ?? 0) === 0) return null;
      const updated = await this.db
        .prepare('SELECT * FROM pay_devices WHERE id = ? LIMIT 1')
        .bind(deviceId)
        .first<PayDeviceRecord>();
      if (!updated) return null;
      const { device_token_hash: _ignored, ...safeDevice } = updated;
      return { rawToken, device: safeDevice };
    }

    const store = await getMemoryStore();
    const target = store.pay_devices.find((d) => d.id === deviceId && d.user_id === userId);
    if (!target) return null;
    target.device_token_hash = tokenHash;
    target.token_prefix = tokenPrefix;
    target.last_heartbeat_at = now;
    target.status = 'online';
    const { device_token_hash: _ignored, ...safeDevice } = target;
    return { rawToken, device: safeDevice };
  }

  async recordDeviceHeartbeat(
    deviceId: string,
    batteryLevel?: number,
    appVersion?: string
  ): Promise<PayDeviceRecord | null> {
    const now = nowIso();
    const safeBattery =
      typeof batteryLevel === 'number' && Number.isFinite(batteryLevel)
        ? Math.max(0, Math.min(100, Math.round(batteryLevel)))
        : undefined;

    if (this.db) {
      await this.db
        .prepare(
          `UPDATE pay_devices
           SET status = 'online',
               battery_level = COALESCE(?, battery_level),
               app_version = COALESCE(?, app_version),
               last_heartbeat_at = ?
           WHERE id = ? AND status != 'revoked'`
        )
        .bind(safeBattery ?? null, appVersion ?? null, now, deviceId)
        .run();
      return this.db.prepare('SELECT * FROM pay_devices WHERE id = ? LIMIT 1').bind(deviceId).first<PayDeviceRecord>();
    }

    const store = await getMemoryStore();
    const device = store.pay_devices.find((d) => d.id === deviceId && d.status !== 'revoked');
    if (!device) return null;
    device.status = 'online';
    if (safeBattery !== undefined) device.battery_level = safeBattery;
    if (appVersion) device.app_version = appVersion;
    device.last_heartbeat_at = now;
    return device;
  }

  async setDeviceStatusAdmin(deviceId: string, status: DeviceStatus): Promise<PayDeviceRecord | null> {
    const now = nowIso();
    if (this.db) {
      const res = await this.db
        .prepare(
          `UPDATE pay_devices
           SET status = ?, last_heartbeat_at = CASE WHEN ? = 'online' THEN ? ELSE last_heartbeat_at END
           WHERE id = ?`
        )
        .bind(status, status, now, deviceId)
        .run();
      if ((res.meta.changes ?? 0) === 0) return null;
      return this.db.prepare('SELECT * FROM pay_devices WHERE id = ? LIMIT 1').bind(deviceId).first<PayDeviceRecord>();
    }

    const store = await getMemoryStore();
    const device = store.pay_devices.find((d) => d.id === deviceId);
    if (!device) return null;
    device.status = status;
    if (status === 'online') {
      device.last_heartbeat_at = now;
    }
    return device;
  }

  async ingestSms(input: {
    deviceId: string;
    userId: string;
    provider: PaymentProvider;
    senderAddress: string;
    senderNumber: string;
    trxId: string;
    amountBdt: number;
    rawBody: string;
  }): Promise<{ ok: true; sms: SmsLogRecord } | { ok: false; error: string; code: number }> {
    const normalizedTrx = normalizeTrxId(input.trxId);
    const normalizedSender = normalizeBdPhone(input.senderNumber);

    const blockedSender = await this.isBlacklisted('sender', normalizedSender);
    if (blockedSender) {
      return {
        ok: false,
        code: 403,
        error: `Sender ${normalizedSender} is blacklisted (${blockedSender.reason}).`,
      };
    }

    const blockedTrx = await this.isBlacklisted('trx_id', normalizedTrx);
    if (blockedTrx) {
      return {
        ok: false,
        code: 403,
        error: `TrxID ${normalizedTrx} is blacklisted (${blockedTrx.reason}).`,
      };
    }

    const id = generateShortId('sms');
    const now = nowIso();

    if (this.db) {
      const existing = await this.db
        .prepare('SELECT id FROM sms_logs WHERE trx_id = ? AND provider = ? LIMIT 1')
        .bind(normalizedTrx, input.provider)
        .first<{ id: string }>();
      if (existing) {
        return { ok: false, code: 409, error: `Duplicate TrxID ${normalizedTrx} already received.` };
      }

      await this.db
        .prepare(
          `INSERT INTO sms_logs
           (id, device_id, user_id, provider, sender_address, sender_number, trx_id, amount_bdt, raw_body, status, received_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'unused', ?, ?)`
        )
        .bind(
          id,
          input.deviceId,
          input.userId,
          input.provider,
          input.senderAddress,
          normalizedSender || input.senderNumber,
          normalizedTrx,
          input.amountBdt,
          input.rawBody,
          now,
          now
        )
        .run();

      await this.db
        .prepare(
          `UPDATE pay_devices
           SET sms_received_count = sms_received_count + 1, status = 'online', last_heartbeat_at = ?
           WHERE id = ?`
        )
        .bind(now, input.deviceId)
        .run();

      return {
        ok: true,
        sms: {
          id,
          device_id: input.deviceId,
          user_id: input.userId,
          provider: input.provider,
          sender_address: input.senderAddress,
          sender_number: normalizedSender || input.senderNumber,
          trx_id: normalizedTrx,
          amount_bdt: input.amountBdt,
          raw_body: input.rawBody,
          status: 'unused',
          matched_invoice_id: null,
          received_at: now,
          matched_at: null,
          created_at: now,
        },
      };
    }

    const store = await getMemoryStore();
    const duplicate = store.sms_logs.find(
      (s) => s.trx_id === normalizedTrx && s.provider === input.provider
    );
    if (duplicate) {
      return { ok: false, code: 409, error: `Duplicate TrxID ${normalizedTrx} already received.` };
    }

    const sms: SmsLogRecord = {
      id,
      device_id: input.deviceId,
      user_id: input.userId,
      provider: input.provider,
      sender_address: input.senderAddress,
      sender_number: normalizedSender || input.senderNumber,
      trx_id: normalizedTrx,
      amount_bdt: input.amountBdt,
      raw_body: input.rawBody,
      status: 'unused',
      matched_invoice_id: null,
      received_at: now,
      matched_at: null,
      created_at: now,
    };
    store.sms_logs.unshift(sms);
    const device = store.pay_devices.find((d) => d.id === input.deviceId);
    if (device) {
      device.sms_received_count += 1;
      device.status = 'online';
      device.last_heartbeat_at = now;
    }

    return { ok: true, sms };
  }

  private toPublicSettings(raw: StoredGatewaySettingsRecord): GatewaySettingsRecord {
    return {
      bep20_wallet_address: raw.bep20_wallet_address || DEFAULT_BEP20_WALLET_ADDRESS,
      bep20_api_url: raw.bep20_api_url || '',
      usdt_bdt_rate: Number(raw.usdt_bdt_rate) > 0 ? Number(raw.usdt_bdt_rate) : DEFAULT_USDT_BDT_RATE,
      site_name: raw.site_name?.trim() || DEFAULT_SITE_NAME,
      site_tagline: raw.site_tagline?.trim() || DEFAULT_SITE_TAGLINE,
      site_url: raw.site_url || '',
      logo_url: raw.logo_url || '',
      favicon_url: raw.favicon_url || '',
      google_auth_enabled: Boolean(raw.google_auth_enabled),
      google_client_id: raw.google_client_id || '',
      google_client_secret_configured: Boolean(raw.google_client_secret_enc && raw.google_client_secret_enc.length > 0),
      updated_at: raw.updated_at || nowIso(),
    };
  }

  async getStoredGatewaySettings(): Promise<StoredGatewaySettingsRecord> {
    if (this.db) {
      try {
        const row = await this.db
          .prepare(
            `SELECT bep20_wallet_address, bep20_api_url, usdt_bdt_rate,
                    site_name, site_tagline, site_url, logo_url, favicon_url,
                    google_auth_enabled, google_client_id, google_client_secret_enc, updated_at
             FROM gateway_settings WHERE id = ? LIMIT 1`
          )
          .bind(DEFAULT_SETTINGS_ID)
          .first<Record<string, unknown>>();
        if (row) {
          return {
            bep20_wallet_address: String(row.bep20_wallet_address || DEFAULT_BEP20_WALLET_ADDRESS),
            bep20_api_url: String(row.bep20_api_url || ''),
            usdt_bdt_rate: Number(row.usdt_bdt_rate) > 0 ? Number(row.usdt_bdt_rate) : DEFAULT_USDT_BDT_RATE,
            site_name: String(row.site_name || DEFAULT_SITE_NAME),
            site_tagline: String(row.site_tagline || DEFAULT_SITE_TAGLINE),
            site_url: String(row.site_url || ''),
            logo_url: String(row.logo_url || ''),
            favicon_url: String(row.favicon_url || ''),
            google_auth_enabled: Boolean(Number(row.google_auth_enabled)),
            google_client_id: String(row.google_client_id || ''),
            google_client_secret_enc: String(row.google_client_secret_enc || ''),
            updated_at: String(row.updated_at || nowIso()),
          };
        }
      } catch {
        // Fallback for older D1 schema lacking new columns or missing gateway_settings table
        try {
          const row = await this.db
            .prepare('SELECT bep20_wallet_address, bep20_api_url, usdt_bdt_rate, updated_at FROM gateway_settings WHERE id = ? LIMIT 1')
            .bind(DEFAULT_SETTINGS_ID)
            .first<Record<string, unknown>>();
          if (row) {
            return {
              bep20_wallet_address: String(row.bep20_wallet_address || DEFAULT_BEP20_WALLET_ADDRESS),
              bep20_api_url: String(row.bep20_api_url || ''),
              usdt_bdt_rate: Number(row.usdt_bdt_rate) > 0 ? Number(row.usdt_bdt_rate) : DEFAULT_USDT_BDT_RATE,
              site_name: DEFAULT_SITE_NAME,
              site_tagline: DEFAULT_SITE_TAGLINE,
              site_url: '',
              logo_url: '',
              favicon_url: '',
              google_auth_enabled: false,
              google_client_id: '',
              google_client_secret_enc: '',
              updated_at: String(row.updated_at || nowIso()),
            };
          }
        } catch {
          // Table missing; return safe defaults below
        }
      }
      return {
        bep20_wallet_address: DEFAULT_BEP20_WALLET_ADDRESS,
        bep20_api_url: '',
        usdt_bdt_rate: DEFAULT_USDT_BDT_RATE,
        site_name: DEFAULT_SITE_NAME,
        site_tagline: DEFAULT_SITE_TAGLINE,
        site_url: '',
        logo_url: '',
        favicon_url: '',
        google_auth_enabled: false,
        google_client_id: '',
        google_client_secret_enc: '',
        updated_at: nowIso(),
      };
    }

    const store = await getMemoryStore();
    return store.gateway_settings;
  }

  async getGatewaySettings(): Promise<GatewaySettingsRecord> {
    const raw = await this.getStoredGatewaySettings();
    return this.toPublicSettings(raw);
  }

  async getPublicBranding(envGoogleClientId?: string): Promise<PublicBrandingPayload> {
    const settings = await this.getGatewaySettings();
    const hasClientId = Boolean(settings.google_client_id.trim() || envGoogleClientId?.trim());
    return {
      site_name: settings.site_name || DEFAULT_SITE_NAME,
      site_tagline: settings.site_tagline || DEFAULT_SITE_TAGLINE,
      site_url: settings.site_url || '',
      logo_url: settings.logo_url || '',
      favicon_url: settings.favicon_url || '',
      google_auth_enabled: Boolean(settings.google_auth_enabled && hasClientId),
    };
  }

  async updateGatewaySettings(patch: {
    bep20_wallet_address?: string;
    bep20_api_url?: string;
    usdt_bdt_rate?: number;
    site_name?: string;
    site_tagline?: string;
    site_url?: string;
    logo_url?: string;
    favicon_url?: string;
    google_auth_enabled?: boolean;
    google_client_id?: string;
    google_client_secret_enc?: string;
    clear_google_client_secret?: boolean;
  }): Promise<GatewaySettingsRecord> {
    const current = await this.getStoredGatewaySettings();
    const next: StoredGatewaySettingsRecord = {
      bep20_wallet_address:
        patch.bep20_wallet_address !== undefined
          ? patch.bep20_wallet_address.trim()
          : current.bep20_wallet_address,
      bep20_api_url:
        patch.bep20_api_url !== undefined ? patch.bep20_api_url.trim() : current.bep20_api_url,
      usdt_bdt_rate:
        patch.usdt_bdt_rate !== undefined && Number.isFinite(patch.usdt_bdt_rate) && patch.usdt_bdt_rate > 0
          ? Math.round(patch.usdt_bdt_rate * 100) / 100
          : current.usdt_bdt_rate,
      site_name:
        patch.site_name !== undefined
          ? patch.site_name.trim() || DEFAULT_SITE_NAME
          : current.site_name,
      site_tagline:
        patch.site_tagline !== undefined
          ? patch.site_tagline.trim() || DEFAULT_SITE_TAGLINE
          : current.site_tagline,
      site_url:
        patch.site_url !== undefined ? patch.site_url.trim().replace(/\/+$/, '') : current.site_url,
      logo_url: patch.logo_url !== undefined ? patch.logo_url.trim() : current.logo_url,
      favicon_url: patch.favicon_url !== undefined ? patch.favicon_url.trim() : current.favicon_url,
      google_auth_enabled:
        patch.google_auth_enabled !== undefined
          ? Boolean(patch.google_auth_enabled)
          : current.google_auth_enabled,
      google_client_id:
        patch.google_client_id !== undefined
          ? patch.google_client_id.trim()
          : current.google_client_id,
      google_client_secret_enc: patch.clear_google_client_secret
        ? ''
        : patch.google_client_secret_enc !== undefined
          ? patch.google_client_secret_enc
          : current.google_client_secret_enc,
      updated_at: nowIso(),
    };

    if (this.db) {
      await this.db
        .prepare(
          `INSERT INTO gateway_settings (
             id, bep20_wallet_address, bep20_api_url, usdt_bdt_rate,
             site_name, site_tagline, site_url, logo_url, favicon_url,
             google_auth_enabled, google_client_id, google_client_secret_enc, updated_at
           )
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             bep20_wallet_address = excluded.bep20_wallet_address,
             bep20_api_url = excluded.bep20_api_url,
             usdt_bdt_rate = excluded.usdt_bdt_rate,
             site_name = excluded.site_name,
             site_tagline = excluded.site_tagline,
             site_url = excluded.site_url,
             logo_url = excluded.logo_url,
             favicon_url = excluded.favicon_url,
             google_auth_enabled = excluded.google_auth_enabled,
             google_client_id = excluded.google_client_id,
             google_client_secret_enc = excluded.google_client_secret_enc,
             updated_at = excluded.updated_at`
        )
        .bind(
          DEFAULT_SETTINGS_ID,
          next.bep20_wallet_address,
          next.bep20_api_url,
          next.usdt_bdt_rate,
          next.site_name,
          next.site_tagline,
          next.site_url,
          next.logo_url,
          next.favicon_url,
          next.google_auth_enabled ? 1 : 0,
          next.google_client_id,
          next.google_client_secret_enc,
          next.updated_at
        )
        .run();
      return this.toPublicSettings(next);
    }

    const store = await getMemoryStore();
    store.gateway_settings = next;
    return this.toPublicSettings(next);
  }

  private async getSettingsEntries(
    keys: string[]
  ): Promise<Record<string, { value: string; updated_at: string }>> {
    const out: Record<string, { value: string; updated_at: string }> = {};
    if (keys.length === 0) return out;

    if (this.db) {
      const placeholders = keys.map(() => '?').join(', ');
      try {
        const res = await this.db
          .prepare(`SELECT key, value, updated_at FROM settings WHERE key IN (${placeholders})`)
          .bind(...keys)
          .all<{ key: string; value: string; updated_at: string }>();
        for (const row of res.results) {
          out[row.key] = {
            value: String(row.value ?? ''),
            updated_at: String(row.updated_at || ''),
          };
        }
      } catch {
        return out;
      }
      return out;
    }

    const store = await getMemoryStore();
    for (const k of keys) {
      if (store.settings[k]) {
        out[k] = store.settings[k];
      }
    }
    return out;
  }

  private async upsertSettingsEntries(
    entries: Array<{ key: string; value: string }>
  ): Promise<string> {
    const ts = nowIso();
    if (entries.length === 0) return ts;

    if (this.db) {
      const stmts = entries.map((entry) =>
        this.db!
          .prepare(
            `INSERT INTO settings (key, value, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(key) DO UPDATE SET
               value = excluded.value,
               updated_at = excluded.updated_at`
          )
          .bind(entry.key, entry.value, ts)
      );
      await this.db.batch(stmts);
      return ts;
    }

    const store = await getMemoryStore();
    for (const entry of entries) {
      store.settings[entry.key] = { value: entry.value, updated_at: ts };
    }
    return ts;
  }

  async getPaymentGatewaySettingsAdmin(envFallback?: {
    baseUrl?: string;
    brandKey?: string;
  }): Promise<AdminPaymentSettingsPayload> {
    const keys = [
      'takapulse_enabled',
      'takapulse_base_url',
      'takapulse_brand_key',
      'manual_bkash_enabled',
      'manual_bkash_number',
      'manual_nagad_enabled',
      'manual_nagad_number',
      'manual_rocket_enabled',
      'manual_rocket_number',
    ];
    const map = await this.getSettingsEntries(keys);
    const primaryUser = await this.getUserById(DEFAULT_MERCHANT_ID);

    const dbBaseUrl = (map.takapulse_base_url?.value ?? '').trim().replace(/\/+$/, '');
    const envBaseUrl = (envFallback?.baseUrl ?? '').trim().replace(/\/+$/, '');
    const dbBrandKey = (map.takapulse_brand_key?.value ?? '').trim();
    const envBrandKey = (envFallback?.brandKey ?? '').trim();

    let latestUpdated = '';
    for (const k of keys) {
      const u = map[k]?.updated_at || '';
      if (u > latestUpdated) latestUpdated = u;
    }

    const bkashNum =
      map.manual_bkash_number !== undefined
        ? map.manual_bkash_number.value
        : primaryUser?.bkash_number ?? '';
    const nagadNum =
      map.manual_nagad_number !== undefined
        ? map.manual_nagad_number.value
        : primaryUser?.nagad_number ?? '';
    const rocketNum =
      map.manual_rocket_number !== undefined
        ? map.manual_rocket_number.value
        : primaryUser?.rocket_number ?? '';

    return {
      takapulse_enabled: map.takapulse_enabled?.value === '1',
      takapulse_base_url: dbBaseUrl || envBaseUrl,
      has_brand_key: Boolean(dbBrandKey || envBrandKey),
      manual_bkash_enabled: map.manual_bkash_enabled ? map.manual_bkash_enabled.value === '1' : Boolean(bkashNum),
      manual_bkash_number: bkashNum,
      manual_nagad_enabled: map.manual_nagad_enabled ? map.manual_nagad_enabled.value === '1' : Boolean(nagadNum),
      manual_nagad_number: nagadNum,
      manual_rocket_enabled: map.manual_rocket_enabled ? map.manual_rocket_enabled.value === '1' : Boolean(rocketNum),
      manual_rocket_number: rocketNum,
      updated_at: latestUpdated || nowIso(),
    };
  }

  async getStoredTakaPulseConfig(
    secretMaterial?: string,
    envFallback?: { baseUrl?: string; brandKey?: string }
  ): Promise<{ enabled: boolean; baseUrl: string; brandKey: string }> {
    const map = await this.getSettingsEntries([
      'takapulse_enabled',
      'takapulse_base_url',
      'takapulse_brand_key',
    ]);

    const enabled = map.takapulse_enabled?.value === '1';
    const rawUrl = (map.takapulse_base_url?.value ?? '').trim().replace(/\/+$/, '');
    const envUrl = (envFallback?.baseUrl ?? '').trim().replace(/\/+$/, '');
    const baseUrl = rawUrl || envUrl;

    const rawStoredKey = (map.takapulse_brand_key?.value ?? '').trim();
    let decryptedKey = '';
    if (rawStoredKey) {
      if (rawStoredKey.startsWith('enc_v1:')) {
        decryptedKey = await decryptSettingSecret(rawStoredKey, secretMaterial);
      } else {
        decryptedKey = rawStoredKey;
      }
    }
    const envKey = (envFallback?.brandKey ?? '').trim();
    const brandKey = decryptedKey || envKey;

    return { enabled, baseUrl, brandKey };
  }

  async updatePaymentGatewaySettings(
    patch: {
      takapulse_enabled?: boolean;
      takapulse_base_url?: string;
      takapulse_brand_key_enc?: string;
      clear_takapulse_brand_key?: boolean;
      manual_bkash_enabled?: boolean;
      manual_bkash_number?: string;
      manual_nagad_enabled?: boolean;
      manual_nagad_number?: string;
      manual_rocket_enabled?: boolean;
      manual_rocket_number?: string;
    },
    envFallback?: { baseUrl?: string; brandKey?: string }
  ): Promise<AdminPaymentSettingsPayload> {
    const entries: Array<{ key: string; value: string }> = [];

    if (patch.takapulse_enabled !== undefined) {
      entries.push({ key: 'takapulse_enabled', value: patch.takapulse_enabled ? '1' : '0' });
    }
    if (patch.takapulse_base_url !== undefined) {
      entries.push({
        key: 'takapulse_base_url',
        value: patch.takapulse_base_url.trim().replace(/\/+$/, ''),
      });
    }
    if (patch.clear_takapulse_brand_key) {
      entries.push({ key: 'takapulse_brand_key', value: '' });
    } else if (patch.takapulse_brand_key_enc && patch.takapulse_brand_key_enc.trim().length > 0) {
      entries.push({ key: 'takapulse_brand_key', value: patch.takapulse_brand_key_enc.trim() });
    }

    if (patch.manual_bkash_enabled !== undefined) {
      entries.push({ key: 'manual_bkash_enabled', value: patch.manual_bkash_enabled ? '1' : '0' });
    }
    if (patch.manual_bkash_number !== undefined) {
      entries.push({ key: 'manual_bkash_number', value: normalizeBdPhone(patch.manual_bkash_number) });
    }
    if (patch.manual_nagad_enabled !== undefined) {
      entries.push({ key: 'manual_nagad_enabled', value: patch.manual_nagad_enabled ? '1' : '0' });
    }
    if (patch.manual_nagad_number !== undefined) {
      entries.push({ key: 'manual_nagad_number', value: normalizeBdPhone(patch.manual_nagad_number) });
    }
    if (patch.manual_rocket_enabled !== undefined) {
      entries.push({ key: 'manual_rocket_enabled', value: patch.manual_rocket_enabled ? '1' : '0' });
    }
    if (patch.manual_rocket_number !== undefined) {
      entries.push({ key: 'manual_rocket_number', value: normalizeBdPhone(patch.manual_rocket_number) });
    }

    await this.upsertSettingsEntries(entries);
    return this.getPaymentGatewaySettingsAdmin(envFallback);
  }

  private createIdleApkBuildState(): ApkBuildStateRecord {
    return {
      status: 'idle',
      build_id: '',
      app_name: '',
      package_suffix: '',
      logo_url: '',
      base_url: '',
      download_url: '',
      error_message: '',
      requested_at: '',
      updated_at: '',
    };
  }

  async getApkBuildState(): Promise<ApkBuildStateRecord> {
    const map = await this.getSettingsEntries(['apk_build_state']);
    const raw = (map.apk_build_state?.value ?? '').trim();
    if (!raw) {
      return this.createIdleApkBuildState();
    }
    try {
      const parsed = JSON.parse(raw) as Partial<ApkBuildStateRecord>;
      const validStatuses: ApkBuildStatus[] = ['idle', 'queued', 'building', 'ready', 'failed'];
      const status: ApkBuildStatus =
        typeof parsed.status === 'string' && validStatuses.includes(parsed.status as ApkBuildStatus)
          ? (parsed.status as ApkBuildStatus)
          : 'idle';
      return {
        status,
        build_id: typeof parsed.build_id === 'string' ? parsed.build_id : '',
        app_name: typeof parsed.app_name === 'string' ? parsed.app_name : '',
        package_suffix: typeof parsed.package_suffix === 'string' ? parsed.package_suffix : '',
        logo_url: typeof parsed.logo_url === 'string' ? parsed.logo_url : '',
        base_url: typeof parsed.base_url === 'string' ? parsed.base_url : '',
        download_url: typeof parsed.download_url === 'string' ? parsed.download_url : '',
        error_message: typeof parsed.error_message === 'string' ? parsed.error_message : '',
        requested_at: typeof parsed.requested_at === 'string' ? parsed.requested_at : '',
        updated_at: typeof parsed.updated_at === 'string' ? parsed.updated_at : map.apk_build_state?.updated_at ?? '',
      };
    } catch {
      return this.createIdleApkBuildState();
    }
  }

  async saveApkBuildState(next: ApkBuildStateRecord): Promise<ApkBuildStateRecord> {
    const updated_at = nowIso();
    const record: ApkBuildStateRecord = {
      ...next,
      updated_at,
    };
    await this.upsertSettingsEntries([
      {
        key: 'apk_build_state',
        value: JSON.stringify(record),
      },
    ]);
    return record;
  }

  async getPublicPaymentMethods(
    envFallback?: { baseUrl?: string; brandKey?: string },
    merchantNumbers?: { bkash?: string; nagad?: string; rocket?: string }
  ): Promise<PublicPaymentMethodsPayload> {
    const keys = [
      'takapulse_enabled',
      'takapulse_base_url',
      'takapulse_brand_key',
      'manual_bkash_enabled',
      'manual_bkash_number',
      'manual_nagad_enabled',
      'manual_nagad_number',
      'manual_rocket_enabled',
      'manual_rocket_number',
    ];
    const map = await this.getSettingsEntries(keys);
    const primaryUser = merchantNumbers ? null : await this.getUserById(DEFAULT_MERCHANT_ID);

    const effectiveBaseUrl =
      (map.takapulse_base_url?.value ?? '').trim() || (envFallback?.baseUrl ?? '').trim();
    const hasBrandKey = Boolean(
      (map.takapulse_brand_key?.value ?? '').trim() || (envFallback?.brandKey ?? '').trim()
    );
    const takapulseEnabled =
      map.takapulse_enabled?.value === '1' && Boolean(effectiveBaseUrl) && hasBrandKey;

    const bkashNum =
      map.manual_bkash_number !== undefined
        ? map.manual_bkash_number.value
        : merchantNumbers?.bkash ?? primaryUser?.bkash_number ?? '';
    const nagadNum =
      map.manual_nagad_number !== undefined
        ? map.manual_nagad_number.value
        : merchantNumbers?.nagad ?? primaryUser?.nagad_number ?? '';
    const rocketNum =
      map.manual_rocket_number !== undefined
        ? map.manual_rocket_number.value
        : merchantNumbers?.rocket ?? primaryUser?.rocket_number ?? '';

    const bkashEnabled = map.manual_bkash_enabled ? map.manual_bkash_enabled.value === '1' : Boolean(bkashNum);
    const nagadEnabled = map.manual_nagad_enabled ? map.manual_nagad_enabled.value === '1' : Boolean(nagadNum);
    const rocketEnabled = map.manual_rocket_enabled ? map.manual_rocket_enabled.value === '1' : Boolean(rocketNum);

    const manualMethods: PublicManualPaymentMethod[] = [];
    if (bkashEnabled && bkashNum.trim()) {
      manualMethods.push({ provider: 'bkash', label: PROVIDER_META.bkash.label, number: bkashNum.trim() });
    }
    if (nagadEnabled && nagadNum.trim()) {
      manualMethods.push({ provider: 'nagad', label: PROVIDER_META.nagad.label, number: nagadNum.trim() });
    }
    if (rocketEnabled && rocketNum.trim()) {
      manualMethods.push({ provider: 'rocket', label: PROVIDER_META.rocket.label, number: rocketNum.trim() });
    }

    return {
      takapulse_enabled: takapulseEnabled,
      manual_methods: manualMethods,
    };
  }

  async attachInvoiceExternalCheckoutUrl(invoiceId: string, checkoutUrl: string): Promise<void> {
    if (!checkoutUrl.trim()) return;
    if (this.db) {
      const existing = await this.db
        .prepare('SELECT metadata_json FROM invoices WHERE id = ? LIMIT 1')
        .bind(invoiceId)
        .first<{ metadata_json: string }>();
      let meta: Record<string, unknown> = {};
      if (existing?.metadata_json) {
        try {
          meta = JSON.parse(existing.metadata_json) as Record<string, unknown>;
        } catch {
          meta = {};
        }
      }
      meta.takapulse_checkout_url = checkoutUrl.trim();
      await this.db
        .prepare('UPDATE invoices SET metadata_json = ? WHERE id = ?')
        .bind(JSON.stringify(meta), invoiceId)
        .run();
      return;
    }

    const store = await getMemoryStore();
    const inv = store.invoices.find((i) => i.id === invoiceId);
    if (!inv) return;
    let meta: Record<string, unknown> = {};
    try {
      meta = JSON.parse(inv.metadata_json || '{}') as Record<string, unknown>;
    } catch {
      meta = {};
    }
    meta.takapulse_checkout_url = checkoutUrl.trim();
    inv.metadata_json = JSON.stringify(meta);
  }

  async getUserById(userId: string): Promise<UserRecord | null> {
    if (this.db) {
      const row = await this.db
        .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
        .bind(userId)
        .first<UserRecord>();
      return row ?? null;
    }
    const store = await getMemoryStore();
    return store.users.find((u) => u.id === userId) ?? null;
  }

  async findOrCreateGoogleUser(profile: {
    email: string;
    name: string;
    avatarUrl?: string;
    googleSub: string;
  }): Promise<AuthUserPayload> {
    const email = profile.email.trim().toLowerCase();
    const displayName = profile.name.trim() || email.split('@')[0] || 'Merchant';
    const avatarUrl = (profile.avatarUrl || '').trim();
    const now = nowIso();

    if (this.db) {
      const existing = await this.db
        .prepare('SELECT * FROM users WHERE LOWER(email) = ? OR (google_sub != "" AND google_sub = ?) LIMIT 1')
        .bind(email, profile.googleSub)
        .first<UserRecord>();

      if (existing) {
        await this.db
          .prepare('UPDATE users SET name = ?, avatar_url = ?, google_sub = ?, updated_at = ? WHERE id = ?')
          .bind(existing.name || displayName, avatarUrl || existing.avatar_url || '', profile.googleSub, now, existing.id)
          .run();
        return {
          id: existing.id,
          email: existing.email,
          name: existing.name || displayName,
          role: existing.role,
          business_name: existing.business_name || displayName,
          avatar_url: avatarUrl || existing.avatar_url || '',
          auth_provider: 'google',
        };
      }

      const id = generateShortId('usr');
      const webhookSecret = generateToken('whsec', 20);
      await this.db
        .prepare(
          `INSERT INTO users (id, email, name, role, password_hash, business_name, avatar_url, google_sub, webhook_secret, created_at, updated_at)
           VALUES (?, ?, ?, 'merchant', '', ?, ?, ?, ?, ?, ?)`
        )
        .bind(id, email, displayName, `${displayName} Store`, avatarUrl, profile.googleSub, webhookSecret, now, now)
        .run();

      return {
        id,
        email,
        name: displayName,
        role: 'merchant',
        business_name: `${displayName} Store`,
        avatar_url: avatarUrl,
        auth_provider: 'google',
      };
    }

    const store = await getMemoryStore();
    const existing = store.users.find(
      (u) => u.email.toLowerCase() === email || (u.google_sub && u.google_sub === profile.googleSub)
    );
    if (existing) {
      if (avatarUrl) existing.avatar_url = avatarUrl;
      existing.google_sub = profile.googleSub;
      existing.updated_at = now;
      return {
        id: existing.id,
        email: existing.email,
        name: existing.name || displayName,
        role: existing.role,
        business_name: existing.business_name || displayName,
        avatar_url: existing.avatar_url || '',
        auth_provider: 'google',
      };
    }

    const created: UserRecord = {
      id: generateShortId('usr'),
      email,
      name: displayName,
      role: 'merchant',
      password_hash: '',
      business_name: `${displayName} Store`,
      avatar_url: avatarUrl,
      google_sub: profile.googleSub,
      bkash_number: '',
      nagad_number: '',
      rocket_number: '',
      webhook_url: '',
      webhook_secret: generateToken('whsec', 20),
      plan_name: DEFAULT_PLAN_NAME,
      plan_status: 'pending',
      plan_expires_at: null,
      created_at: now,
      updated_at: now,
    };
    store.users.push(created);

    return {
      id: created.id,
      email: created.email,
      name: created.name,
      role: created.role,
      business_name: created.business_name,
      avatar_url: created.avatar_url || '',
      auth_provider: 'google',
    };
  }

  async registerEmailUser(input: {
    email: string;
    name: string;
    password: string;
    businessName?: string;
  }): Promise<{ ok: true; user: AuthUserPayload } | { ok: false; error: string }> {
    const email = input.email.trim().toLowerCase();
    const name = input.name.trim();
    const businessName = (input.businessName || '').trim() || `${name} Store`;
    const passwordHash = await hashPasscode(input.password);
    const now = nowIso();

    if (this.db) {
      const exists = await this.db
        .prepare('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1')
        .bind(email)
        .first<{ id: string }>();
      if (exists) {
        return { ok: false, error: 'An account with this email already exists.' };
      }
      const id = generateShortId('usr');
      const webhookSecret = generateToken('whsec', 20);
      await this.db
        .prepare(
          `INSERT INTO users (id, email, name, role, password_hash, business_name, avatar_url, google_sub, webhook_secret, created_at, updated_at)
           VALUES (?, ?, ?, 'merchant', ?, ?, '', '', ?, ?, ?)`
        )
        .bind(id, email, name, passwordHash, businessName, webhookSecret, now, now)
        .run();

      return {
        ok: true,
        user: {
          id,
          email,
          name,
          role: 'merchant',
          business_name: businessName,
          avatar_url: '',
          auth_provider: 'password',
        },
      };
    }

    const store = await getMemoryStore();
    if (store.users.some((u) => u.email.toLowerCase() === email)) {
      return { ok: false, error: 'An account with this email already exists.' };
    }

    const created: UserRecord = {
      id: generateShortId('usr'),
      email,
      name,
      role: 'merchant',
      password_hash: passwordHash,
      business_name: businessName,
      avatar_url: '',
      google_sub: '',
      bkash_number: '',
      nagad_number: '',
      rocket_number: '',
      webhook_url: '',
      webhook_secret: generateToken('whsec', 20),
      plan_name: DEFAULT_PLAN_NAME,
      plan_status: 'pending',
      plan_expires_at: null,
      created_at: now,
      updated_at: now,
    };
    store.users.push(created);

    return {
      ok: true,
      user: {
        id: created.id,
        email: created.email,
        name: created.name,
        role: created.role,
        business_name: created.business_name,
        avatar_url: '',
        auth_provider: 'password',
      },
    };
  }

  async authenticateEmailUser(
    emailRaw: string,
    password: string
  ): Promise<{ ok: true; user: AuthUserPayload } | { ok: false; error: string }> {
    const email = emailRaw.trim().toLowerCase();
    let user: UserRecord | null = null;

    if (this.db) {
      user = await this.db
        .prepare('SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1')
        .bind(email)
        .first<UserRecord>();
    } else {
      const store = await getMemoryStore();
      user = store.users.find((u) => u.email.toLowerCase() === email) ?? null;
    }

    if (!user || !user.password_hash) {
      return { ok: false, error: 'Invalid email or password.' };
    }
    const valid = await verifyPasscode(password, user.password_hash);
    if (!valid) {
      return { ok: false, error: 'Invalid email or password.' };
    }

    return {
      ok: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        business_name: user.business_name,
        avatar_url: user.avatar_url || '',
        auth_provider: 'password',
      },
    };
  }

  async createInvoice(input: CreateInvoiceInput): Promise<InvoiceRecord> {
    const id = generateShortId('inv');
    const trackSuffix = Math.floor(1000 + Math.random() * 9000);
    const trackId = `TRK-${new Date().getUTCFullYear()}-${trackSuffix}${id.slice(-3).toUpperCase()}`;
    const now = nowIso();
    const expiryMinutes = Math.max(5, Math.min(180, input.expiresInMinutes ?? 30));
    const expiresAt = minutesFromNowIso(expiryMinutes);
    const metadataJson = JSON.stringify(input.metadata ?? {});
    const method: PaymentMethod = input.method === 'USDT_BEP20' ? 'USDT_BEP20' : 'MFS';
    const settings = await this.getGatewaySettings();
    const rate = settings.usdt_bdt_rate > 0 ? settings.usdt_bdt_rate : DEFAULT_USDT_BDT_RATE;

    let cleanAmountUsdt: number | null = null;
    let cleanAmountBdt = Math.round(input.amountBdt * 100) / 100;

    if (method === 'USDT_BEP20') {
      if (typeof input.amountUsdt === 'number' && Number.isFinite(input.amountUsdt) && input.amountUsdt > 0) {
        cleanAmountUsdt = Math.round(input.amountUsdt * 1_000_000) / 1_000_000;
        if (!(cleanAmountBdt > 0)) {
          cleanAmountBdt = Math.round(cleanAmountUsdt * rate * 100) / 100;
        }
      } else {
        cleanAmountUsdt = Math.max(0.01, Math.round((cleanAmountBdt / rate) * 100) / 100);
      }
    }

    const sourceSite = input.sourceSite?.trim() || 'BoostGrid';

    if (this.db) {
      await this.db
        .prepare(
          `INSERT INTO invoices
           (id, track_id, user_id, source_site, customer_name, customer_phone, method, provider, amount_bdt, amount_usdt, status, redirect_url, metadata_json, expires_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`
        )
        .bind(
          id,
          trackId,
          input.userId,
          sourceSite,
          input.customerName ?? '',
          input.customerPhone ?? '',
          method,
          input.provider,
          cleanAmountBdt,
          cleanAmountUsdt,
          input.redirectUrl ?? '',
          metadataJson,
          expiresAt,
          now
        )
        .run();

      return {
        id,
        track_id: trackId,
        user_id: input.userId,
        source_site: sourceSite,
        customer_name: input.customerName ?? '',
        customer_phone: input.customerPhone ?? '',
        method,
        provider: input.provider,
        amount_bdt: cleanAmountBdt,
        amount_usdt: cleanAmountUsdt,
        status: 'pending',
        matched_trx_id: null,
        matched_sms_id: null,
        redirect_url: input.redirectUrl ?? '',
        metadata_json: metadataJson,
        expires_at: expiresAt,
        verified_at: null,
        created_at: now,
      };
    }

    const store = await getMemoryStore();
    const record: InvoiceRecord = {
      id,
      track_id: trackId,
      user_id: input.userId,
      source_site: sourceSite,
      customer_name: input.customerName ?? '',
      customer_phone: input.customerPhone ?? '',
      method,
      provider: input.provider,
      amount_bdt: cleanAmountBdt,
      amount_usdt: cleanAmountUsdt,
      status: 'pending',
      matched_trx_id: null,
      matched_sms_id: null,
      redirect_url: input.redirectUrl ?? '',
      metadata_json: metadataJson,
      expires_at: expiresAt,
      verified_at: null,
      created_at: now,
    };
    store.invoices.unshift(record);
    return record;
  }

  async getPublicInvoice(
    invoiceIdOrTrackId: string,
    envFallback?: { baseUrl?: string; brandKey?: string }
  ): Promise<PublicInvoicePayload | null> {
    const settings = await this.getGatewaySettings();
    const bep20Info = {
      wallet_address: settings.bep20_wallet_address || DEFAULT_BEP20_WALLET_ADDRESS,
      contract_address: USDT_BEP20_CONTRACT,
      network: USDT_BEP20_NETWORK,
    };

    const parseCheckoutUrlFromMeta = (metaRaw: string): string | null => {
      try {
        const parsed = JSON.parse(metaRaw || '{}') as Record<string, unknown>;
        if (typeof parsed.takapulse_checkout_url === 'string' && parsed.takapulse_checkout_url.trim()) {
          return parsed.takapulse_checkout_url.trim();
        }
      } catch {
        // ignore invalid metadata JSON
      }
      return null;
    };

    if (this.db) {
      const invoice = await this.db
        .prepare('SELECT * FROM invoices WHERE id = ? OR track_id = ? LIMIT 1')
        .bind(invoiceIdOrTrackId, invoiceIdOrTrackId)
        .first<InvoiceRecord>();
      if (!invoice) return null;

      if (invoice.status === 'pending' && new Date(invoice.expires_at).getTime() <= Date.now()) {
        await this.db
          .prepare('UPDATE invoices SET status = ? WHERE id = ? AND status = ?')
          .bind('expired', invoice.id, 'pending')
          .run();
        invoice.status = 'expired';
      }

      const merchant = await this.db
        .prepare('SELECT business_name, bkash_number, nagad_number, rocket_number FROM users WHERE id = ? LIMIT 1')
        .bind(invoice.user_id)
        .first<Pick<UserRecord, 'business_name' | 'bkash_number' | 'nagad_number' | 'rocket_number'>>();

      const publicMethods = await this.getPublicPaymentMethods(envFallback, {
        bkash: merchant?.bkash_number || '',
        nagad: merchant?.nagad_number || '',
        rocket: merchant?.rocket_number || '',
      });
      const numMap = new Map(publicMethods.manual_methods.map((m) => [m.provider, m.number]));

      return {
        id: invoice.id,
        track_id: invoice.track_id,
        source_site: invoice.source_site || merchant?.business_name || 'Merchant',
        merchant_name: invoice.source_site || merchant?.business_name || 'Merchant',
        method: invoice.method === 'USDT_BEP20' ? 'USDT_BEP20' : 'MFS',
        provider: invoice.provider,
        amount_bdt: Number(invoice.amount_bdt),
        amount_usdt: invoice.amount_usdt != null ? Number(invoice.amount_usdt) : null,
        status: invoice.status,
        matched_trx_id: invoice.matched_trx_id,
        customer_name: invoice.customer_name,
        redirect_url: invoice.redirect_url,
        expires_at: invoice.expires_at,
        verified_at: invoice.verified_at,
        created_at: invoice.created_at,
        payment_numbers: {
          bkash: numMap.get('bkash') ?? '',
          nagad: numMap.get('nagad') ?? '',
          rocket: numMap.get('rocket') ?? '',
        },
        enabled_providers: publicMethods.manual_methods.map((m) => m.provider),
        takapulse_enabled: publicMethods.takapulse_enabled,
        takapulse_checkout_url: parseCheckoutUrlFromMeta(invoice.metadata_json),
        bep20: bep20Info,
      };
    }

    const store = await getMemoryStore();
    const invoice = store.invoices.find(
      (i) => i.id === invoiceIdOrTrackId || i.track_id === invoiceIdOrTrackId
    );
    if (!invoice) return null;

    if (invoice.status === 'pending' && new Date(invoice.expires_at).getTime() <= Date.now()) {
      invoice.status = 'expired';
    }

    const merchant = store.users.find((u) => u.id === invoice.user_id) ?? store.users[0];
    const publicMethods = await this.getPublicPaymentMethods(envFallback, {
      bkash: merchant.bkash_number,
      nagad: merchant.nagad_number,
      rocket: merchant.rocket_number,
    });
    const numMap = new Map(publicMethods.manual_methods.map((m) => [m.provider, m.number]));

    return {
      id: invoice.id,
      track_id: invoice.track_id,
      source_site: invoice.source_site || merchant.business_name,
      merchant_name: invoice.source_site || merchant.business_name,
      method: invoice.method === 'USDT_BEP20' ? 'USDT_BEP20' : 'MFS',
      provider: invoice.provider,
      amount_bdt: invoice.amount_bdt,
      amount_usdt: invoice.amount_usdt != null ? Number(invoice.amount_usdt) : null,
      status: invoice.status,
      matched_trx_id: invoice.matched_trx_id,
      customer_name: invoice.customer_name,
      redirect_url: invoice.redirect_url,
      expires_at: invoice.expires_at,
      verified_at: invoice.verified_at,
      created_at: invoice.created_at,
      payment_numbers: {
        bkash: numMap.get('bkash') ?? '',
        nagad: numMap.get('nagad') ?? '',
        rocket: numMap.get('rocket') ?? '',
      },
      enabled_providers: publicMethods.manual_methods.map((m) => m.provider),
      takapulse_enabled: publicMethods.takapulse_enabled,
      takapulse_checkout_url: parseCheckoutUrlFromMeta(invoice.metadata_json),
      bep20: bep20Info,
    };
  }

  /**
   * Public zero-API-key BEP20 USDT Verification with strict single-use double-spend lock (`used_bep20_txs`).
   */
  async verifyBep20PaymentAtomic(input: {
    invoiceIdOrTrackId: string;
    txHash: string;
    userId?: string;
    clientIp?: string;
  }): Promise<{
    ok: boolean;
    code: number;
    error?: string;
    cooldown_seconds?: number;
    invoice?: InvoiceRecord;
    bep20_tx?: UsedBep20TxRecord;
  }> {
    const txHash = normalizeTxHash(input.txHash);
    const clientIp = input.clientIp || 'unknown';
    const invoiceRef = input.invoiceIdOrTrackId.trim();
    const now = nowIso();

    const cooldown = await this.checkVerifyCooldown(clientIp, invoiceRef);
    if (cooldown.blocked) {
      return {
        ok: false,
        code: 429,
        cooldown_seconds: cooldown.remainingSeconds,
        error: `Too many failed verification attempts. Wait ${cooldown.remainingSeconds}s and try again.`,
      };
    }

    const recordFailure = async (code: number, error: string) => {
      const attempt = await this.recordFailedVerifyAttempt({
        ipAddress: clientIp,
        invoiceId: invoiceRef,
        trxId: txHash.slice(0, 32),
        provider: 'bkash',
        reason: `BEP20: ${error}`,
      });
      if (attempt.flagged) {
        return {
          ok: false as const,
          code: 429,
          cooldown_seconds: attempt.cooldownSeconds,
          error: `${error} Temporary ${attempt.cooldownSeconds}s cooldown applied.`,
        };
      }
      return { ok: false as const, code, error };
    };

    if (!/^0x[a-f0-9]{64}$/.test(txHash)) {
      return recordFailure(400, 'Enter a valid BSC transaction hash (0x + 64 hex characters).');
    }

    // Load invoice
    let invoice: InvoiceRecord | null = null;
    if (this.db) {
      invoice = await this.db
        .prepare('SELECT * FROM invoices WHERE id = ? OR track_id = ? LIMIT 1')
        .bind(invoiceRef, invoiceRef)
        .first<InvoiceRecord>();
    } else {
      const store = await getMemoryStore();
      invoice =
        store.invoices.find((i) => i.id === invoiceRef || i.track_id === invoiceRef) ?? null;
    }

    if (!invoice) {
      return recordFailure(404, 'Invoice not found.');
    }
    if (input.userId && invoice.user_id !== input.userId) {
      return { ok: false, code: 403, error: 'Invoice does not belong to this API key.' };
    }
    if (invoice.method !== 'USDT_BEP20') {
      return { ok: false, code: 400, error: 'This invoice is not configured for USDT BEP20 payment.' };
    }
    if (invoice.status === 'verified') {
      return { ok: false, code: 409, error: 'This invoice has already been verified.' };
    }
    if (new Date(invoice.expires_at).getTime() <= Date.now()) {
      if (this.db) {
        await this.db
          .prepare('UPDATE invoices SET status = ? WHERE id = ? AND status = ?')
          .bind('expired', invoice.id, 'pending')
          .run();
      } else {
        invoice.status = 'expired';
      }
      return { ok: false, code: 410, error: 'Invoice payment window has expired.' };
    }

    const expectedUsdt = Number(invoice.amount_usdt ?? 0);
    if (!Number.isFinite(expectedUsdt) || expectedUsdt <= 0) {
      return { ok: false, code: 400, error: 'Invoice is missing a valid USDT amount.' };
    }

    // Fast pre-check against double-spend table (UNIQUE tx_hash)
    if (this.db) {
      const alreadyUsed = await this.db
        .prepare('SELECT tx_hash FROM used_bep20_txs WHERE tx_hash = ? LIMIT 1')
        .bind(txHash)
        .first<{ tx_hash: string }>();
      if (alreadyUsed) {
        return recordFailure(409, 'This transaction hash has already been used for another payment.');
      }
    } else {
      const store = await getMemoryStore();
      if (store.used_bep20_txs.some((row) => row.tx_hash === txHash)) {
        return recordFailure(409, 'This transaction hash has already been used for another payment.');
      }
    }

    const settings = await this.getGatewaySettings();
    const receiver = normalizeWalletAddress(settings.bep20_wallet_address);

    // Public zero-API-key BSC / API v2 verification (4000ms AbortSignal timeout)
    const verified = await verifyBep20UsdtTransfer({
      txHash,
      expectedReceiver: receiver,
      expectedAmountUsdt: expectedUsdt,
      customApiUrl: settings.bep20_api_url,
    });

    if (!verified.ok) {
      return recordFailure(verified.code, verified.error || 'Could not verify BEP20 transfer.');
    }

    const txRecord: UsedBep20TxRecord = {
      tx_hash: txHash,
      invoice_id: invoice.id,
      amount_usdt: verified.amount_usdt ?? expectedUsdt,
      sender: verified.sender || '',
      verified_at: now,
    };

    // Atomic single-use insert + conditional invoice update
    if (this.db) {
      try {
        const insertRes = await this.db
          .prepare(
            `INSERT INTO used_bep20_txs (tx_hash, invoice_id, amount_usdt, sender, verified_at)
             VALUES (?, ?, ?, ?, ?)`
          )
          .bind(
            txRecord.tx_hash,
            txRecord.invoice_id,
            txRecord.amount_usdt,
            txRecord.sender,
            txRecord.verified_at
          )
          .run();
        if ((insertRes.meta.changes ?? 0) !== 1) {
          return recordFailure(409, 'This transaction hash has already been claimed.');
        }
      } catch {
        return recordFailure(409, 'This transaction hash has already been used for another payment.');
      }

      const updRes = await this.db
        .prepare(
          `UPDATE invoices
           SET status = 'verified', matched_trx_id = ?, verified_at = ?
           WHERE id = ? AND status = 'pending'`
        )
        .bind(txRecord.tx_hash, now, invoice.id)
        .run();

      if ((updRes.meta.changes ?? 0) !== 1) {
        await this.db
          .prepare('DELETE FROM used_bep20_txs WHERE tx_hash = ? AND invoice_id = ?')
          .bind(txRecord.tx_hash, invoice.id)
          .run();
        return { ok: false, code: 409, error: 'Invoice state changed concurrently.' };
      }

      invoice = {
        ...invoice,
        status: 'verified',
        matched_trx_id: txRecord.tx_hash,
        verified_at: now,
      };
      await this.dispatchMerchantWebhook(invoice.user_id, invoice, txRecord.tx_hash);
      return { ok: true, code: 200, invoice, bep20_tx: txRecord };
    }

    // Synchronous atomic claim in preview memory store
    const store = await getMemoryStore();
    if (store.used_bep20_txs.some((row) => row.tx_hash === txHash)) {
      return recordFailure(409, 'This transaction hash has already been used for another payment.');
    }
    if (invoice.status !== 'pending') {
      return { ok: false, code: 409, error: 'Invoice state changed concurrently.' };
    }
    store.used_bep20_txs.unshift(txRecord);
    invoice.status = 'verified';
    invoice.matched_trx_id = txRecord.tx_hash;
    invoice.verified_at = now;
    await this.dispatchMerchantWebhook(invoice.user_id, invoice, txRecord.tx_hash);
    return { ok: true, code: 200, invoice, bep20_tx: txRecord };
  }

  /**
   * Anti-Fraud + Single-Use Atomic Payment Verification
   */
  async verifyPaymentAtomic(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
    const normalizedTrx = normalizeTrxId(input.trxId);
    const cleanAmount = Math.round(input.amountBdt * 100) / 100;
    const clientIp = input.clientIp || 'unknown';
    const invoiceRef = input.invoiceIdOrTrackId || '';
    const now = nowIso();

    // 1. Check active fraud cooldown throttling
    const cooldown = await this.checkVerifyCooldown(clientIp, invoiceRef);
    if (cooldown.blocked) {
      return {
        ok: false,
        code: 429,
        cooldown_seconds: cooldown.remainingSeconds,
        error: `Too many failed TrxID attempts. Please wait ${cooldown.remainingSeconds}s before trying again.`,
      };
    }

    // 2. Check Admin Blacklist for flagged TrxID
    const blacklistedTrx = await this.isBlacklisted('trx_id', normalizedTrx);
    if (blacklistedTrx) {
      const attempt = await this.recordFailedVerifyAttempt({
        ipAddress: clientIp,
        invoiceId: invoiceRef,
        trxId: normalizedTrx,
        provider: input.provider,
        reason: `Blocked blacklisted TrxID (${blacklistedTrx.reason})`,
        forceFlag: true,
      });
      return {
        ok: false,
        code: 403,
        cooldown_seconds: attempt.cooldownSeconds,
        error: `TrxID ${normalizedTrx} has been blocked by security screening.`,
      };
    }

    const recordFailure = async (code: number, error: string): Promise<VerifyPaymentResult> => {
      const attempt = await this.recordFailedVerifyAttempt({
        ipAddress: clientIp,
        invoiceId: invoiceRef,
        trxId: normalizedTrx,
        provider: input.provider,
        reason: error,
      });
      if (attempt.flagged) {
        return {
          ok: false,
          code: 429,
          cooldown_seconds: attempt.cooldownSeconds,
          error: `${error} Repeated failed attempts detected—temporary ${attempt.cooldownSeconds}s cooldown applied.`,
        };
      }
      return { ok: false, code, error };
    };

    if (this.db) {
      let invoice: InvoiceRecord | null = null;
      if (invoiceRef) {
        invoice = await this.db
          .prepare('SELECT * FROM invoices WHERE id = ? OR track_id = ? LIMIT 1')
          .bind(invoiceRef, invoiceRef)
          .first<InvoiceRecord>();
        if (!invoice) {
          return recordFailure(404, 'Invoice not found.');
        }
        if (input.userId && invoice.user_id !== input.userId) {
          return { ok: false, code: 403, error: 'Invoice does not belong to this API key.' };
        }
        if (invoice.status === 'verified') {
          return { ok: false, code: 409, error: 'This invoice has already been verified.' };
        }
        if (new Date(invoice.expires_at).getTime() <= Date.now()) {
          await this.db
            .prepare('UPDATE invoices SET status = ? WHERE id = ? AND status = ?')
            .bind('expired', invoice.id, 'pending')
            .run();
          return { ok: false, code: 410, error: 'Invoice has expired. Create a new invoice to pay.' };
        }
        if (Math.abs(Number(invoice.amount_bdt) - cleanAmount) >= 0.01) {
          return recordFailure(400, `Amount mismatch. Invoice requires exactly ৳${invoice.amount_bdt}.`);
        }
      }

      const targetUserId = invoice?.user_id ?? input.userId;
      const candidateSms = targetUserId
        ? await this.db
            .prepare('SELECT * FROM sms_logs WHERE trx_id = ? AND provider = ? AND user_id = ? LIMIT 1')
            .bind(normalizedTrx, input.provider, targetUserId)
            .first<SmsLogRecord>()
        : await this.db
            .prepare('SELECT * FROM sms_logs WHERE trx_id = ? AND provider = ? LIMIT 1')
            .bind(normalizedTrx, input.provider)
            .first<SmsLogRecord>();

      if (!candidateSms) {
        return recordFailure(
          404,
          `No ${input.provider.toUpperCase()} SMS found for TrxID ${normalizedTrx}. Wait 5–10 seconds and try again.`
        );
      }

      // Check sender blacklist
      const blockedSender = await this.isBlacklisted('sender', candidateSms.sender_number);
      if (blockedSender) {
        await this.recordFailedVerifyAttempt({
          ipAddress: clientIp,
          invoiceId: invoice?.id ?? invoiceRef,
          trxId: normalizedTrx,
          provider: input.provider,
          reason: `Blocked blacklisted sender ${candidateSms.sender_number}`,
          forceFlag: true,
        });
        return { ok: false, code: 403, error: 'This sender number has been restricted by security policy.' };
      }

      if (candidateSms.status !== 'unused') {
        return recordFailure(409, `TrxID ${normalizedTrx} has already been used for another payment.`);
      }
      if (Math.abs(Number(candidateSms.amount_bdt) - cleanAmount) >= 0.01) {
        return recordFailure(
          422,
          `Amount mismatch. Received SMS shows ৳${candidateSms.amount_bdt}, expected ৳${cleanAmount}.`
        );
      }

      const claimRes = await this.db
        .prepare(
          `UPDATE sms_logs
           SET status = 'matched', matched_invoice_id = ?, matched_at = ?
           WHERE id = ? AND status = 'unused'`
        )
        .bind(invoice?.id ?? null, now, candidateSms.id)
        .run();

      if ((claimRes.meta.changes ?? 0) !== 1) {
        return recordFailure(409, `TrxID ${normalizedTrx} was just claimed by another request.`);
      }

      if (invoice) {
        const invRes = await this.db
          .prepare(
            `UPDATE invoices
             SET status = 'verified', provider = ?, matched_trx_id = ?, matched_sms_id = ?, verified_at = ?
             WHERE id = ? AND status = 'pending'`
          )
          .bind(input.provider, normalizedTrx, candidateSms.id, now, invoice.id)
          .run();

        if ((invRes.meta.changes ?? 0) !== 1) {
          await this.db
            .prepare('UPDATE sms_logs SET status = ?, matched_invoice_id = NULL, matched_at = NULL WHERE id = ?')
            .bind('unused', candidateSms.id)
            .run();
          return { ok: false, code: 409, error: 'Invoice state changed concurrently.' };
        }

        invoice = {
          ...invoice,
          status: 'verified',
          provider: input.provider,
          matched_trx_id: normalizedTrx,
          matched_sms_id: candidateSms.id,
          verified_at: now,
        };

        await this.dispatchMerchantWebhook(invoice.user_id, invoice, normalizedTrx);
      }

      return {
        ok: true,
        code: 200,
        invoice: invoice ?? undefined,
        sms: {
          ...candidateSms,
          status: 'matched',
          matched_invoice_id: invoice?.id ?? null,
          matched_at: now,
        },
      };
    }

    // Local preview execution
    const store = await getMemoryStore();
    let invoice: InvoiceRecord | undefined;

    if (invoiceRef) {
      invoice = store.invoices.find((i) => i.id === invoiceRef || i.track_id === invoiceRef);
      if (!invoice) {
        return recordFailure(404, 'Invoice not found.');
      }
      if (input.userId && invoice.user_id !== input.userId) {
        return { ok: false, code: 403, error: 'Invoice does not belong to this API key.' };
      }
      if (invoice.status === 'verified') {
        return { ok: false, code: 409, error: 'This invoice has already been verified.' };
      }
      if (new Date(invoice.expires_at).getTime() <= Date.now()) {
        invoice.status = 'expired';
        return { ok: false, code: 410, error: 'Invoice has expired. Create a new invoice to pay.' };
      }
      if (Math.abs(invoice.amount_bdt - cleanAmount) >= 0.01) {
        return recordFailure(400, `Amount mismatch. Invoice requires exactly ৳${invoice.amount_bdt}.`);
      }
    }

    const targetUserId = invoice?.user_id ?? input.userId;
    const candidateSms = store.sms_logs.find(
      (s) =>
        s.trx_id === normalizedTrx &&
        s.provider === input.provider &&
        (!targetUserId || s.user_id === targetUserId)
    );

    if (!candidateSms) {
      return recordFailure(
        404,
        `No ${input.provider.toUpperCase()} SMS found for TrxID ${normalizedTrx}. Wait 5–10 seconds and try again.`
      );
    }

    const blockedSender = await this.isBlacklisted('sender', candidateSms.sender_number);
    if (blockedSender) {
      await this.recordFailedVerifyAttempt({
        ipAddress: clientIp,
        invoiceId: invoice?.id ?? invoiceRef,
        trxId: normalizedTrx,
        provider: input.provider,
        reason: `Blocked blacklisted sender ${candidateSms.sender_number}`,
        forceFlag: true,
      });
      return { ok: false, code: 403, error: 'This sender number has been restricted by security policy.' };
    }

    if (candidateSms.status !== 'unused') {
      return recordFailure(409, `TrxID ${normalizedTrx} has already been used for another payment.`);
    }
    if (Math.abs(candidateSms.amount_bdt - cleanAmount) >= 0.01) {
      return recordFailure(
        422,
        `Amount mismatch. Received SMS shows ৳${candidateSms.amount_bdt}, expected ৳${cleanAmount}.`
      );
    }

    candidateSms.status = 'matched';
    candidateSms.matched_invoice_id = invoice?.id ?? null;
    candidateSms.matched_at = now;

    if (invoice) {
      invoice.status = 'verified';
      invoice.provider = input.provider;
      invoice.matched_trx_id = normalizedTrx;
      invoice.matched_sms_id = candidateSms.id;
      invoice.verified_at = now;
      await this.dispatchMerchantWebhook(invoice.user_id, invoice, normalizedTrx);
    }

    return { ok: true, code: 200, invoice, sms: candidateSms };
  }

  private async executeSignedWebhookPost(
    targetUrl: string,
    payloadJson: string,
    secret: string,
    isManualResend = false
  ): Promise<{
    status: WebhookDeliveryStatus;
    httpStatus: number;
    signatureHeader: string;
    responseSnippet: string;
    deliveredAt: string | null;
  }> {
    const signatureHeader = await signWebhookPayload(payloadJson, secret || 'takapulse_default_secret');
    const urlCheck = validateSafeExternalUrl(targetUrl);
    if (!urlCheck.ok || !urlCheck.url) {
      return {
        status: 'failed',
        httpStatus: 0,
        signatureHeader,
        responseSnippet: urlCheck.ok ? 'No webhook URL configured' : urlCheck.error,
        deliveredAt: null,
      };
    }

    const parsed = new URL(urlCheck.url);
    // For RFC 2606 .example preview endpoints, simulate realistic delivery cleanly without hanging network
    if (parsed.hostname.endsWith('.example')) {
      return {
        status: 'delivered',
        httpStatus: 200,
        signatureHeader,
        responseSnippet: isManualResend
          ? '{"received":true,"verified_signature":true,"retried":true}'
          : '{"received":true,"verified_signature":true}',
        deliveredAt: nowIso(),
      };
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);
    try {
      const response = await fetch(urlCheck.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-TakaPulse-Signature': signatureHeader,
          'X-TakaPulse-Event': 'payment.verified',
          'User-Agent': 'TakaPulse-Webhook/2.0',
        },
        body: payloadJson,
        redirect: 'error',
        signal: controller.signal,
      });
      const text = (await response.text()).slice(0, 200);
      const ok = response.status >= 200 && response.status < 300;
      return {
        status: ok ? 'delivered' : 'failed',
        httpStatus: response.status,
        signatureHeader,
        responseSnippet: text || (ok ? 'OK' : `HTTP ${response.status}`),
        deliveredAt: ok ? nowIso() : null,
      };
    } catch {
      return {
        status: 'failed',
        httpStatus: 503,
        signatureHeader,
        responseSnippet: 'Endpoint unreachable or timed out (site offline)',
        deliveredAt: null,
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private async dispatchMerchantWebhook(userId: string, invoice: InvoiceRecord, trxId: string): Promise<void> {
    const now = nowIso();
    const logId = generateShortId('wh');
    const payloadJson = JSON.stringify({
      event: 'payment.verified',
      invoice_id: invoice.id,
      track_id: invoice.track_id,
      source_site: invoice.source_site,
      method: invoice.method ?? 'MFS',
      provider: invoice.provider,
      trx_id: trxId,
      tx_hash: invoice.method === 'USDT_BEP20' ? trxId : undefined,
      amount_bdt: invoice.amount_bdt,
      amount_usdt: invoice.method === 'USDT_BEP20' ? invoice.amount_usdt ?? null : undefined,
      verified_at: now,
    });

    if (this.db) {
      const user = await this.db
        .prepare('SELECT webhook_url, webhook_secret FROM users WHERE id = ? LIMIT 1')
        .bind(userId)
        .first<{ webhook_url: string; webhook_secret: string }>();
      if (!user?.webhook_url) return;

      const delivery = await this.executeSignedWebhookPost(
        user.webhook_url,
        payloadJson,
        user.webhook_secret
      );

      await this.db
        .prepare(
          `INSERT INTO webhook_logs
           (id, user_id, invoice_id, source_site, target_url, event_type, status, http_status, signature_header, payload_json, response_snippet, attempt_count, delivered_at, created_at)
           VALUES (?, ?, ?, ?, ?, 'payment.verified', ?, ?, ?, ?, ?, 1, ?, ?)`
        )
        .bind(
          logId,
          userId,
          invoice.id,
          invoice.source_site,
          user.webhook_url,
          delivery.status,
          delivery.httpStatus,
          delivery.signatureHeader,
          payloadJson,
          delivery.responseSnippet,
          delivery.deliveredAt,
          now
        )
        .run();
      return;
    }

    const store = await getMemoryStore();
    const user = store.users.find((u) => u.id === userId);
    if (!user?.webhook_url) return;

    const delivery = await this.executeSignedWebhookPost(
      user.webhook_url,
      payloadJson,
      user.webhook_secret
    );

    store.webhook_logs.unshift({
      id: logId,
      user_id: userId,
      invoice_id: invoice.id,
      source_site: invoice.source_site,
      target_url: user.webhook_url,
      event_type: 'payment.verified',
      status: delivery.status,
      http_status: delivery.httpStatus,
      signature_header: delivery.signatureHeader,
      payload_json: payloadJson,
      response_snippet: delivery.responseSnippet,
      attempt_count: 1,
      delivered_at: delivery.deliveredAt,
      created_at: now,
    });
  }

  async resendWebhook(
    userId: string,
    webhookId: string
  ): Promise<{ ok: true; webhook: WebhookLogRecord } | { ok: false; code: number; error: string }> {
    if (this.db) {
      const existing = await this.db
        .prepare('SELECT * FROM webhook_logs WHERE id = ? AND user_id = ? LIMIT 1')
        .bind(webhookId, userId)
        .first<WebhookLogRecord>();
      if (!existing) {
        return { ok: false, code: 404, error: 'Webhook log not found.' };
      }
      const user = await this.db
        .prepare('SELECT webhook_secret FROM users WHERE id = ? LIMIT 1')
        .bind(userId)
        .first<{ webhook_secret: string }>();

      const delivery = await this.executeSignedWebhookPost(
        existing.target_url,
        existing.payload_json,
        user?.webhook_secret || '',
        true
      );
      const nextAttempt = Number(existing.attempt_count || 1) + 1;

      await this.db
        .prepare(
          `UPDATE webhook_logs
           SET status = ?, http_status = ?, signature_header = ?, response_snippet = ?, attempt_count = ?, delivered_at = ?
           WHERE id = ? AND user_id = ?`
        )
        .bind(
          delivery.status,
          delivery.httpStatus,
          delivery.signatureHeader,
          delivery.responseSnippet,
          nextAttempt,
          delivery.deliveredAt,
          webhookId,
          userId
        )
        .run();

      return {
        ok: true,
        webhook: {
          ...existing,
          status: delivery.status,
          http_status: delivery.httpStatus,
          signature_header: delivery.signatureHeader,
          response_snippet: delivery.responseSnippet,
          attempt_count: nextAttempt,
          delivered_at: delivery.deliveredAt,
        },
      };
    }

    const store = await getMemoryStore();
    const existing = store.webhook_logs.find((w) => w.id === webhookId && w.user_id === userId);
    if (!existing) {
      return { ok: false, code: 404, error: 'Webhook log not found.' };
    }
    const user = store.users.find((u) => u.id === userId);
    const delivery = await this.executeSignedWebhookPost(
      existing.target_url,
      existing.payload_json,
      user?.webhook_secret || '',
      true
    );

    existing.status = delivery.status;
    existing.http_status = delivery.httpStatus;
    existing.signature_header = delivery.signatureHeader;
    existing.response_snippet = delivery.responseSnippet;
    existing.attempt_count += 1;
    existing.delivered_at = delivery.deliveredAt;

    return { ok: true, webhook: existing };
  }

  async processTakaPulseWebhook(input: {
    invoiceRef: string;
    transactionId: string;
    provider?: PaymentProvider;
    reportedAmount?: number;
    takaPulseConfig: { enabled: boolean; baseUrl: string; brandKey: string };
    webhookEndpointUrl: string;
  }): Promise<{
    ok: boolean;
    code: number;
    idempotent?: boolean;
    error?: string;
    invoice?: InvoiceRecord;
  }> {
    if (!input.takaPulseConfig.enabled || !input.takaPulseConfig.baseUrl || !input.takaPulseConfig.brandKey) {
      return { ok: false, code: 400, error: 'TakaPulse gateway is not enabled or configured.' };
    }

    const urlCheck = validateSafeExternalUrl(input.takaPulseConfig.baseUrl);
    if (!urlCheck.ok || !urlCheck.url) {
      return { ok: false, code: 400, error: 'Configured TakaPulse App Base URL is invalid.' };
    }

    const cleanTxId = normalizeTrxId(input.transactionId);
    if (cleanTxId.length < 4) {
      return { ok: false, code: 400, error: 'Invalid transaction_id in webhook payload.' };
    }

    // Look up invoice cleanly
    let invoice: InvoiceRecord | null = null;
    if (this.db) {
      invoice = await this.db
        .prepare('SELECT * FROM invoices WHERE id = ? OR track_id = ? LIMIT 1')
        .bind(input.invoiceRef, input.invoiceRef)
        .first<InvoiceRecord>();
    } else {
      const store = await getMemoryStore();
      invoice =
        store.invoices.find((i) => i.id === input.invoiceRef || i.track_id === input.invoiceRef) ?? null;
    }

    if (!invoice) {
      return { ok: false, code: 404, error: 'Invoice not found for webhook notification.' };
    }

    // Strict idempotency check #1: invoice already verified
    if (invoice.status === 'verified') {
      return { ok: true, code: 200, idempotent: true, invoice };
    }

    // Strict idempotency check #2: transaction_id already settled on another invoice
    if (this.db) {
      const dupInv = await this.db
        .prepare('SELECT id FROM invoices WHERE matched_trx_id = ? LIMIT 1')
        .bind(cleanTxId)
        .first<{ id: string }>();
      if (dupInv) {
        if (dupInv.id === invoice.id) {
          return { ok: true, code: 200, idempotent: true, invoice };
        }
        return { ok: false, code: 409, error: `Transaction ${cleanTxId} has already been credited.` };
      }
    } else {
      const store = await getMemoryStore();
      const dupInv = store.invoices.find((i) => i.matched_trx_id === cleanTxId);
      if (dupInv) {
        if (dupInv.id === invoice.id) {
          return { ok: true, code: 200, idempotent: true, invoice };
        }
        return { ok: false, code: 409, error: `Transaction ${cleanTxId} has already been credited.` };
      }
    }

    // Server-to-server verification against configured TakaPulse App Base URL + Brand Key
    const verifyBase = urlCheck.url.replace(/\/+$/, '');
    const verifyUrl = `${verifyBase}/api/payment/verify`;
    let verifiedRemote = false;
    let verifiedAmount = Number(invoice.amount_bdt);
    let verifiedProvider: PaymentProvider = input.provider ?? invoice.provider;

    try {
      const verifyRes = await fetch(verifyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'Brand-Key': input.takaPulseConfig.brandKey,
          'API-KEY': input.takaPulseConfig.brandKey,
        },
        body: JSON.stringify({
          transaction_id: input.transactionId,
          trx_id: input.transactionId,
        }),
        signal: AbortSignal.timeout(6000),
        redirect: 'error',
      });

      if (!verifyRes.ok) {
        return {
          ok: false,
          code: 502,
          error: `TakaPulse verify endpoint returned HTTP ${verifyRes.status}.`,
        };
      }

      const verifyJson = (await verifyRes.json()) as Record<string, unknown>;
      const statusStr = String(verifyJson.status ?? '').trim().toLowerCase();
      const isOkFlag =
        verifyJson.verified === true ||
        verifyJson.ok === true ||
        verifyJson.status === true ||
        ['completed', 'complete', 'success', 'succeeded', 'paid', 'verified'].includes(statusStr);

      if (!isOkFlag) {
        return {
          ok: false,
          code: 422,
          error: 'TakaPulse payment status is not completed yet.',
        };
      }

      const rawAmt = Number(verifyJson.amount ?? verifyJson.amount_bdt ?? input.reportedAmount ?? invoice.amount_bdt);
      if (Number.isFinite(rawAmt) && rawAmt > 0) {
        verifiedAmount = rawAmt;
      }

      if (verifiedAmount + 0.01 < Number(invoice.amount_bdt)) {
        return {
          ok: false,
          code: 422,
          error: `Paid amount ৳${verifiedAmount} is below invoice amount ৳${invoice.amount_bdt}.`,
        };
      }

      const rawProv = String(verifyJson.payment_method ?? verifyJson.provider ?? '').trim().toLowerCase();
      if (rawProv === 'bkash' || rawProv === 'nagad' || rawProv === 'rocket') {
        verifiedProvider = rawProv;
      }

      verifiedRemote = true;
    } catch {
      return {
        ok: false,
        code: 502,
        error: 'Could not reach TakaPulse verification server. Please retry.',
      };
    }

    if (!verifiedRemote) {
      return { ok: false, code: 502, error: 'Payment verification did not succeed.' };
    }

    const now = nowIso();
    const webhookLogId = generateShortId('wh');
    const safeEventPayload = JSON.stringify({
      event: 'takapulse.webhook.verified',
      invoice_id: invoice.id,
      track_id: invoice.track_id,
      transaction_id: cleanTxId,
      provider: verifiedProvider,
      amount_bdt: verifiedAmount,
      verified_at: now,
    });

    if (this.db) {
      const updRes = await this.db
        .prepare(
          `UPDATE invoices
           SET status = 'verified', provider = ?, matched_trx_id = ?, verified_at = ?
           WHERE id = ? AND status = 'pending'`
        )
        .bind(verifiedProvider, cleanTxId, now, invoice.id)
        .run();

      if ((updRes.meta.changes ?? 0) !== 1) {
        const latest = await this.db
          .prepare('SELECT * FROM invoices WHERE id = ? LIMIT 1')
          .bind(invoice.id)
          .first<InvoiceRecord>();
        if (latest && latest.status === 'verified') {
          return { ok: true, code: 200, idempotent: true, invoice: latest };
        }
        return { ok: false, code: 409, error: 'Invoice state changed concurrently.' };
      }

      const verifiedInvoice: InvoiceRecord = {
        ...invoice,
        status: 'verified',
        provider: verifiedProvider,
        matched_trx_id: cleanTxId,
        verified_at: now,
      };

      await this.db
        .prepare(
          `INSERT INTO webhook_logs
           (id, user_id, invoice_id, source_site, target_url, event_type, status, http_status, signature_header, payload_json, response_snippet, attempt_count, delivered_at, created_at)
           VALUES (?, ?, ?, ?, ?, 'takapulse.webhook', 'delivered', 200, 'Brand-Key-Verified', ?, '{"verified":true}', 1, ?, ?)`
        )
        .bind(
          webhookLogId,
          invoice.user_id,
          invoice.id,
          invoice.source_site,
          input.webhookEndpointUrl,
          safeEventPayload,
          now,
          now
        )
        .run();

      await this.dispatchMerchantWebhook(verifiedInvoice.user_id, verifiedInvoice, cleanTxId);
      return { ok: true, code: 200, idempotent: false, invoice: verifiedInvoice };
    }

    const store = await getMemoryStore();
    if (invoice.status !== 'pending') {
      return { ok: true, code: 200, idempotent: true, invoice };
    }

    invoice.status = 'verified';
    invoice.provider = verifiedProvider;
    invoice.matched_trx_id = cleanTxId;
    invoice.verified_at = now;

    store.webhook_logs.unshift({
      id: webhookLogId,
      user_id: invoice.user_id,
      invoice_id: invoice.id,
      source_site: invoice.source_site,
      target_url: input.webhookEndpointUrl,
      event_type: 'takapulse.webhook',
      status: 'delivered',
      http_status: 200,
      signature_header: 'Brand-Key-Verified',
      payload_json: safeEventPayload,
      response_snippet: '{"verified":true}',
      attempt_count: 1,
      delivered_at: now,
      created_at: now,
    });

    await this.dispatchMerchantWebhook(invoice.user_id, invoice, cleanTxId);
    return { ok: true, code: 200, idempotent: false, invoice };
  }

  async manualApproveSmsAdmin(
    smsId: string,
    invoiceId?: string
  ): Promise<{ ok: boolean; code: number; error?: string; sms?: SmsLogRecord; invoice?: InvoiceRecord }> {
    const now = nowIso();

    if (this.db) {
      const sms = await this.db
        .prepare('SELECT * FROM sms_logs WHERE id = ? LIMIT 1')
        .bind(smsId)
        .first<SmsLogRecord>();
      if (!sms) return { ok: false, code: 404, error: 'SMS entry not found.' };
      if (sms.status !== 'unused') {
        return { ok: false, code: 409, error: 'SMS entry has already been processed.' };
      }

      let invoice: InvoiceRecord | null = null;
      if (invoiceId) {
        invoice = await this.db
          .prepare('SELECT * FROM invoices WHERE id = ? AND status = ? LIMIT 1')
          .bind(invoiceId, 'pending')
          .first<InvoiceRecord>();
        if (!invoice) {
          return { ok: false, code: 404, error: 'Target pending invoice not found.' };
        }
      }

      const claim = await this.db
        .prepare(
          `UPDATE sms_logs
           SET status = 'manual', matched_invoice_id = ?, matched_at = ?
           WHERE id = ? AND status = 'unused'`
        )
        .bind(invoice?.id ?? null, now, sms.id)
        .run();
      if ((claim.meta.changes ?? 0) !== 1) {
        return { ok: false, code: 409, error: 'SMS entry was already claimed.' };
      }

      if (invoice) {
        await this.db
          .prepare(
            `UPDATE invoices
             SET status = 'verified', provider = ?, matched_trx_id = ?, matched_sms_id = ?, verified_at = ?
             WHERE id = ? AND status = 'pending'`
          )
          .bind(sms.provider, sms.trx_id, sms.id, now, invoice.id)
          .run();

        invoice = {
          ...invoice,
          status: 'verified',
          provider: sms.provider,
          matched_trx_id: sms.trx_id,
          matched_sms_id: sms.id,
          verified_at: now,
        };
        await this.dispatchMerchantWebhook(invoice.user_id, invoice, sms.trx_id);
      }

      return {
        ok: true,
        code: 200,
        sms: { ...sms, status: 'manual', matched_invoice_id: invoice?.id ?? null, matched_at: now },
        invoice: invoice ?? undefined,
      };
    }

    const store = await getMemoryStore();
    const sms = store.sms_logs.find((s) => s.id === smsId);
    if (!sms) return { ok: false, code: 404, error: 'SMS entry not found.' };
    if (sms.status !== 'unused') {
      return { ok: false, code: 409, error: 'SMS entry has already been processed.' };
    }

    let invoice: InvoiceRecord | undefined;
    if (invoiceId) {
      invoice = store.invoices.find((i) => i.id === invoiceId && i.status === 'pending');
      if (!invoice) {
        return { ok: false, code: 404, error: 'Target pending invoice not found.' };
      }
    }

    sms.status = 'manual';
    sms.matched_invoice_id = invoice?.id ?? null;
    sms.matched_at = now;

    if (invoice) {
      invoice.status = 'verified';
      invoice.provider = sms.provider;
      invoice.matched_trx_id = sms.trx_id;
      invoice.matched_sms_id = sms.id;
      invoice.verified_at = now;
      await this.dispatchMerchantWebhook(invoice.user_id, invoice, sms.trx_id);
    }

    return { ok: true, code: 200, sms, invoice };
  }

  async getMerchantPlanCheck(userId: string): Promise<{
    found: boolean;
    active: boolean;
    status: MerchantPlanStatus;
    plan_name: string;
    plan_expires_at: string | null;
    days_remaining: number;
  }> {
    const user = await this.getUserById(userId);
    if (!user) {
      return {
        found: false,
        active: false,
        status: 'expired',
        plan_name: DEFAULT_PLAN_NAME,
        plan_expires_at: null,
        days_remaining: 0,
      };
    }
    const state = computeUserPlanState(user);
    return {
      found: true,
      active: state.is_active,
      status: state.effective_status,
      plan_name: state.plan_name,
      plan_expires_at: state.plan_expires_at,
      days_remaining: state.days_remaining,
    };
  }

  async getInvoiceOwnerPlanCheck(invoiceIdOrTrackId: string): Promise<{
    invoiceFound: boolean;
    userId: string | null;
    active: boolean;
    status: MerchantPlanStatus;
    plan_expires_at: string | null;
  }> {
    let ownerId: string | null = null;
    if (this.db) {
      const inv = await this.db
        .prepare('SELECT user_id FROM invoices WHERE id = ? OR track_id = ? LIMIT 1')
        .bind(invoiceIdOrTrackId, invoiceIdOrTrackId)
        .first<{ user_id: string }>();
      ownerId = inv?.user_id ?? null;
    } else {
      const store = await getMemoryStore();
      const inv = store.invoices.find(
        (i) => i.id === invoiceIdOrTrackId || i.track_id === invoiceIdOrTrackId
      );
      ownerId = inv?.user_id ?? null;
    }
    if (!ownerId) {
      return {
        invoiceFound: false,
        userId: null,
        active: false,
        status: 'expired',
        plan_expires_at: null,
      };
    }
    const check = await this.getMerchantPlanCheck(ownerId);
    return {
      invoiceFound: true,
      userId: ownerId,
      active: check.active,
      status: check.status,
      plan_expires_at: check.plan_expires_at,
    };
  }

  async submitMerchantPlanRenewal(input: {
    userId: string;
    provider: PaymentProvider;
    amountBdt: number;
    trxId: string;
    senderNumber?: string;
    planName?: string;
  }): Promise<
    | { ok: true; payment: SubscriptionPaymentRecord }
    | { ok: false; code: number; error: string }
  > {
    const trxId = normalizeTrxId(input.trxId);
    if (trxId.length < 6) {
      return { ok: false, code: 400, error: 'Enter a valid Transaction ID (at least 6 characters).' };
    }
    const senderNumber = normalizeBdPhone(input.senderNumber || '');
    const planName = (input.planName || '').trim() || DEFAULT_PLAN_NAME;
    const now = nowIso();
    const id = generateShortId('subpay');

    if (this.db) {
      const user = await this.getUserById(input.userId);
      if (!user) {
        return { ok: false, code: 404, error: 'Merchant account not found.' };
      }

      const duplicate = await this.db
        .prepare('SELECT id FROM subscription_payments WHERE trx_id = ? AND provider = ? LIMIT 1')
        .bind(trxId, input.provider)
        .first<{ id: string }>();
      if (duplicate) {
        return {
          ok: false,
          code: 409,
          error: 'This Transaction ID has already been submitted for a subscription payment.',
        };
      }

      await this.db
        .prepare(
          `INSERT INTO subscription_payments (id, user_id, plan_name, provider, amount_bdt, trx_id, sender_number, status, admin_note, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', '', ?)`
        )
        .bind(id, input.userId, planName, input.provider, input.amountBdt, trxId, senderNumber, now)
        .run();

      const planState = computeUserPlanState(user);
      if (!planState.is_active) {
        try {
          await this.db
            .prepare('UPDATE users SET plan_name = ?, plan_status = ?, updated_at = ? WHERE id = ?')
            .bind(planName, 'pending', now, input.userId)
            .run();
        } catch {
          // Guard if users table lacks plan columns on older D1 instances
        }
      }

      return {
        ok: true,
        payment: {
          id,
          user_id: input.userId,
          plan_name: planName,
          provider: input.provider,
          amount_bdt: input.amountBdt,
          trx_id: trxId,
          sender_number: senderNumber,
          status: 'pending',
          admin_note: '',
          reviewed_at: null,
          created_at: now,
        },
      };
    }

    const store = await getMemoryStore();
    const user = store.users.find((u) => u.id === input.userId);
    if (!user) {
      return { ok: false, code: 404, error: 'Merchant account not found.' };
    }
    if (
      store.subscription_payments.some(
        (p) => p.trx_id === trxId && p.provider === input.provider
      )
    ) {
      return {
        ok: false,
        code: 409,
        error: 'This Transaction ID has already been submitted for a subscription payment.',
      };
    }

    const payment: SubscriptionPaymentRecord = {
      id,
      user_id: input.userId,
      plan_name: planName,
      provider: input.provider,
      amount_bdt: input.amountBdt,
      trx_id: trxId,
      sender_number: senderNumber,
      status: 'pending',
      admin_note: '',
      reviewed_at: null,
      created_at: now,
    };
    store.subscription_payments.unshift(payment);

    const planState = computeUserPlanState(user);
    if (!planState.is_active) {
      user.plan_name = planName;
      user.plan_status = 'pending';
      user.updated_at = now;
    }

    return { ok: true, payment };
  }

  async reviewSubscriptionPayment(
    paymentId: string,
    decision: 'approve' | 'reject',
    adminNote = '',
    days = 30
  ): Promise<
    | { ok: true; payment: SubscriptionPaymentRecord; plan_expires_at: string | null }
    | { ok: false; code: number; error: string }
  > {
    const now = nowIso();
    const safeDays = Math.max(1, Math.min(365, Math.round(days)));
    const note = adminNote.trim().slice(0, 200);

    if (this.db) {
      const payment = await this.db
        .prepare('SELECT * FROM subscription_payments WHERE id = ? LIMIT 1')
        .bind(paymentId)
        .first<SubscriptionPaymentRecord>();
      if (!payment) {
        return { ok: false, code: 404, error: 'Subscription payment record not found.' };
      }
      if (payment.status !== 'pending') {
        return { ok: false, code: 409, error: `This payment request was already ${payment.status}.` };
      }

      const nextStatus = decision === 'approve' ? 'approved' : 'rejected';
      await this.db
        .prepare('UPDATE subscription_payments SET status = ?, admin_note = ?, reviewed_at = ? WHERE id = ?')
        .bind(nextStatus, note, now, paymentId)
        .run();

      let nextExpiresAt: string | null = null;
      const user = await this.getUserById(payment.user_id);
      if (user) {
        if (decision === 'approve') {
          nextExpiresAt = extendIsoByDays(user.plan_expires_at, safeDays);
          await this.db
            .prepare(
              'UPDATE users SET plan_name = ?, plan_status = ?, plan_expires_at = ?, updated_at = ? WHERE id = ?'
            )
            .bind(payment.plan_name || DEFAULT_PLAN_NAME, 'active', nextExpiresAt, now, user.id)
            .run();
        } else {
          const currentState = computeUserPlanState(user);
          if (!currentState.is_active) {
            await this.db
              .prepare('UPDATE users SET plan_status = ?, updated_at = ? WHERE id = ?')
              .bind('expired', now, user.id)
              .run();
          }
          nextExpiresAt = user.plan_expires_at ?? null;
        }
      }

      return {
        ok: true,
        payment: {
          ...payment,
          status: nextStatus,
          admin_note: note,
          reviewed_at: now,
        },
        plan_expires_at: nextExpiresAt,
      };
    }

    const store = await getMemoryStore();
    const payment = store.subscription_payments.find((p) => p.id === paymentId);
    if (!payment) {
      return { ok: false, code: 404, error: 'Subscription payment record not found.' };
    }
    if (payment.status !== 'pending') {
      return { ok: false, code: 409, error: `This payment request was already ${payment.status}.` };
    }

    payment.status = decision === 'approve' ? 'approved' : 'rejected';
    payment.admin_note = note;
    payment.reviewed_at = now;

    const user = store.users.find((u) => u.id === payment.user_id);
    let nextExpiresAt: string | null = null;
    if (user) {
      if (decision === 'approve') {
        nextExpiresAt = extendIsoByDays(user.plan_expires_at, safeDays);
        user.plan_name = payment.plan_name || DEFAULT_PLAN_NAME;
        user.plan_status = 'active';
        user.plan_expires_at = nextExpiresAt;
        user.updated_at = now;
      } else {
        const currentState = computeUserPlanState(user);
        if (!currentState.is_active) {
          user.plan_status = 'expired';
          user.updated_at = now;
        }
        nextExpiresAt = user.plan_expires_at ?? null;
      }
    }

    return { ok: true, payment, plan_expires_at: nextExpiresAt };
  }

  async extendMerchantPlan(
    userId: string,
    days = 30,
    planName?: string
  ): Promise<
    | { ok: true; plan_name: string; plan_status: MerchantPlanStatus; plan_expires_at: string }
    | { ok: false; code: number; error: string }
  > {
    const safeDays = Math.max(1, Math.min(365, Math.round(days)));
    const now = nowIso();

    if (this.db) {
      const user = await this.getUserById(userId);
      if (!user) {
        return { ok: false, code: 404, error: 'Merchant not found.' };
      }
      const nextPlanName = (planName || '').trim() || user.plan_name || DEFAULT_PLAN_NAME;
      const nextExpiresAt = extendIsoByDays(user.plan_expires_at, safeDays);
      await this.db
        .prepare(
          'UPDATE users SET plan_name = ?, plan_status = ?, plan_expires_at = ?, updated_at = ? WHERE id = ?'
        )
        .bind(nextPlanName, 'active', nextExpiresAt, now, userId)
        .run();
      return {
        ok: true,
        plan_name: nextPlanName,
        plan_status: 'active',
        plan_expires_at: nextExpiresAt,
      };
    }

    const store = await getMemoryStore();
    const user = store.users.find((u) => u.id === userId);
    if (!user) {
      return { ok: false, code: 404, error: 'Merchant not found.' };
    }
    const nextPlanName = (planName || '').trim() || user.plan_name || DEFAULT_PLAN_NAME;
    const nextExpiresAt = extendIsoByDays(user.plan_expires_at, safeDays);
    user.plan_name = nextPlanName;
    user.plan_status = 'active';
    user.plan_expires_at = nextExpiresAt;
    user.updated_at = now;
    return {
      ok: true,
      plan_name: nextPlanName,
      plan_status: 'active',
      plan_expires_at: nextExpiresAt,
    };
  }

  async expireMerchantPlan(
    userId: string
  ): Promise<{ ok: true } | { ok: false; code: number; error: string }> {
    const now = nowIso();
    if (this.db) {
      const user = await this.getUserById(userId);
      if (!user) {
        return { ok: false, code: 404, error: 'Merchant not found.' };
      }
      await this.db
        .prepare('UPDATE users SET plan_status = ?, plan_expires_at = ?, updated_at = ? WHERE id = ?')
        .bind('expired', now, now, userId)
        .run();
      return { ok: true };
    }

    const store = await getMemoryStore();
    const user = store.users.find((u) => u.id === userId);
    if (!user) {
      return { ok: false, code: 404, error: 'Merchant not found.' };
    }
    user.plan_status = 'expired';
    user.plan_expires_at = now;
    user.updated_at = now;
    return { ok: true };
  }

  async getAdminOverview(): Promise<AdminOverviewResponse> {
    const settings = await this.getGatewaySettings();
    if (this.db) {
      type FraudAttemptDbRow = Omit<FraudAttemptRecord, 'flagged'> & { flagged: number | boolean };
      const [usersRes, keysRes, devicesRes, smsRes, invRes, blkRes, frdRes, bepRes, subPayRes] = await Promise.all([
        this.db.prepare('SELECT * FROM users ORDER BY created_at DESC LIMIT 100').all<UserRecord>().catch(() => ({ results: [] as UserRecord[], success: true, meta: {} })),
        this.db.prepare('SELECT * FROM api_keys ORDER BY created_at DESC LIMIT 200').all<ApiKeyRecord>().catch(() => ({ results: [] as ApiKeyRecord[], success: true, meta: {} })),
        this.db.prepare('SELECT * FROM pay_devices ORDER BY last_heartbeat_at DESC LIMIT 100').all<PayDeviceRecord>().catch(() => ({ results: [] as PayDeviceRecord[], success: true, meta: {} })),
        this.db.prepare('SELECT * FROM sms_logs ORDER BY received_at DESC LIMIT 100').all<SmsLogRecord>().catch(() => ({ results: [] as SmsLogRecord[], success: true, meta: {} })),
        this.db.prepare('SELECT * FROM invoices ORDER BY created_at DESC LIMIT 100').all<InvoiceRecord>().catch(() => ({ results: [] as InvoiceRecord[], success: true, meta: {} })),
        this.db.prepare('SELECT * FROM fraud_blacklist ORDER BY created_at DESC LIMIT 100').all<FraudBlacklistRecord>().catch(() => ({ results: [] as FraudBlacklistRecord[], success: true, meta: {} })),
        this.db.prepare('SELECT * FROM fraud_attempts ORDER BY created_at DESC LIMIT 60').all<FraudAttemptDbRow>().catch(() => ({ results: [] as FraudAttemptDbRow[], success: true, meta: {} })),
        this.db.prepare('SELECT * FROM used_bep20_txs ORDER BY verified_at DESC LIMIT 60').all<UsedBep20TxRecord>().catch(() => ({ results: [] as UsedBep20TxRecord[], success: true, meta: {} })),
        this.db
          .prepare('SELECT * FROM subscription_payments ORDER BY created_at DESC LIMIT 80')
          .all<SubscriptionPaymentRecord>()
          .catch(() => ({ results: [] as SubscriptionPaymentRecord[], success: true, meta: {} })),
      ]);

      return this.buildAdminOverviewPayload(
        usersRes.results ?? [],
        keysRes.results ?? [],
        devicesRes.results ?? [],
        smsRes.results ?? [],
        invRes.results ?? [],
        blkRes.results ?? [],
        (frdRes.results ?? []).map((r: FraudAttemptDbRow): FraudAttemptRecord => ({ ...r, flagged: Boolean(r.flagged) })),
        settings,
        bepRes.results ?? [],
        subPayRes.results ?? []
      );
    }

    const store = await getMemoryStore();
    return this.buildAdminOverviewPayload(
      store.users,
      store.api_keys,
      [...store.pay_devices].sort((a, b) => b.last_heartbeat_at.localeCompare(a.last_heartbeat_at)),
      [...store.sms_logs].sort((a, b) => b.received_at.localeCompare(a.received_at)),
      [...store.invoices].sort((a, b) => b.created_at.localeCompare(a.created_at)),
      store.fraud_blacklist,
      store.fraud_attempts,
      settings,
      store.used_bep20_txs,
      [...store.subscription_payments].sort((a, b) => b.created_at.localeCompare(a.created_at))
    );
  }

  private buildAdminOverviewPayload(
    users: UserRecord[],
    apiKeys: ApiKeyRecord[],
    devices: PayDeviceRecord[],
    smsLogs: SmsLogRecord[],
    invoices: InvoiceRecord[],
    blacklist: FraudBlacklistRecord[],
    fraudAlerts: FraudAttemptRecord[],
    settings: GatewaySettingsRecord,
    usedBep20Txs: UsedBep20TxRecord[],
    subPayments: SubscriptionPaymentRecord[]
  ): AdminOverviewResponse {
    const userById = new Map(users.map((u) => [u.id, u]));
    const userMap = new Map(users.map((u) => [u.id, u.business_name || u.name]));

    const globalVerifiedBdt = invoices
      .filter((i) => i.status === 'verified' && i.verified_at && isSameUtcDay(i.verified_at))
      .reduce((acc, i) => acc + Number(i.amount_bdt), 0);

    const onlineDevices = devices.filter((d) => d.status === 'online').length;
    const offlineDevices = devices.filter((d) => d.status !== 'online').length;
    const unmatchedSms = smsLogs.filter((s) => s.status === 'unused').length;
    const totalApiRequests = apiKeys.reduce((acc, k) => acc + Number(k.requests_today || 0), 0);
    const flaggedAttempts = fraudAlerts.filter((a) => a.flagged).length;

    const merchants: AdminMerchantSummary[] = users.map((u) => {
      const mInvoices = invoices.filter((i) => i.user_id === u.id);
      const mKeys = apiKeys.filter((k) => k.user_id === u.id);
      const mDevices = devices.filter((d) => d.user_id === u.id);
      const planState = computeUserPlanState(u);

      const dailyVol = mInvoices
        .filter((i) => i.status === 'verified' && i.verified_at && isSameUtcDay(i.verified_at))
        .reduce((acc, i) => acc + Number(i.amount_bdt), 0);

      return {
        id: u.id,
        name: u.name,
        business_name: u.business_name,
        email: u.email,
        plan_name: planState.plan_name,
        plan_status: planState.plan_status,
        effective_plan_status: planState.effective_status,
        plan_expires_at: planState.plan_expires_at,
        days_remaining: planState.days_remaining,
        daily_verified_bdt: Math.round(dailyVol * 100) / 100,
        api_requests_today: mKeys.reduce((acc, k) => acc + Number(k.requests_today || 0), 0),
        active_keys: mKeys.filter((k) => k.status === 'active').length,
        online_devices: mDevices.filter((d) => d.status === 'online').length,
        total_devices: mDevices.length,
        created_at: u.created_at,
      };
    });

    const subscriptionPayments: AdminSubscriptionPaymentRow[] = subPayments.map((p) => {
      const owner = userById.get(p.user_id);
      return {
        ...p,
        merchant_name: owner?.name || 'Merchant',
        merchant_email: owner?.email || '',
        business_name: owner?.business_name || owner?.name || 'Merchant',
      };
    });

    const activeSubscriptions = merchants.filter((m) => m.effective_plan_status === 'active').length;
    const pendingPlanPayments = subscriptionPayments.filter((p) => p.status === 'pending').length;

    return {
      totals: {
        global_verified_bdt: Math.round(globalVerifiedBdt * 100) / 100,
        online_devices: onlineDevices,
        offline_devices: offlineDevices,
        unmatched_sms: unmatchedSms,
        total_merchants: users.length,
        active_subscriptions: activeSubscriptions,
        pending_plan_payments: pendingPlanPayments,
        total_api_requests: totalApiRequests,
        blacklist_count: blacklist.length,
        flagged_attempts: flaggedAttempts,
        used_bep20_count: usedBep20Txs.length,
      },
      settings,
      used_bep20_txs: usedBep20Txs,
      devices: devices.map(({ device_token_hash: _ignored, ...rest }) => ({
        ...rest,
        merchant_name: userMap.get(rest.user_id) ?? 'Merchant',
      })),
      sms_queue: smsLogs.map((s) => ({
        ...s,
        merchant_name: userMap.get(s.user_id) ?? 'Merchant',
      })),
      pending_invoices: invoices
        .filter((i) => i.status === 'pending')
        .map((i) => ({
          ...i,
          merchant_name: userMap.get(i.user_id) ?? 'Merchant',
        })),
      merchants,
      subscription_payments: subscriptionPayments,
      blacklist,
      fraud_alerts: fraudAlerts,
    };
  }
}
