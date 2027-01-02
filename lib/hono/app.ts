import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { DEFAULT_MERCHANT_ID, GatewayRepository } from '../db/repository';
import {
  consumeOAuthStateEntry,
  createAdminSessionToken,
  createOAuthStateEntry,
  createSignedUserSessionToken,
  decryptSettingSecret,
  encryptSettingSecret,
  generateShortId,
  getClaimedAdminPasscodeHash,
  hashPasscode,
  isAllowedBrandingAssetUrl,
  normalizeBdPhone,
  normalizeTrxId,
  OAUTH_STATE_COOKIE_NAME,
  parseCookieHeader,
  sanitizeUploadedSvg,
  setClaimedAdminPasscodeHash,
  timingSafeEqualString,
  USER_SESSION_COOKIE_NAME,
  validateSafeExternalUrl,
  verifyAdminSessionToken,
  verifyPasscode,
  verifySignedUserSessionToken,
} from '../security';
import { isValidBep20Address, normalizeTxHash, normalizeWalletAddress } from '../bep20';
import { buildSampleSmsBody, parseBangladeshMfsSms } from '../sms-parser';
import releasesData from '../../src/data/releases.json';
import type { ApkBuildStatus, HonoAppEnv, PaymentProvider } from '../types';

const providerSchema = z.enum(['bkash', 'nagad', 'rocket']);
const methodSchema = z.enum(['MFS', 'USDT_BEP20']);

const createPaymentSchema = z.object({
  method: methodSchema.optional().default('MFS'),
  amount_bdt: z.coerce.number().positive().max(500000),
  amount_usdt: z.coerce.number().positive().max(100000).optional(),
  provider: providerSchema.default('bkash'),
  source_site: z.string().trim().max(80).optional(),
  customer_name: z.string().trim().max(120).optional().default(''),
  customer_phone: z.string().trim().max(24).optional().default(''),
  redirect_url: z.string().trim().max(500).optional().default(''),
  expires_in_minutes: z.coerce.number().int().min(5).max(180).optional().default(30),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

const verifyPaymentSchema = z.object({
  invoice_id: z.string().trim().min(1).max(80).optional(),
  track_id: z.string().trim().min(1).max(80).optional(),
  trx_id: z.string().trim().min(6).max(32),
  amount_bdt: z.coerce.number().positive().max(500000),
  provider: providerSchema,
});

const verifyBep20Schema = z.object({
  invoice_id: z.string().trim().min(1).max(80).optional(),
  track_id: z.string().trim().min(1).max(80).optional(),
  tx_hash: z.string().trim().min(10).max(100),
});

const adminSettingsSchema = z.object({
  bep20_wallet_address: z.string().trim().max(100).optional(),
  bep20_api_url: z.string().trim().max(300).optional(),
  usdt_bdt_rate: z.coerce.number().positive().max(10000).optional(),
  site_name: z.string().trim().min(1).max(80).optional(),
  site_tagline: z.string().trim().max(160).optional(),
  site_url: z.string().trim().max(260).optional(),
  logo_url: z.string().trim().max(2_500_000).optional(),
  favicon_url: z.string().trim().max(2_500_000).optional(),
  google_auth_enabled: z.boolean().optional(),
  google_client_id: z.string().trim().max(240).optional(),
  google_client_secret: z.string().trim().max(240).optional(),
  clear_google_client_secret: z.boolean().optional(),
});

const adminPaymentSettingsSchema = z.object({
  takapulse_enabled: z.boolean(),
  takapulse_base_url: z.string().trim().max(300).optional().default(''),
  takapulse_brand_key: z.string().trim().max(240).optional(),
  clear_takapulse_brand_key: z.boolean().optional(),
  manual_bkash_enabled: z.boolean().optional().default(true),
  manual_bkash_number: z.string().trim().max(24).optional().default(''),
  manual_nagad_enabled: z.boolean().optional().default(true),
  manual_nagad_number: z.string().trim().max(24).optional().default(''),
  manual_rocket_enabled: z.boolean().optional().default(true),
  manual_rocket_number: z.string().trim().max(24).optional().default(''),
});

const authLoginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(6).max(128),
});

const authSignupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  business_name: z.string().trim().max(100).optional(),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(128),
});

const smsWebhookSchema = z.object({
  sender_address: z.string().trim().max(64).optional().default(''),
  body: z.string().trim().min(8).max(1000),
  provider: providerSchema.optional(),
  trx_id: z.string().trim().min(6).max(32).optional(),
  amount_bdt: z.coerce.number().positive().max(500000).optional(),
  sender_number: z.string().trim().max(24).optional(),
});

const heartbeatSchema = z.object({
  battery_level: z.coerce.number().int().min(0).max(100).optional(),
  app_version: z.string().trim().max(24).optional(),
});

const merchantSettingsSchema = z.object({
  business_name: z.string().trim().min(2).max(120).optional(),
  bkash_number: z.string().trim().max(20).optional(),
  nagad_number: z.string().trim().max(20).optional(),
  rocket_number: z.string().trim().max(20).optional(),
  webhook_url: z.string().trim().max(500).optional(),
});

const createApiKeySchema = z.object({
  label: z.string().trim().min(2).max(80),
  rotate_key_id: z.string().trim().max(80).optional(),
});

const registerDeviceSchema = z.object({
  device_name: z.string().trim().min(2).max(80),
  sim_slot: z.string().trim().min(2).max(60).default('SIM 1'),
});

const simulateSmsSchema = z.object({
  provider: providerSchema,
  amount_bdt: z.coerce.number().positive().max(500000),
  trx_id: z.string().trim().min(6).max(24).optional(),
  sender_number: z.string().trim().max(24).optional(),
});

const adminPasscodeSchema = z.object({
  passcode: z.string().min(6).max(128),
});

const adminManualMatchSchema = z.object({
  invoice_id: z.string().trim().max(80).optional(),
});

const adminDeviceStatusSchema = z.object({
  status: z.enum(['online', 'offline', 'revoked']),
});

const adminBlacklistSchema = z.object({
  entry_type: z.enum(['sender', 'trx_id']),
  value: z.string().trim().min(6).max(32),
  reason: z.string().trim().max(200).optional().default('Flagged by admin'),
});

const apkBuildRequestSchema = z.object({
  app_name: z.string().trim().min(2).max(50),
  logo_url: z.string().trim().max(500).optional().default(''),
  package_suffix: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]{2,32}$/, 'Package suffix must use 2–32 lowercase letters and numbers only.'),
});

const merchantRenewPlanSchema = z.object({
  provider: providerSchema,
  trx_id: z.string().trim().min(6).max(32),
  amount_bdt: z.coerce.number().positive().max(100000),
  sender_number: z.string().trim().max(24).optional().default(''),
  plan_name: z.string().trim().max(80).optional(),
});

const adminReviewSubSchema = z.object({
  admin_note: z.string().trim().max(200).optional().default(''),
  days: z.coerce.number().int().min(1).max(365).optional().default(30),
});

const adminExtendPlanSchema = z.object({
  days: z.coerce.number().int().min(1).max(365).optional().default(30),
  plan_name: z.string().trim().max(80).optional(),
});

const ZXSTUDIO_APK_REPO = 'mdjaed820-stack/takapulse-sms-apk';

function isLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '0.0.0.0' || lower === '::1';
}

function resolveSiteOrigin(c: Context<HonoAppEnv>, siteUrlOverride?: string): string {
  const override = (siteUrlOverride ?? '').trim();
  if (override) {
    const check = validateSafeExternalUrl(override);
    if (check.ok && check.url) {
      return new URL(check.url).origin;
    }
  }

  const reqUrl = new URL(c.req.url);
  if (!isLocalHostname(reqUrl.hostname)) {
    return reqUrl.origin;
  }

  const configured = (c.env?.APP_URL ?? process.env.APP_URL ?? '').trim();
  if (configured && configured.startsWith('http') && !configured.includes('MY_APP_URL')) {
    try {
      return new URL(configured).origin;
    } catch {
      // fall through
    }
  }

  const fwdHost = c.req.header('x-forwarded-host')?.split(',')[0]?.trim();
  if (fwdHost && !isLocalHostname(fwdHost.split(':')[0])) {
    const fwdProto = c.req.header('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
    return `${fwdProto}://${fwdHost}`;
  }

  return reqUrl.origin;
}

function getEncryptionSecretMaterial(c: Context<HonoAppEnv>): string {
  return (
    c.env?.SETTINGS_ENCRYPTION_KEY ??
    process.env.SETTINGS_ENCRYPTION_KEY ??
    c.env?.ADMIN_PASSCODE ??
    process.env.ADMIN_PASSCODE ??
    ''
  ).trim();
}

function buildCookieHeader(
  name: string,
  value: string,
  options: { path?: string; maxAge?: number; httpOnly?: boolean; secure?: boolean; sameSite?: 'None' | 'Lax' }
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${options.path ?? '/'}`);
  if (typeof options.maxAge === 'number') parts.push(`Max-Age=${options.maxAge}`);
  if (options.httpOnly !== false) parts.push('HttpOnly');
  if (options.secure !== false) parts.push('Secure');
  parts.push(`SameSite=${options.sameSite ?? 'None'}`);
  return parts.join('; ');
}

function renderOAuthCallbackHtml(success: boolean, redirectTarget: string, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Sign-in could not be completed.' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const safeTarget = JSON.stringify(redirectTarget).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Sign-in complete. Returning to your workspace...'
    : 'Sign-in could not be completed. You may close this window and try again.';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Signing In</title>
  </head>
  <body style="font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f8fafc;color:#0f172a;">
    <p style="font-size:14px;">${statusText}</p>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = ${safeTarget};
        }
      })();
    </script>
  </body>
</html>`;
}

function arrayBufferToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function getClientIp(c: Context<HonoAppEnv>): string {
  const cfIp = c.req.header('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const xff = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
  if (xff) return xff;
  return '127.0.0.1';
}

function getEnvAdminPasscode(c: Context<HonoAppEnv>): string {
  const raw = c.env?.ADMIN_PASSCODE ?? process.env.ADMIN_PASSCODE ?? '';
  return raw.trim();
}

function getUpdateConfig(c: Context<HonoAppEnv>) {
  const appVersion = (c.env?.APP_VERSION ?? process.env.APP_VERSION ?? '1.0.0').trim() || '1.0.0';
  const packageSlug = (c.env?.PACKAGE_SLUG ?? process.env.PACKAGE_SLUG ?? '').trim();
  const masterPanelUrl = (c.env?.MASTER_PANEL_URL ?? process.env.MASTER_PANEL_URL ?? '').trim();
  const deploymentUpdateToken = (
    c.env?.DEPLOYMENT_UPDATE_TOKEN ??
    process.env.DEPLOYMENT_UPDATE_TOKEN ??
    ''
  ).trim();
  return { appVersion, packageSlug, masterPanelUrl, deploymentUpdateToken };
}

function normalizeVersionText(raw: unknown, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/^v/i, '').slice(0, 32);
  return /^[0-9A-Za-z._+-]+$/.test(cleaned) ? cleaned : fallback;
}

function sanitizeReleaseNotes(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b(github|git|repo|repository|workflow|actions|commit|branch|pull request|cloudflare|worker|workers|d1|sqlite|hono)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 260);
}

async function getSessionSigningSecretForContext(
  c: Context<HonoAppEnv>,
  repo?: GatewayRepository
): Promise<string | undefined> {
  const envSecret = (
    c.env?.SETTINGS_ENCRYPTION_KEY ??
    process.env.SETTINGS_ENCRYPTION_KEY ??
    c.env?.ADMIN_PASSCODE ??
    process.env.ADMIN_PASSCODE ??
    c.env?.DEPLOYMENT_UPDATE_TOKEN ??
    process.env.DEPLOYMENT_UPDATE_TOKEN ??
    ''
  ).trim();
  if (envSecret) return envSecret;
  const activeRepo = repo ?? getRepo(c);
  return activeRepo.getOrCreateSessionSigningSecret();
}

async function requireAdminBearer(c: Context<HonoAppEnv>, repo?: GatewayRepository): Promise<boolean> {
  const auth = c.req.header('authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return false;
  const token = auth.slice(7).trim();
  const secret = await getSessionSigningSecretForContext(c, repo);
  return verifyAdminSessionToken(token, secret);
}

async function requireAdminBridgeAccess(
  c: Context<HonoAppEnv>,
  repo: GatewayRepository
): Promise<{ ok: true; userId: string } | { ok: false; response: Response }> {
  const method = c.req.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const originHeader = c.req.header('origin');
    if (originHeader) {
      const reqOrigin = new URL(c.req.url).origin;
      const settings = await repo.getGatewaySettings();
      const expectedOrigin = resolveSiteOrigin(c, settings.site_url);
      if (originHeader !== reqOrigin && originHeader !== expectedOrigin) {
        return {
          ok: false,
          response: c.json({ ok: false, error: 'Invalid request origin.' }, 403),
        };
      }
    }
  }

  const secret = await getSessionSigningSecretForContext(c, repo);
  const authHeader = c.req.header('authorization') ?? '';
  if (authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (await verifyAdminSessionToken(bearer, secret)) {
      c.set('adminAuthenticated', true);
      return { ok: true, userId: DEFAULT_MERCHANT_ID };
    }
  }

  const cookies = parseCookieHeader(c.req.header('cookie'));
  const bearerSessionToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  const session =
    (await verifySignedUserSessionToken(cookies[USER_SESSION_COOKIE_NAME], secret)) ||
    (await verifySignedUserSessionToken(bearerSessionToken, secret));

  if (!session) {
    return {
      ok: false,
      response: c.json({ ok: false, error: 'Authentication required.' }, 401),
    };
  }

  const user = await repo.getUserById(session.uid);
  if (!user) {
    return {
      ok: false,
      response: c.json({ ok: false, error: 'Session account no longer exists. Please sign in again.' }, 401),
    };
  }

  if (user.role !== 'admin') {
    return {
      ok: false,
      response: c.json(
        { ok: false, error: 'Forbidden: Administrator access is required to manage or build the Bridge App.' },
        403
      ),
    };
  }

  c.set('merchantUserId', user.id);
  c.set('adminAuthenticated', true);
  return { ok: true, userId: user.id };
}

async function requireMerchantSession(
  c: Context<HonoAppEnv>,
  repo: GatewayRepository
): Promise<{ ok: true; userId: string; role: 'merchant' | 'admin' } | { ok: false; response: Response }> {
  const method = c.req.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const originHeader = c.req.header('origin');
    if (originHeader) {
      const reqOrigin = new URL(c.req.url).origin;
      const settings = await repo.getGatewaySettings();
      const expectedOrigin = resolveSiteOrigin(c, settings.site_url);
      if (originHeader !== reqOrigin && originHeader !== expectedOrigin) {
        return {
          ok: false,
          response: c.json({ ok: false, error: 'Invalid request origin.' }, 403),
        };
      }
    }
  }

  const secret = await getSessionSigningSecretForContext(c, repo);
  const cookies = parseCookieHeader(c.req.header('cookie'));
  const authHeader = c.req.header('authorization') ?? '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  const session =
    (await verifySignedUserSessionToken(cookies[USER_SESSION_COOKIE_NAME], secret)) ||
    (await verifySignedUserSessionToken(bearerToken, secret));

  if (!session) {
    return {
      ok: false,
      response: c.json({ ok: false, error: 'Please sign in to access your merchant workspace.' }, 401),
    };
  }

  const user = await repo.getUserById(session.uid);
  if (!user) {
    return {
      ok: false,
      response: c.json({ ok: false, error: 'Session account no longer exists. Please sign in again.' }, 401),
    };
  }

  c.set('merchantUserId', user.id);
  return { ok: true, userId: user.id, role: user.role };
}

function buildPlanInactiveResponse(
  c: Context<HonoAppEnv>,
  status: string,
  expiresAt: string | null,
  contextLabel: string
): Response {
  const detail =
    status === 'pending'
      ? `Merchant 30-day subscription is pending activation. Submit or await approval of your monthly plan payment to unlock ${contextLabel}.`
      : `Merchant 30-day subscription has expired${expiresAt ? ` (${expiresAt.slice(0, 10)})` : ''}. Renew your monthly plan in Merchant Billing to resume ${contextLabel}.`;
  return c.json(
    {
      ok: false,
      code: 'PLAN_EXPIRED',
      plan_status: status,
      plan_expires_at: expiresAt,
      error: detail,
    },
    402
  );
}

function getRepo(c: Context<HonoAppEnv>): GatewayRepository {
  return new GatewayRepository(c.env?.DB);
}

function getTakaPulseEnvFallback(c: Context<HonoAppEnv>): { baseUrl: string; brandKey: string } {
  return {
    baseUrl: (c.env?.TAKAPULSE_BASE_URL ?? process.env.TAKAPULSE_BASE_URL ?? '').trim(),
    brandKey: (c.env?.TAKAPULSE_BRAND_KEY ?? process.env.TAKAPULSE_BRAND_KEY ?? '').trim(),
  };
}

function getZxStudioBridgeConfig(c: Context<HonoAppEnv>): { apiUrl: string; bridgeSecret: string } {
  return {
    apiUrl: (c.env?.ZXSTUDIO_API_URL ?? process.env.ZXSTUDIO_API_URL ?? '').trim().replace(/\/+$/, ''),
    bridgeSecret: (c.env?.ZXSTUDIO_BRIDGE_SECRET ?? process.env.ZXSTUDIO_BRIDGE_SECRET ?? '').trim(),
  };
}

function maskBrandKeyPreview(rawKey: string): string {
  const key = rawKey.trim();
  if (!key) return '';
  if (key.length <= 8) return '••••••••';
  return `${key.slice(0, 4)}••••••••${key.slice(-4)}`;
}

function normalizeApkBuildStatus(raw: unknown, fallback: ApkBuildStatus): ApkBuildStatus {
  if (typeof raw !== 'string') return fallback;
  const s = raw.trim().toLowerCase();
  if (s === 'idle') return 'idle';
  if (s === 'queued' || s === 'pending' || s === 'requested' || s === 'waiting' || s === 'dispatched') {
    return 'queued';
  }
  if (s === 'building' || s === 'in_progress' || s === 'running' || s === 'processing') {
    return 'building';
  }
  if (s === 'ready' || s === 'completed' || s === 'success' || s === 'succeeded' || s === 'done') {
    return 'ready';
  }
  if (s === 'failed' || s === 'failure' || s === 'error' || s === 'cancelled' || s === 'canceled' || s === 'timed_out') {
    return 'failed';
  }
  return fallback;
}

function extractSafeDownloadUrl(payload: Record<string, unknown>): string {
  const candidate = String(
    payload.download_url ?? payload.apk_url ?? payload.artifact_url ?? payload.url ?? ''
  ).trim();
  if (!candidate) return '';
  const check = validateSafeExternalUrl(candidate);
  return check.ok && check.url ? check.url : '';
}

function validateOptionalBdNumber(raw: string, label: string): string | null {
  const digits = normalizeBdPhone(raw);
  if (!digits) return null;
  if (digits.length < 11 || digits.length > 12 || !digits.startsWith('01')) {
    return `Enter a valid 11- or 12-digit ${label} number starting with 01.`;
  }
  return null;
}

async function initiateTakaPulseCheckoutSession(
  c: Context<HonoAppEnv>,
  repo: GatewayRepository,
  invoice: {
    id: string;
    track_id: string;
    source_site: string;
    customer_name: string;
    customer_phone: string;
    amount_bdt: number;
    redirect_url: string;
    method?: string;
  },
  origin: string
): Promise<string | null> {
  if (invoice.method === 'USDT_BEP20') return null;

  const tpConfig = await repo.getStoredTakaPulseConfig(
    getEncryptionSecretMaterial(c),
    getTakaPulseEnvFallback(c)
  );
  if (!tpConfig.enabled || !tpConfig.baseUrl || !tpConfig.brandKey) {
    return null;
  }

  const urlCheck = validateSafeExternalUrl(tpConfig.baseUrl);
  if (!urlCheck.ok || !urlCheck.url) {
    return null;
  }

  const cleanBase = urlCheck.url.replace(/\/+$/, '');
  const createUrl = `${cleanBase}/api/payment/create`;

  try {
    const response = await fetch(createUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Brand-Key': tpConfig.brandKey,
        'API-KEY': tpConfig.brandKey,
      },
      body: JSON.stringify({
        cus_name: invoice.customer_name || 'Customer',
        cus_phone: invoice.customer_phone || undefined,
        amount: invoice.amount_bdt,
        currency: 'BDT',
        success_url: invoice.redirect_url || `${origin}/pay/${invoice.id}`,
        cancel_url: `${origin}/pay/${invoice.id}`,
        webhook_url: `${origin}/api/webhooks/takapulse`,
        metadata: {
          invoice_id: invoice.id,
          track_id: invoice.track_id,
          source_site: invoice.source_site,
        },
      }),
      signal: AbortSignal.timeout(5500),
      redirect: 'error',
    });

    if (!response.ok) return null;
    const payload = (await response.json()) as Record<string, unknown>;
    const rawCheckoutUrl = String(
      payload.payment_url ?? payload.checkout_url ?? payload.url ?? ''
    ).trim();
    if (!rawCheckoutUrl) return null;

    const checkoutUrlCheck = validateSafeExternalUrl(rawCheckoutUrl);
    if (!checkoutUrlCheck.ok || !checkoutUrlCheck.url) return null;

    await repo.attachInvoiceExternalCheckoutUrl(invoice.id, checkoutUrlCheck.url);
    return checkoutUrlCheck.url;
  } catch {
    return null;
  }
}

export const apiApp = new Hono<HonoAppEnv>().basePath('/api');

// Global middleware: strict Cache-Control: no-store on ALL dynamic APIs + Request ID
apiApp.use('*', async (c: Context<HonoAppEnv>, next) => {
  const requestId = generateShortId('req');
  c.set('requestId', requestId);
  await next();
  if (c.req.path !== '/api/releases' && c.req.path !== '/api/releases/') {
    c.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    c.header('Pragma', 'no-cache');
    c.header('Expires', '0');
  }
  c.header('X-Request-Id', requestId);
});

apiApp.onError((err, c) => {
  const rawMessage = err instanceof Error ? err.message : '';
  const safeMessage =
    rawMessage && !/sql|sqlite|d1_error|stack|select\s|insert\s|update\s|delete\s/i.test(rawMessage)
      ? rawMessage
      : 'Temporary server error while processing your request.';
  return c.json({ ok: false, error: safeMessage }, 500);
});

apiApp.notFound((c) => {
  return c.json({ ok: false, error: 'API endpoint not found.' }, 404);
});

apiApp.options('/releases', (c: Context<HonoAppEnv>) => {
  c.header('Access-Control-Allow-Origin', '*');
  c.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
  c.header('Access-Control-Allow-Headers', 'Content-Type');
  c.header('Cache-Control', 'public, max-age=300');
  return c.body(null, 204);
});

apiApp.get('/releases', (c: Context<HonoAppEnv>) => {
  c.header('Access-Control-Allow-Origin', '*');
  c.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
  c.header('Access-Control-Allow-Headers', 'Content-Type');
  c.header('Cache-Control', 'public, max-age=300');
  return c.json(releasesData, 200);
});

apiApp.get('/health', async (c: Context<HonoAppEnv>) => {
  return c.json({
    ok: true,
    service: 'takapulse-gateway',
    version: '2.0',
    timestamp: new Date().toISOString(),
  });
});

// ============================================================
// PUBLIC VERIFICATION API v1
// ============================================================

apiApp.post('/v1/payment/create', async (c: Context<HonoAppEnv>) => {
  const apiKeyHeader = c.req.header('x-api-key')?.trim();
  if (!apiKeyHeader) {
    return c.json({ ok: false, error: 'Missing X-API-Key header.' }, 401);
  }

  const repo = getRepo(c);
  const auth = await repo.resolveApiKey(apiKeyHeader);
  if (!auth) {
    return c.json({ ok: false, error: 'Invalid or revoked X-API-Key.' }, 401);
  }

  const planCheck = await repo.getMerchantPlanCheck(auth.user.id);
  if (!planCheck.active) {
    return buildPlanInactiveResponse(c, planCheck.status, planCheck.plan_expires_at, 'live API checkout creation');
  }

  c.set('merchantUserId', auth.user.id);
  c.set('apiKeyId', auth.apiKey.id);

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON request body.' }, 400);
  }

  const parsed = createPaymentSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Validation failed.', details: parsed.error.issues }, 400);
  }

  const redirectCheck = validateSafeExternalUrl(parsed.data.redirect_url);
  if (!redirectCheck.ok) {
    return c.json({ ok: false, error: `Invalid redirect_url: ${redirectCheck.error}` }, 400);
  }

  const invoice = await repo.createInvoice({
    userId: auth.user.id,
    sourceSite: parsed.data.source_site || auth.apiKey.label,
    method: parsed.data.method,
    provider: parsed.data.provider,
    amountBdt: parsed.data.amount_bdt,
    amountUsdt: parsed.data.amount_usdt,
    customerName: parsed.data.customer_name,
    customerPhone: normalizeBdPhone(parsed.data.customer_phone),
    redirectUrl: redirectCheck.url,
    expiresInMinutes: parsed.data.expires_in_minutes,
    metadata: parsed.data.metadata,
  });

  const gatewaySettings = await repo.getGatewaySettings();
  const baseUrl = resolveSiteOrigin(c, gatewaySettings.site_url);
  const externalCheckoutUrl = await initiateTakaPulseCheckoutSession(c, repo, invoice, baseUrl);

  return c.json(
    {
      ok: true,
      invoice_id: invoice.id,
      track_id: invoice.track_id,
      source_site: invoice.source_site,
      method: invoice.method ?? 'MFS',
      provider: invoice.provider,
      amount_bdt: invoice.amount_bdt,
      amount_usdt: invoice.amount_usdt ?? null,
      status: invoice.status,
      expires_at: invoice.expires_at,
      checkout_url: `${baseUrl}/pay/${invoice.id}`,
      external_checkout_url: externalCheckoutUrl,
    },
    201
  );
});

apiApp.post('/v1/payment/verify', async (c: Context<HonoAppEnv>) => {
  const repo = getRepo(c);
  const apiKeyHeader = c.req.header('x-api-key')?.trim();

  let merchantUserId: string | undefined;
  if (apiKeyHeader) {
    const auth = await repo.resolveApiKey(apiKeyHeader);
    if (!auth) {
      return c.json({ ok: false, error: 'Invalid or revoked X-API-Key.' }, 401);
    }
    const planCheck = await repo.getMerchantPlanCheck(auth.user.id);
    if (!planCheck.active) {
      return buildPlanInactiveResponse(c, planCheck.status, planCheck.plan_expires_at, 'payment verification API');
    }
    merchantUserId = auth.user.id;
    c.set('merchantUserId', auth.user.id);
    c.set('apiKeyId', auth.apiKey.id);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON request body.' }, 400);
  }

  const parsed = verifyPaymentSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Invalid verification payload.', details: parsed.error.issues }, 400);
  }

  const invoiceRef = parsed.data.invoice_id || parsed.data.track_id;
  if (!merchantUserId && !invoiceRef) {
    return c.json(
      { ok: false, error: 'Provide X-API-Key or a valid invoice_id / track_id to verify.' },
      401
    );
  }

  if (!merchantUserId && invoiceRef) {
    const ownerPlan = await repo.getInvoiceOwnerPlanCheck(invoiceRef);
    if (ownerPlan.invoiceFound && !ownerPlan.active) {
      return buildPlanInactiveResponse(c, ownerPlan.status, ownerPlan.plan_expires_at, 'hosted checkout verification');
    }
  }

  const result = await repo.verifyPaymentAtomic({
    invoiceIdOrTrackId: invoiceRef,
    trxId: parsed.data.trx_id,
    amountBdt: parsed.data.amount_bdt,
    provider: parsed.data.provider,
    userId: merchantUserId,
    clientIp: getClientIp(c),
  });

  if (!result.ok) {
    return c.json(
      {
        ok: false,
        error: result.error,
        cooldown_seconds: result.cooldown_seconds,
      },
      result.code as 400 | 403 | 404 | 409 | 410 | 422 | 429
    );
  }

  return c.json({
    ok: true,
    verified: true,
    trx_id: result.sms?.trx_id,
    provider: result.sms?.provider,
    amount_bdt: result.sms?.amount_bdt,
    verified_at: result.invoice?.verified_at ?? result.sms?.matched_at,
    invoice: result.invoice ?? null,
  });
});

// ============================================================
// PUBLIC API v2 — USDT BEP20 VERIFICATION (ZERO API KEY REQUIRED)
// ============================================================

apiApp.post('/v2/payment/verify/bep20', async (c: Context<HonoAppEnv>) => {
  const repo = getRepo(c);
  const apiKeyHeader = c.req.header('x-api-key')?.trim();

  let merchantUserId: string | undefined;
  if (apiKeyHeader) {
    const auth = await repo.resolveApiKey(apiKeyHeader);
    if (!auth) {
      return c.json({ ok: false, error: 'Invalid or revoked X-API-Key.' }, 401);
    }
    const planCheck = await repo.getMerchantPlanCheck(auth.user.id);
    if (!planCheck.active) {
      return buildPlanInactiveResponse(c, planCheck.status, planCheck.plan_expires_at, 'BEP20 verification API');
    }
    merchantUserId = auth.user.id;
    c.set('merchantUserId', auth.user.id);
    c.set('apiKeyId', auth.apiKey.id);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON request body.' }, 400);
  }

  const parsed = verifyBep20Schema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Provide invoice_id and a valid BEP20 tx_hash.' }, 400);
  }

  const invoiceRef = parsed.data.invoice_id || parsed.data.track_id;
  if (!invoiceRef) {
    return c.json({ ok: false, error: 'Missing invoice_id or track_id.' }, 400);
  }

  if (!merchantUserId) {
    const ownerPlan = await repo.getInvoiceOwnerPlanCheck(invoiceRef);
    if (ownerPlan.invoiceFound && !ownerPlan.active) {
      return buildPlanInactiveResponse(c, ownerPlan.status, ownerPlan.plan_expires_at, 'hosted checkout verification');
    }
  }

  const result = await repo.verifyBep20PaymentAtomic({
    invoiceIdOrTrackId: invoiceRef,
    txHash: normalizeTxHash(parsed.data.tx_hash),
    userId: merchantUserId,
    clientIp: getClientIp(c),
  });

  if (!result.ok) {
    return c.json(
      {
        ok: false,
        error: result.error,
        cooldown_seconds: result.cooldown_seconds,
      },
      result.code as 400 | 403 | 404 | 409 | 410 | 422 | 429 | 502
    );
  }

  return c.json({
    ok: true,
    verified: true,
    method: 'USDT_BEP20',
    tx_hash: result.bep20_tx?.tx_hash,
    sender: result.bep20_tx?.sender,
    amount_usdt: result.bep20_tx?.amount_usdt,
    verified_at: result.bep20_tx?.verified_at,
    invoice: result.invoice ?? null,
  });
});

// ============================================================
// ANDROID SMS FORWARDER WEBHOOKS
// ============================================================

apiApp.post('/webhook/sms', async (c: Context<HonoAppEnv>) => {
  const deviceToken =
    c.req.header('x-device-token')?.trim() ||
    c.req.header('authorization')?.replace(/^Bearer\s+/i, '').trim();

  if (!deviceToken) {
    return c.json({ ok: false, error: 'Missing X-Device-Token header.' }, 401);
  }

  const repo = getRepo(c);
  const device = await repo.resolveDeviceToken(deviceToken);
  if (!device) {
    return c.json({ ok: false, error: 'Invalid or revoked Android device token.' }, 401);
  }

  const smsPlanCheck = await repo.getMerchantPlanCheck(device.user_id);
  if (!smsPlanCheck.active) {
    return buildPlanInactiveResponse(c, smsPlanCheck.status, smsPlanCheck.plan_expires_at, 'SMS forwarder syncing');
  }

  c.set('deviceId', device.id);
  c.set('merchantUserId', device.user_id);

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON webhook body.' }, 400);
  }

  const parsed = smsWebhookSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Invalid SMS webhook payload.', details: parsed.error.issues }, 400);
  }

  const autoParsed = parseBangladeshMfsSms(
    parsed.data.body,
    parsed.data.sender_address,
    parsed.data.provider
  );

  const provider: PaymentProvider | undefined = parsed.data.provider ?? autoParsed?.provider;
  const trxId = parsed.data.trx_id ? normalizeTrxId(parsed.data.trx_id) : autoParsed?.trx_id;
  const amountBdt = parsed.data.amount_bdt ?? autoParsed?.amount_bdt;
  const senderNumber = parsed.data.sender_number || autoParsed?.sender_number || 'Unknown';

  if (!provider || !trxId || !amountBdt || amountBdt <= 0) {
    return c.json(
      {
        ok: false,
        error: 'Could not extract provider, TrxID, and BDT amount from SMS body.',
      },
      422
    );
  }

  const saved = await repo.ingestSms({
    deviceId: device.id,
    userId: device.user_id,
    provider,
    senderAddress: parsed.data.sender_address || provider.toUpperCase(),
    senderNumber,
    trxId,
    amountBdt,
    rawBody: parsed.data.body,
  });

  if (!saved.ok) {
    return c.json({ ok: false, error: saved.error }, saved.code as 403 | 409);
  }

  return c.json({ ok: true, sms: saved.sms }, 201);
});

apiApp.post('/webhook/heartbeat', async (c: Context<HonoAppEnv>) => {
  const deviceToken =
    c.req.header('x-device-token')?.trim() ||
    c.req.header('authorization')?.replace(/^Bearer\s+/i, '').trim();

  if (!deviceToken) {
    return c.json({ ok: false, error: 'Missing X-Device-Token header.' }, 401);
  }

  const repo = getRepo(c);
  const device = await repo.resolveDeviceToken(deviceToken);
  if (!device) {
    return c.json({ ok: false, error: 'Invalid or revoked Android device token.' }, 401);
  }

  const hbPlanCheck = await repo.getMerchantPlanCheck(device.user_id);
  if (!hbPlanCheck.active) {
    return buildPlanInactiveResponse(c, hbPlanCheck.status, hbPlanCheck.plan_expires_at, 'Android bridge heartbeat syncing');
  }

  let body: unknown = {};
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }

  const parsed = heartbeatSchema.safeParse(body);
  const updated = await repo.recordDeviceHeartbeat(
    device.id,
    parsed.success ? parsed.data.battery_level : undefined,
    parsed.success ? parsed.data.app_version : undefined
  );

  return c.json({
    ok: true,
    device_id: updated?.id ?? device.id,
    status: updated?.status ?? 'online',
    last_heartbeat_at: updated?.last_heartbeat_at ?? new Date().toISOString(),
  });
});

// ============================================================
// PUBLIC HOSTED CHECKOUT LOOKUP & INSTANT DEMO INVOICE
// ============================================================

apiApp.get('/public/payment-methods', async (c: Context<HonoAppEnv>) => {
  const repo = getRepo(c);
  const methods = await repo.getPublicPaymentMethods(getTakaPulseEnvFallback(c));
  return c.json({ ok: true, ...methods });
});

apiApp.get('/public/invoices/:invoiceId', async (c: Context<HonoAppEnv>) => {
  const invoiceId = c.req.param('invoiceId')?.trim();
  if (!invoiceId) {
    return c.json({ ok: false, error: 'Missing invoiceId.' }, 400);
  }
  const repo = getRepo(c);
  const ownerPlan = await repo.getInvoiceOwnerPlanCheck(invoiceId);
  if (ownerPlan.invoiceFound && !ownerPlan.active) {
    return buildPlanInactiveResponse(c, ownerPlan.status, ownerPlan.plan_expires_at, 'hosted checkout');
  }
  const invoice = await repo.getPublicInvoice(invoiceId, getTakaPulseEnvFallback(c));
  if (!invoice) {
    return c.json({ ok: false, error: 'Invoice not found.' }, 404);
  }
  return c.json({ ok: true, invoice });
});

apiApp.post('/public/invoices/:invoiceId/takapulse', async (c: Context<HonoAppEnv>) => {
  const invoiceId = c.req.param('invoiceId')?.trim();
  if (!invoiceId) {
    return c.json({ ok: false, error: 'Missing invoiceId.' }, 400);
  }
  const repo = getRepo(c);
  const ownerPlan = await repo.getInvoiceOwnerPlanCheck(invoiceId);
  if (ownerPlan.invoiceFound && !ownerPlan.active) {
    return buildPlanInactiveResponse(c, ownerPlan.status, ownerPlan.plan_expires_at, 'hosted checkout');
  }
  const invoice = await repo.getPublicInvoice(invoiceId, getTakaPulseEnvFallback(c));
  if (!invoice) {
    return c.json({ ok: false, error: 'Invoice not found.' }, 404);
  }
  if (invoice.status === 'verified') {
    return c.json({ ok: false, error: 'This invoice has already been paid.' }, 409);
  }
  if (invoice.status === 'expired' || new Date(invoice.expires_at).getTime() <= Date.now()) {
    return c.json({ ok: false, error: 'Invoice payment window has expired.' }, 410);
  }

  if (invoice.takapulse_checkout_url) {
    return c.json({ ok: true, checkout_url: invoice.takapulse_checkout_url });
  }

  const gatewaySettings = await repo.getGatewaySettings();
  const origin = resolveSiteOrigin(c, gatewaySettings.site_url);
  const checkoutUrl = await initiateTakaPulseCheckoutSession(
    c,
    repo,
    {
      id: invoice.id,
      track_id: invoice.track_id,
      source_site: invoice.source_site,
      customer_name: invoice.customer_name,
      customer_phone: '',
      amount_bdt: invoice.amount_bdt,
      redirect_url: invoice.redirect_url,
      method: invoice.method,
    },
    origin
  );

  if (!checkoutUrl) {
    return c.json(
      { ok: false, error: 'TakaPulse auto gateway is unavailable right now. Use manual transfer below.' },
      502
    );
  }

  return c.json({ ok: true, checkout_url: checkoutUrl });
});

apiApp.post('/webhooks/takapulse', async (c: Context<HonoAppEnv>) => {
  let body: Record<string, unknown>;
  try {
    const raw = await c.req.json();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return c.json({ ok: false, error: 'Invalid JSON webhook payload.' }, 400);
    }
    body = raw as Record<string, unknown>;
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON webhook payload.' }, 400);
  }

  const metadata =
    body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)
      ? (body.metadata as Record<string, unknown>)
      : {};

  const transactionId = String(
    body.transaction_id ?? body.trx_id ?? body.trxId ?? body.payment_id ?? ''
  ).trim();
  const invoiceRef = String(
    body.invoice_id ?? metadata.invoice_id ?? body.track_id ?? metadata.track_id ?? body.order_id ?? ''
  ).trim();

  if (!transactionId || !invoiceRef) {
    return c.json(
      { ok: false, error: 'Missing required transaction_id or invoice_id in webhook payload.' },
      400
    );
  }

  const rawProvider = String(body.payment_method ?? body.provider ?? '').trim().toLowerCase();
  const provider: PaymentProvider | undefined =
    rawProvider === 'bkash' || rawProvider === 'nagad' || rawProvider === 'rocket'
      ? rawProvider
      : undefined;
  const reportedAmountRaw = Number(body.amount ?? body.amount_bdt);
  const reportedAmount =
    Number.isFinite(reportedAmountRaw) && reportedAmountRaw > 0 ? reportedAmountRaw : undefined;

  const repo = getRepo(c);
  const gatewaySettings = await repo.getGatewaySettings();
  const origin = resolveSiteOrigin(c, gatewaySettings.site_url);
  const takaPulseConfig = await repo.getStoredTakaPulseConfig(
    getEncryptionSecretMaterial(c),
    getTakaPulseEnvFallback(c)
  );

  const result = await repo.processTakaPulseWebhook({
    invoiceRef,
    transactionId,
    provider,
    reportedAmount,
    takaPulseConfig,
    webhookEndpointUrl: `${origin}/api/webhooks/takapulse`,
  });

  if (!result.ok) {
    return c.json({ ok: false, error: result.error }, result.code as 400 | 404 | 409 | 422 | 502);
  }

  return c.json({
    ok: true,
    verified: true,
    idempotent: Boolean(result.idempotent),
    invoice_id: result.invoice?.id,
    track_id: result.invoice?.track_id,
    status: result.invoice?.status,
    trx_id: result.invoice?.matched_trx_id,
  });
});

apiApp.post('/public/demo-invoice', async (c: Context<HonoAppEnv>) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }

  const parsed = createPaymentSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Invalid invoice parameters.', details: parsed.error.issues }, 400);
  }

  const redirectCheck = validateSafeExternalUrl(parsed.data.redirect_url);
  if (!redirectCheck.ok) {
    return c.json({ ok: false, error: redirectCheck.error }, 400);
  }

  const repo = getRepo(c);
  const invoice = await repo.createInvoice({
    userId: DEFAULT_MERCHANT_ID,
    sourceSite: parsed.data.source_site || 'BoostGrid',
    method: parsed.data.method,
    provider: parsed.data.provider,
    amountBdt: parsed.data.amount_bdt,
    amountUsdt: parsed.data.amount_usdt,
    customerName: parsed.data.customer_name || 'Walk-in Customer',
    customerPhone: normalizeBdPhone(parsed.data.customer_phone),
    redirectUrl: redirectCheck.url,
    expiresInMinutes: parsed.data.expires_in_minutes,
  });

  const gatewaySettings = await repo.getGatewaySettings();
  const baseUrl = resolveSiteOrigin(c, gatewaySettings.site_url);
  const externalCheckoutUrl = await initiateTakaPulseCheckoutSession(c, repo, invoice, baseUrl);

  return c.json(
    {
      ok: true,
      invoice,
      checkout_path: `/pay/${invoice.id}`,
      external_checkout_url: externalCheckoutUrl,
    },
    201
  );
});

// ============================================================
// MERCHANT DASHBOARD ROUTES
// ============================================================

async function handleMerchantOverview(c: Context<HonoAppEnv>) {
  const repo = getRepo(c);
  const session = await requireMerchantSession(c, repo);
  if (!session.ok) return session.response;

  const gatewaySettings = await repo.getGatewaySettings();
  const overview = await repo.getMerchantOverview(
    session.userId,
    resolveSiteOrigin(c, gatewaySettings.site_url)
  );
  return c.json({ ok: true, data: overview });
}

apiApp.get('/merchant/overview', handleMerchantOverview);
apiApp.get('/dashboard', handleMerchantOverview);

apiApp.get('/sms', async (c: Context<HonoAppEnv>) => {
  const repo = getRepo(c);
  const session = await requireMerchantSession(c, repo);
  if (!session.ok) return session.response;

  const smsLogs = await repo.getMerchantSmsLogs(session.userId);
  return c.json({
    ok: true,
    sms_logs: smsLogs,
    total: smsLogs.length,
  });
});

apiApp.post('/merchant/invoices', async (c: Context<HonoAppEnv>) => {
  const repo = getRepo(c);
  const session = await requireMerchantSession(c, repo);
  if (!session.ok) return session.response;

  const planCheck = await repo.getMerchantPlanCheck(session.userId);
  if (!planCheck.active) {
    return buildPlanInactiveResponse(c, planCheck.status, planCheck.plan_expires_at, 'hosted checkout invoice creation');
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON body.' }, 400);
  }

  const parsed = createPaymentSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Invalid invoice parameters.', details: parsed.error.issues }, 400);
  }

  const redirectCheck = validateSafeExternalUrl(parsed.data.redirect_url);
  if (!redirectCheck.ok) {
    return c.json({ ok: false, error: redirectCheck.error }, 400);
  }

  const invoice = await repo.createInvoice({
    userId: session.userId,
    sourceSite: parsed.data.source_site || 'Direct Checkout',
    method: parsed.data.method,
    provider: parsed.data.provider,
    amountBdt: parsed.data.amount_bdt,
    amountUsdt: parsed.data.amount_usdt,
    customerName: parsed.data.customer_name || 'Customer',
    customerPhone: normalizeBdPhone(parsed.data.customer_phone),
    redirectUrl: redirectCheck.url,
    expiresInMinutes: parsed.data.expires_in_minutes,
  });

  const gatewaySettings = await repo.getGatewaySettings();
  const baseUrl = resolveSiteOrigin(c, gatewaySettings.site_url);
  const externalCheckoutUrl = await initiateTakaPulseCheckoutSession(c, repo, invoice, baseUrl);

  return c.json(
    {
      ok: true,
      invoice,
      checkout_path: `/pay/${invoice.id}`,
      external_checkout_url: externalCheckoutUrl,
    },
    201
  );
});

apiApp.post('/merchant/billing/renew', async (c: Context<HonoAppEnv>) => {
  const repo = getRepo(c);
  const session = await requireMerchantSession(c, repo);
  if (!session.ok) return session.response;

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON body.' }, 400);
  }

  const parsed = merchantRenewPlanSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: 'Provide payment provider, positive BDT amount, and valid TrxID (min 6 chars).' },
      400
    );
  }

  const result = await repo.submitMerchantPlanRenewal({
    userId: session.userId,
    provider: parsed.data.provider,
    amountBdt: parsed.data.amount_bdt,
    trxId: parsed.data.trx_id,
    senderNumber: parsed.data.sender_number,
    planName: parsed.data.plan_name,
  });

  if (!result.ok) {
    return c.json({ ok: false, error: result.error }, result.code as 400 | 404 | 409);
  }

  return c.json({ ok: true, payment: result.payment }, 201);
});

apiApp.patch('/merchant/settings', async (c: Context<HonoAppEnv>) => {
  const repo = getRepo(c);
  const session = await requireMerchantSession(c, repo);
  if (!session.ok) return session.response;

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON body.' }, 400);
  }

  const parsed = merchantSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Invalid settings input.', details: parsed.error.issues }, 400);
  }

  if (parsed.data.webhook_url !== undefined) {
    const check = validateSafeExternalUrl(parsed.data.webhook_url);
    if (!check.ok) {
      return c.json({ ok: false, error: check.error }, 400);
    }
    parsed.data.webhook_url = check.url;
  }

  const updated = await repo.updateMerchantSettings(session.userId, {
    business_name: parsed.data.business_name,
    bkash_number: parsed.data.bkash_number !== undefined ? normalizeBdPhone(parsed.data.bkash_number) : undefined,
    nagad_number: parsed.data.nagad_number !== undefined ? normalizeBdPhone(parsed.data.nagad_number) : undefined,
    rocket_number: parsed.data.rocket_number !== undefined ? normalizeBdPhone(parsed.data.rocket_number) : undefined,
    webhook_url: parsed.data.webhook_url,
  });

  const { webhook_secret: _ignored, ...safeUser } = updated;
  return c.json({ ok: true, merchant: safeUser });
});

apiApp.post('/merchant/api-keys', async (c: Context<HonoAppEnv>) => {
  const repo = getRepo(c);
  const session = await requireMerchantSession(c, repo);
  if (!session.ok) return session.response;

  const planCheck = await repo.getMerchantPlanCheck(session.userId);
  if (!planCheck.active) {
    return buildPlanInactiveResponse(c, planCheck.status, planCheck.plan_expires_at, 'live API keys');
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON body.' }, 400);
  }

  const parsed = createApiKeySchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Provide a valid API key label.' }, 400);
  }

  const created = await repo.createOrRotateApiKey(
    session.userId,
    parsed.data.label,
    parsed.data.rotate_key_id
  );

  return c.json({ ok: true, api_key: created.apiKey, raw_key: created.rawKey }, 201);
});

apiApp.delete('/merchant/api-keys/:id', async (c: Context<HonoAppEnv>) => {
  const repo = getRepo(c);
  const session = await requireMerchantSession(c, repo);
  if (!session.ok) return session.response;

  const keyId = c.req.param('id')?.trim();
  if (!keyId) {
    return c.json({ ok: false, error: 'Missing API key id.' }, 400);
  }
  const revoked = await repo.revokeApiKey(session.userId, keyId);
  if (!revoked) {
    return c.json({ ok: false, error: 'Active API key not found.' }, 404);
  }
  return c.json({ ok: true, revoked_id: keyId });
});

apiApp.post('/merchant/webhooks/:id/resend', async (c: Context<HonoAppEnv>) => {
  const repo = getRepo(c);
  const session = await requireMerchantSession(c, repo);
  if (!session.ok) return session.response;

  const webhookId = c.req.param('id')?.trim();
  if (!webhookId) {
    return c.json({ ok: false, error: 'Missing webhook id.' }, 400);
  }
  const result = await repo.resendWebhook(session.userId, webhookId);
  if (!result.ok) {
    return c.json({ ok: false, error: result.error }, result.code as 404);
  }
  return c.json({ ok: true, webhook: result.webhook });
});

apiApp.post('/merchant/devices', async (c: Context<HonoAppEnv>) => {
  const repo = getRepo(c);
  const access = await requireAdminBridgeAccess(c, repo);
  if (!access.ok) return access.response;

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON body.' }, 400);
  }

  const parsed = registerDeviceSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Provide a device name and SIM slot.' }, 400);
  }

  const created = await repo.registerDevice(
    access.userId,
    parsed.data.device_name,
    parsed.data.sim_slot
  );

  return c.json({ ok: true, device: created.device, raw_token: created.rawToken }, 201);
});

apiApp.post('/merchant/devices/:id/rotate', async (c: Context<HonoAppEnv>) => {
  const repo = getRepo(c);
  const access = await requireAdminBridgeAccess(c, repo);
  if (!access.ok) return access.response;

  const deviceId = c.req.param('id')?.trim();
  if (!deviceId) {
    return c.json({ ok: false, error: 'Missing device id.' }, 400);
  }
  const rotated = await repo.rotateDeviceToken(access.userId, deviceId);
  if (!rotated) {
    return c.json({ ok: false, error: 'Device not found.' }, 404);
  }
  return c.json({ ok: true, device: rotated.device, raw_token: rotated.rawToken });
});

apiApp.post('/merchant/devices/:id/simulate-sms', async (c: Context<HonoAppEnv>) => {
  const repo = getRepo(c);
  const access = await requireAdminBridgeAccess(c, repo);
  if (!access.ok) return access.response;

  const deviceId = c.req.param('id')?.trim();
  if (!deviceId) {
    return c.json({ ok: false, error: 'Missing device id.' }, 400);
  }
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON body.' }, 400);
  }

  const parsed = simulateSmsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Provide provider and positive BDT amount.' }, 400);
  }

  const trxId = parsed.data.trx_id
    ? normalizeTrxId(parsed.data.trx_id)
    : `${parsed.data.provider === 'bkash' ? 'BKA' : parsed.data.provider === 'nagad' ? 'NGD' : 'RKT'}${Math.random().toString(36).slice(2, 9).toUpperCase()}`;

  const senderNumber = normalizeBdPhone(parsed.data.sender_number || '01715884422');
  const built = buildSampleSmsBody(parsed.data.provider, parsed.data.amount_bdt, trxId, senderNumber);
  const autoParsed = parseBangladeshMfsSms(built.raw_body, built.sender_address, parsed.data.provider);

  const saved = await repo.ingestSms({
    deviceId,
    userId: access.userId,
    provider: parsed.data.provider,
    senderAddress: built.sender_address,
    senderNumber: autoParsed?.sender_number ?? senderNumber,
    trxId: autoParsed?.trx_id ?? trxId,
    amountBdt: autoParsed?.amount_bdt ?? parsed.data.amount_bdt,
    rawBody: built.raw_body,
  });

  if (!saved.ok) {
    return c.json({ ok: false, error: saved.error }, saved.code as 403 | 409);
  }

  return c.json({ ok: true, sms: saved.sms }, 201);
});

// ============================================================
// ADMIN AUTH & CONTROL WORKSPACE ROUTES
// ============================================================

apiApp.get('/admin/auth/status', async (c: Context<HonoAppEnv>) => {
  const envConfigured = Boolean(getEnvAdminPasscode(c));
  const claimed = Boolean(getClaimedAdminPasscodeHash());
  const authenticated = await requireAdminBearer(c);
  return c.json({
    ok: true,
    env_configured: envConfigured,
    needs_setup: !envConfigured && !claimed,
    authenticated,
  });
});

apiApp.post('/admin/auth/setup', async (c: Context<HonoAppEnv>) => {
  if (getEnvAdminPasscode(c)) {
    return c.json({ ok: false, error: 'Admin passcode is managed by server environment configuration.' }, 409);
  }
  if (getClaimedAdminPasscodeHash()) {
    return c.json({ ok: false, error: 'Admin passcode has already been claimed. Sign in instead.' }, 409);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON body.' }, 400);
  }

  const parsed = adminPasscodeSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Passcode must be at least 6 characters.' }, 400);
  }

  const hash = await hashPasscode(parsed.data.passcode);
  setClaimedAdminPasscodeHash(hash);
  const secret = await getSessionSigningSecretForContext(c);
  const token = await createAdminSessionToken(60 * 60 * 6, secret);
  return c.json({ ok: true, token }, 201);
});

apiApp.post('/admin/auth/login', async (c: Context<HonoAppEnv>) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON body.' }, 400);
  }

  const parsed = adminPasscodeSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Enter a valid admin passcode.' }, 400);
  }

  const envPasscode = getEnvAdminPasscode(c);
  let valid = false;
  if (envPasscode) {
    valid = timingSafeEqualString(parsed.data.passcode, envPasscode);
  } else {
    const claimedHash = getClaimedAdminPasscodeHash();
    if (!claimedHash) {
      return c.json({ ok: false, error: 'Complete first-run admin setup first.' }, 400);
    }
    valid = await verifyPasscode(parsed.data.passcode, claimedHash);
  }

  if (!valid) {
    return c.json({ ok: false, error: 'Incorrect admin passcode.' }, 401);
  }

  const secret = await getSessionSigningSecretForContext(c);
  const token = await createAdminSessionToken(60 * 60 * 6, secret);
  return c.json({ ok: true, token });
});

apiApp.get('/admin/overview', async (c: Context<HonoAppEnv>) => {
  if (!(await requireAdminBearer(c))) {
    return c.json({ ok: false, error: 'Admin authentication required.' }, 401);
  }
  c.set('adminAuthenticated', true);
  const repo = getRepo(c);
  const data = await repo.getAdminOverview();
  return c.json({ ok: true, data });
});

apiApp.post('/admin/sms/:id/match', async (c: Context<HonoAppEnv>) => {
  if (!(await requireAdminBearer(c))) {
    return c.json({ ok: false, error: 'Admin authentication required.' }, 401);
  }
  c.set('adminAuthenticated', true);

  let body: unknown = {};
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }

  const parsed = adminManualMatchSchema.safeParse(body);
  const smsId = c.req.param('id')?.trim();
  if (!smsId) {
    return c.json({ ok: false, error: 'Missing SMS id.' }, 400);
  }
  const repo = getRepo(c);
  const result = await repo.manualApproveSmsAdmin(
    smsId,
    parsed.success && parsed.data.invoice_id ? parsed.data.invoice_id : undefined
  );

  if (!result.ok) {
    return c.json({ ok: false, error: result.error }, result.code as 404 | 409);
  }
  return c.json({ ok: true, sms: result.sms, invoice: result.invoice ?? null });
});

apiApp.patch('/admin/devices/:id/status', async (c: Context<HonoAppEnv>) => {
  if (!(await requireAdminBearer(c))) {
    return c.json({ ok: false, error: 'Admin authentication required.' }, 401);
  }
  c.set('adminAuthenticated', true);

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON body.' }, 400);
  }

  const parsed = adminDeviceStatusSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Invalid status value.' }, 400);
  }

  const deviceId = c.req.param('id')?.trim();
  if (!deviceId) {
    return c.json({ ok: false, error: 'Missing device id.' }, 400);
  }
  const repo = getRepo(c);
  const updated = await repo.setDeviceStatusAdmin(deviceId, parsed.data.status);
  if (!updated) {
    return c.json({ ok: false, error: 'Device not found.' }, 404);
  }
  const { device_token_hash: _ignored, ...safeDevice } = updated;
  return c.json({ ok: true, device: safeDevice });
});

apiApp.post('/admin/blacklist', async (c: Context<HonoAppEnv>) => {
  if (!(await requireAdminBearer(c))) {
    return c.json({ ok: false, error: 'Admin authentication required.' }, 401);
  }
  c.set('adminAuthenticated', true);

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON body.' }, 400);
  }

  const parsed = adminBlacklistSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Enter a valid sender number or TrxID.' }, 400);
  }

  const repo = getRepo(c);
  const result = await repo.addBlacklistEntry(
    parsed.data.entry_type,
    parsed.data.value,
    parsed.data.reason
  );
  if (!result.ok) {
    return c.json({ ok: false, error: result.error }, result.code as 400 | 409);
  }
  return c.json({ ok: true, entry: result.entry }, 201);
});

apiApp.delete('/admin/blacklist/:id', async (c: Context<HonoAppEnv>) => {
  if (!(await requireAdminBearer(c))) {
    return c.json({ ok: false, error: 'Admin authentication required.' }, 401);
  }
  c.set('adminAuthenticated', true);

  const id = c.req.param('id')?.trim();
  if (!id) {
    return c.json({ ok: false, error: 'Missing blacklist entry id.' }, 400);
  }
  const repo = getRepo(c);
  const removed = await repo.removeBlacklistEntry(id);
  if (!removed) {
    return c.json({ ok: false, error: 'Blacklist entry not found.' }, 404);
  }
  return c.json({ ok: true, removed_id: id });
});

apiApp.post('/admin/subscriptions/:id/approve', async (c: Context<HonoAppEnv>) => {
  if (!(await requireAdminBearer(c))) {
    return c.json({ ok: false, error: 'Admin authentication required.' }, 401);
  }
  c.set('adminAuthenticated', true);

  const paymentId = c.req.param('id')?.trim();
  if (!paymentId) {
    return c.json({ ok: false, error: 'Missing subscription payment id.' }, 400);
  }

  let body: unknown = {};
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }
  const parsed = adminReviewSubSchema.safeParse(body);
  const days = parsed.success ? parsed.data.days : 30;
  const note = parsed.success ? parsed.data.admin_note : '';

  const repo = getRepo(c);
  const result = await repo.reviewSubscriptionPayment(paymentId, 'approve', note, days);
  if (!result.ok) {
    return c.json({ ok: false, error: result.error }, result.code as 404 | 409);
  }
  return c.json({ ok: true, payment: result.payment, plan_expires_at: result.plan_expires_at });
});

apiApp.post('/admin/subscriptions/:id/reject', async (c: Context<HonoAppEnv>) => {
  if (!(await requireAdminBearer(c))) {
    return c.json({ ok: false, error: 'Admin authentication required.' }, 401);
  }
  c.set('adminAuthenticated', true);

  const paymentId = c.req.param('id')?.trim();
  if (!paymentId) {
    return c.json({ ok: false, error: 'Missing subscription payment id.' }, 400);
  }

  let body: unknown = {};
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }
  const parsed = adminReviewSubSchema.safeParse(body);
  const note = parsed.success ? parsed.data.admin_note : '';

  const repo = getRepo(c);
  const result = await repo.reviewSubscriptionPayment(paymentId, 'reject', note);
  if (!result.ok) {
    return c.json({ ok: false, error: result.error }, result.code as 404 | 409);
  }
  return c.json({ ok: true, payment: result.payment, plan_expires_at: result.plan_expires_at });
});

apiApp.post('/admin/merchants/:id/extend-plan', async (c: Context<HonoAppEnv>) => {
  if (!(await requireAdminBearer(c))) {
    return c.json({ ok: false, error: 'Admin authentication required.' }, 401);
  }
  c.set('adminAuthenticated', true);

  const userId = c.req.param('id')?.trim();
  if (!userId) {
    return c.json({ ok: false, error: 'Missing merchant user id.' }, 400);
  }

  let body: unknown = {};
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }
  const parsed = adminExtendPlanSchema.safeParse(body);
  const days = parsed.success ? parsed.data.days : 30;
  const planName = parsed.success ? parsed.data.plan_name : undefined;

  const repo = getRepo(c);
  const result = await repo.extendMerchantPlan(userId, days, planName);
  if (!result.ok) {
    return c.json({ ok: false, error: result.error }, result.code as 404);
  }
  return c.json({
    ok: true,
    plan_name: result.plan_name,
    plan_status: result.plan_status,
    plan_expires_at: result.plan_expires_at,
  });
});

apiApp.post('/admin/merchants/:id/expire-plan', async (c: Context<HonoAppEnv>) => {
  if (!(await requireAdminBearer(c))) {
    return c.json({ ok: false, error: 'Admin authentication required.' }, 401);
  }
  c.set('adminAuthenticated', true);

  const userId = c.req.param('id')?.trim();
  if (!userId) {
    return c.json({ ok: false, error: 'Missing merchant user id.' }, 400);
  }

  const repo = getRepo(c);
  const result = await repo.expireMerchantPlan(userId);
  if (!result.ok) {
    return c.json({ ok: false, error: result.error }, result.code as 404);
  }
  return c.json({ ok: true });
});

apiApp.get('/admin/settings', async (c: Context<HonoAppEnv>) => {
  if (!(await requireAdminBearer(c))) {
    return c.json({ ok: false, error: 'Admin authentication required.' }, 401);
  }
  c.set('adminAuthenticated', true);
  const repo = getRepo(c);
  const settings = await repo.getGatewaySettings();
  return c.json({ ok: true, settings });
});

apiApp.patch('/admin/settings', async (c: Context<HonoAppEnv>) => {
  if (!(await requireAdminBearer(c))) {
    return c.json({ ok: false, error: 'Admin authentication required.' }, 401);
  }
  c.set('adminAuthenticated', true);

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON body.' }, 400);
  }

  const parsed = adminSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Invalid settings payload.', details: parsed.error.issues }, 400);
  }

  if (parsed.data.bep20_wallet_address !== undefined && parsed.data.bep20_wallet_address !== '') {
    if (!isValidBep20Address(parsed.data.bep20_wallet_address)) {
      return c.json(
        { ok: false, error: 'BEP20 wallet address must start with 0x followed by 40 hex characters.' },
        400
      );
    }
    parsed.data.bep20_wallet_address = normalizeWalletAddress(parsed.data.bep20_wallet_address);
  }

  if (parsed.data.bep20_api_url !== undefined && parsed.data.bep20_api_url !== '') {
    const urlCheck = validateSafeExternalUrl(parsed.data.bep20_api_url);
    if (!urlCheck.ok) {
      return c.json({ ok: false, error: `Invalid BSC URL: ${urlCheck.error}` }, 400);
    }
    parsed.data.bep20_api_url = urlCheck.url;
  }

  if (parsed.data.site_url !== undefined && parsed.data.site_url !== '') {
    const siteCheck = validateSafeExternalUrl(parsed.data.site_url);
    if (!siteCheck.ok) {
      return c.json({ ok: false, error: `Invalid Site URL: ${siteCheck.error}` }, 400);
    }
    parsed.data.site_url = new URL(siteCheck.url).origin;
  }

  if (parsed.data.logo_url !== undefined && !isAllowedBrandingAssetUrl(parsed.data.logo_url)) {
    return c.json({ ok: false, error: 'Invalid logo image URL.' }, 400);
  }

  if (parsed.data.favicon_url !== undefined && !isAllowedBrandingAssetUrl(parsed.data.favicon_url)) {
    return c.json({ ok: false, error: 'Invalid favicon image URL.' }, 400);
  }

  let encryptedGoogleSecret: string | undefined;
  if (parsed.data.google_client_secret && parsed.data.google_client_secret.trim().length > 0) {
    encryptedGoogleSecret = await encryptSettingSecret(
      parsed.data.google_client_secret.trim(),
      getEncryptionSecretMaterial(c)
    );
  }

  const repo = getRepo(c);
  const updated = await repo.updateGatewaySettings({
    bep20_wallet_address: parsed.data.bep20_wallet_address,
    bep20_api_url: parsed.data.bep20_api_url,
    usdt_bdt_rate: parsed.data.usdt_bdt_rate,
    site_name: parsed.data.site_name,
    site_tagline: parsed.data.site_tagline,
    site_url: parsed.data.site_url,
    logo_url: parsed.data.logo_url,
    favicon_url: parsed.data.favicon_url,
    google_auth_enabled: parsed.data.google_auth_enabled,
    google_client_id: parsed.data.google_client_id,
    google_client_secret_enc: encryptedGoogleSecret,
    clear_google_client_secret: parsed.data.clear_google_client_secret,
  });

  return c.json({ ok: true, settings: updated });
});

apiApp.get('/admin/payment-settings', async (c: Context<HonoAppEnv>) => {
  if (!(await requireAdminBearer(c))) {
    return c.json({ ok: false, error: 'Admin authentication required.' }, 401);
  }
  c.set('adminAuthenticated', true);
  const repo = getRepo(c);
  const settings = await repo.getPaymentGatewaySettingsAdmin(getTakaPulseEnvFallback(c));
  return c.json({ ok: true, settings });
});

apiApp.post('/admin/payment-settings', async (c: Context<HonoAppEnv>) => {
  if (!(await requireAdminBearer(c))) {
    return c.json({ ok: false, error: 'Admin authentication required.' }, 401);
  }
  c.set('adminAuthenticated', true);

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON body.' }, 400);
  }

  const parsed = adminPaymentSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Invalid payment gateway settings payload.', details: parsed.error.issues }, 400);
  }

  const rawBaseUrl = parsed.data.takapulse_base_url.trim().replace(/\/+$/, '');
  let normalizedBaseUrl = '';
  if (rawBaseUrl) {
    const urlCheck = validateSafeExternalUrl(rawBaseUrl);
    if (!urlCheck.ok) {
      return c.json({ ok: false, error: `Invalid App Base URL: ${urlCheck.error}` }, 400);
    }
    normalizedBaseUrl = urlCheck.url.replace(/\/+$/, '');
  }

  if (parsed.data.takapulse_enabled && !normalizedBaseUrl) {
    return c.json(
      { ok: false, error: 'Enter a valid App Base URL before enabling TakaPulse.' },
      400
    );
  }

  const repo = getRepo(c);
  const currentSettings = await repo.getPaymentGatewaySettingsAdmin(getTakaPulseEnvFallback(c));
  const incomingBrandKey = parsed.data.takapulse_brand_key?.trim() || '';
  if (
    parsed.data.takapulse_enabled &&
    !incomingBrandKey &&
    (parsed.data.clear_takapulse_brand_key || !currentSettings.has_brand_key)
  ) {
    return c.json(
      { ok: false, error: 'Provide a Brand Key before enabling TakaPulse.' },
      400
    );
  }

  const bkashErr = validateOptionalBdNumber(parsed.data.manual_bkash_number, 'bKash');
  if (bkashErr) return c.json({ ok: false, error: bkashErr }, 400);

  const nagadErr = validateOptionalBdNumber(parsed.data.manual_nagad_number, 'Nagad');
  if (nagadErr) return c.json({ ok: false, error: nagadErr }, 400);

  const rocketErr = validateOptionalBdNumber(parsed.data.manual_rocket_number, 'Rocket');
  if (rocketErr) return c.json({ ok: false, error: rocketErr }, 400);

  let encryptedBrandKey: string | undefined;
  if (incomingBrandKey.length > 0) {
    encryptedBrandKey = await encryptSettingSecret(
      incomingBrandKey,
      getEncryptionSecretMaterial(c)
    );
  }

  const updated = await repo.updatePaymentGatewaySettings(
    {
      takapulse_enabled: parsed.data.takapulse_enabled,
      takapulse_base_url: normalizedBaseUrl,
      takapulse_brand_key_enc: encryptedBrandKey,
      clear_takapulse_brand_key: parsed.data.clear_takapulse_brand_key,
      manual_bkash_enabled: parsed.data.manual_bkash_enabled,
      manual_bkash_number: parsed.data.manual_bkash_number,
      manual_nagad_enabled: parsed.data.manual_nagad_enabled,
      manual_nagad_number: parsed.data.manual_nagad_number,
      manual_rocket_enabled: parsed.data.manual_rocket_enabled,
      manual_rocket_number: parsed.data.manual_rocket_number,
    },
    getTakaPulseEnvFallback(c)
  );

  return c.json({ ok: true, settings: updated });
});

apiApp.post('/admin/branding/upload', async (c: Context<HonoAppEnv>) => {
  if (!(await requireAdminBearer(c))) {
    return c.json({ ok: false, error: 'Admin authentication required.' }, 401);
  }
  c.set('adminAuthenticated', true);

  let formData: FormData;
  try {
    formData = await c.req.formData();
  } catch {
    return c.json({ ok: false, error: 'Expected multipart image upload.' }, 400);
  }

  const kindRaw = String(formData.get('kind') ?? '').trim().toLowerCase();
  if (kindRaw !== 'logo' && kindRaw !== 'favicon') {
    return c.json({ ok: false, error: 'Upload kind must be "logo" or "favicon".' }, 400);
  }

  const fileEntry = formData.get('file');
  if (!fileEntry || typeof fileEntry === 'string') {
    return c.json({ ok: false, error: 'Select an image file to upload.' }, 400);
  }

  const file = fileEntry as File;
  const maxBytes = kindRaw === 'logo' ? 1_500_000 : 512_000;
  if (file.size <= 0 || file.size > maxBytes) {
    return c.json(
      {
        ok: false,
        error:
          kindRaw === 'logo'
            ? 'Logo image must be under 1.5 MB.'
            : 'Favicon image must be under 512 KB.',
      },
      400
    );
  }

  const allowedLogoMimes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);
  const allowedFaviconMimes = new Set([
    'image/png',
    'image/x-icon',
    'image/vnd.microsoft.icon',
    'image/svg+xml',
  ]);
  const allowed = kindRaw === 'logo' ? allowedLogoMimes : allowedFaviconMimes;

  let contentType = (file.type || '').toLowerCase().trim();
  const fileNameLower = (file.name || '').toLowerCase();
  if (!contentType && fileNameLower.endsWith('.ico')) {
    contentType = 'image/x-icon';
  }
  if (!allowed.has(contentType)) {
    return c.json(
      {
        ok: false,
        error:
          kindRaw === 'logo'
            ? 'Supported logo formats: PNG, JPG, SVG, or WebP.'
            : 'Supported favicon formats: PNG, ICO, or SVG.',
      },
      400
    );
  }

  let bytes = new Uint8Array(await file.arrayBuffer());
  if (contentType === 'image/svg+xml') {
    const rawText = new TextDecoder().decode(bytes);
    const safeSvg = sanitizeUploadedSvg(rawText);
    if (!safeSvg) {
      return c.json({ ok: false, error: 'Uploaded SVG file is invalid.' }, 400);
    }
    bytes = new TextEncoder().encode(safeSvg);
  }

  const extMap: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/svg+xml': 'svg',
    'image/x-icon': 'ico',
    'image/vnd.microsoft.icon': 'ico',
  };
  const ext = extMap[contentType] || 'png';

  let assetUrl = '';
  const bucket = c.env?.MEDIA_BUCKET;
  const rawPrefix = (c.env?.R2_MEDIA_PREFIX ?? process.env.R2_MEDIA_PREFIX ?? 'branding').trim();
  const safePrefix = rawPrefix.replace(/[^a-zA-Z0-9/_-]/g, '').replace(/^\/+|\/+$/g, '') || 'branding';

  if (bucket) {
    const key = `${safePrefix}/${kindRaw}-${Date.now()}-${generateShortId('img')}.${ext}`;
    await bucket.put(key, bytes, { httpMetadata: { contentType } });
    assetUrl = `/api/media/${key}`;
  } else {
    assetUrl = `data:${contentType};base64,${arrayBufferToBase64(bytes)}`;
  }

  const repo = getRepo(c);
  const updated = await repo.updateGatewaySettings(
    kindRaw === 'logo' ? { logo_url: assetUrl } : { favicon_url: assetUrl }
  );

  return c.json({ ok: true, url: assetUrl, settings: updated });
});

apiApp.get('/media/*', async (c: Context<HonoAppEnv>) => {
  const bucket = c.env?.MEDIA_BUCKET;
  if (!bucket) {
    return c.json({ ok: false, error: 'Media asset not found.' }, 404);
  }
  const reqPath = new URL(c.req.url).pathname;
  const key = reqPath.replace(/^\/api\/media\//, '').replace(/\.\./g, '');
  if (!key || !/^[a-zA-Z0-9/_.-]+$/.test(key)) {
    return c.json({ ok: false, error: 'Invalid media key.' }, 400);
  }
  const obj = await bucket.get(key);
  if (!obj) {
    return c.json({ ok: false, error: 'Media asset not found.' }, 404);
  }
  const contentType = obj.httpMetadata?.contentType || 'application/octet-stream';
  const buf = await obj.arrayBuffer();
  const headers: Record<string, string> = {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'public, max-age=86400',
  };
  if (contentType === 'image/svg+xml') {
    headers['Content-Security-Policy'] = 'sandbox';
  }
  return new Response(buf, { status: 200, headers });
});

// ============================================================
// PUBLIC BRANDING & USER AUTHENTICATION (EMAIL + GOOGLE OAUTH 2.0)
// ============================================================

apiApp.get('/public/branding', async (c: Context<HonoAppEnv>) => {
  const repo = getRepo(c);
  const envClientId = (c.env?.GOOGLE_CLIENT_ID ?? process.env.GOOGLE_CLIENT_ID ?? '').trim();
  const branding = await repo.getPublicBranding(envClientId);
  return c.json({ ok: true, branding });
});

apiApp.get('/auth/me', async (c: Context<HonoAppEnv>) => {
  const repo = getRepo(c);
  const secret = await getSessionSigningSecretForContext(c, repo);
  const cookies = parseCookieHeader(c.req.header('cookie'));
  const authHeader = c.req.header('authorization') ?? '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  const session =
    (await verifySignedUserSessionToken(cookies[USER_SESSION_COOKIE_NAME], secret)) ||
    (await verifySignedUserSessionToken(bearerToken, secret));
  if (!session) {
    return c.json({ ok: true, authenticated: false, user: null });
  }
  const user = await repo.getUserById(session.uid);
  if (!user) {
    return c.json({ ok: true, authenticated: false, user: null });
  }
  return c.json({
    ok: true,
    authenticated: true,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      business_name: user.business_name,
      avatar_url: user.avatar_url || '',
      auth_provider: session.provider,
    },
  });
});

apiApp.post('/auth/login', async (c: Context<HonoAppEnv>) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON body.' }, 400);
  }
  const parsed = authLoginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: 'Enter a valid email and password.' }, 400);
  }

  const repo = getRepo(c);
  const result = await repo.authenticateEmailUser(parsed.data.email, parsed.data.password);
  if (!result.ok) {
    return c.json({ ok: false, error: result.error }, 401);
  }

  const secret = await getSessionSigningSecretForContext(c, repo);
  const sessionToken = await createSignedUserSessionToken(
    {
      uid: result.user.id,
      email: result.user.email,
      name: result.user.name,
      role: result.user.role,
      provider: 'password',
    },
    60 * 60 * 24 * 7,
    secret
  );

  c.header(
    'Set-Cookie',
    buildCookieHeader(USER_SESSION_COOKIE_NAME, sessionToken, {
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
      httpOnly: true,
      secure: true,
      sameSite: 'None',
    })
  );

  return c.json({ ok: true, user: result.user });
});

apiApp.post('/auth/signup', async (c: Context<HonoAppEnv>) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON body.' }, 400);
  }
  const parsed = authSignupSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: 'Provide your name, a valid email, and a password (min 8 characters).' },
      400
    );
  }

  const repo = getRepo(c);
  const result = await repo.registerEmailUser({
    email: parsed.data.email,
    name: parsed.data.name,
    password: parsed.data.password,
    businessName: parsed.data.business_name,
  });

  if (!result.ok) {
    return c.json({ ok: false, error: result.error }, 409);
  }

  const secret = await getSessionSigningSecretForContext(c, repo);
  const sessionToken = await createSignedUserSessionToken(
    {
      uid: result.user.id,
      email: result.user.email,
      name: result.user.name,
      role: result.user.role,
      provider: 'password',
    },
    60 * 60 * 24 * 7,
    secret
  );

  c.header(
    'Set-Cookie',
    buildCookieHeader(USER_SESSION_COOKIE_NAME, sessionToken, {
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
      httpOnly: true,
      secure: true,
      sameSite: 'None',
    })
  );

  return c.json({ ok: true, user: result.user }, 201);
});

apiApp.post('/auth/logout', async (c: Context<HonoAppEnv>) => {
  const originHeader = c.req.header('origin');
  const repo = getRepo(c);
  const settings = await repo.getGatewaySettings();
  const expectedOrigin = resolveSiteOrigin(c, settings.site_url);
  const reqOrigin = new URL(c.req.url).origin;

  if (originHeader && originHeader !== expectedOrigin && originHeader !== reqOrigin) {
    return c.json({ ok: false, error: 'Invalid request origin.' }, 403);
  }

  c.header(
    'Set-Cookie',
    buildCookieHeader(USER_SESSION_COOKIE_NAME, '', {
      path: '/',
      maxAge: 0,
      httpOnly: true,
      secure: true,
      sameSite: 'None',
    })
  );

  return c.json({ ok: true });
});

apiApp.get('/auth/google', async (c: Context<HonoAppEnv>) => {
  const repo = getRepo(c);
  const stored = await repo.getStoredGatewaySettings();
  const clientId = (
    stored.google_client_id ||
    c.env?.GOOGLE_CLIENT_ID ||
    process.env.GOOGLE_CLIENT_ID ||
    ''
  ).trim();
  const mode = c.req.query('mode');

  if (!stored.google_auth_enabled || !clientId) {
    if (mode === 'json') {
      return c.json({ ok: false, error: 'Google Login is not enabled by the site administrator.' }, 400);
    }
    return c.redirect('/login?error=google_disabled', 302);
  }

  const origin = resolveSiteOrigin(c, stored.site_url);
  const redirectUri = `${origin}/api/auth/google/callback`;
  const { state, nonce } = await createOAuthStateEntry(redirectUri);

  const authParams = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });
  const googleAuthUrl = `https://accounts.google.com/o/oauth2/v2/auth?${authParams.toString()}`;

  c.header(
    'Set-Cookie',
    buildCookieHeader(OAUTH_STATE_COOKIE_NAME, nonce, {
      path: '/api/auth/google/callback',
      maxAge: 600,
      httpOnly: true,
      secure: true,
      sameSite: 'None',
    })
  );

  if (mode === 'json') {
    return c.json({ ok: true, url: googleAuthUrl });
  }

  return c.redirect(googleAuthUrl, 302);
});

async function handleGoogleOAuthCallback(c: Context<HonoAppEnv>) {
  const clearStateCookie = buildCookieHeader(OAUTH_STATE_COOKIE_NAME, '', {
    path: '/api/auth/google/callback',
    maxAge: 0,
    httpOnly: true,
    secure: true,
    sameSite: 'None',
  });

  const errorParam = c.req.query('error');
  if (errorParam) {
    const res = c.html(
      renderOAuthCallbackHtml(false, '/login?error=google_cancelled', 'Google sign-in was cancelled.'),
      400
    );
    res.headers.append('Set-Cookie', clearStateCookie);
    return res;
  }

  const code = c.req.query('code')?.trim();
  const state = c.req.query('state')?.trim();
  const cookies = parseCookieHeader(c.req.header('cookie'));
  const nonceCookie = cookies[OAUTH_STATE_COOKIE_NAME];

  const stateCheck = await consumeOAuthStateEntry(state, nonceCookie);
  if (!code || !stateCheck.ok) {
    const res = c.html(
      renderOAuthCallbackHtml(false, '/login?error=google_state', 'Sign-in verification expired. Please try again.'),
      400
    );
    res.headers.append('Set-Cookie', clearStateCookie);
    return res;
  }

  const repo = getRepo(c);
  const stored = await repo.getStoredGatewaySettings();
  const clientId = (
    stored.google_client_id ||
    c.env?.GOOGLE_CLIENT_ID ||
    process.env.GOOGLE_CLIENT_ID ||
    ''
  ).trim();
  const decryptedSecret = stored.google_client_secret_enc
    ? await decryptSettingSecret(stored.google_client_secret_enc, getEncryptionSecretMaterial(c))
    : '';
  const clientSecret = (
    decryptedSecret ||
    c.env?.GOOGLE_CLIENT_SECRET ||
    process.env.GOOGLE_CLIENT_SECRET ||
    ''
  ).trim();

  if (!stored.google_auth_enabled || !clientId || !clientSecret) {
    const res = c.html(
      renderOAuthCallbackHtml(false, '/login?error=google_unconfigured', 'Google Login credentials are incomplete.'),
      400
    );
    res.headers.append('Set-Cookie', clearStateCookie);
    return res;
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: stateCheck.redirectUri,
        grant_type: 'authorization_code',
      }).toString(),
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
    });

    if (!tokenRes.ok) {
      const res = c.html(
        renderOAuthCallbackHtml(false, '/login?error=google_token', 'Could not verify Google authorization code.'),
        400
      );
      res.headers.append('Set-Cookie', clearStateCookie);
      return res;
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    const accessToken = tokenJson.access_token;
    if (!accessToken) {
      const res = c.html(
        renderOAuthCallbackHtml(false, '/login?error=google_token', 'Google did not return an access token.'),
        400
      );
      res.headers.append('Set-Cookie', clearStateCookie);
      return res;
    }

    const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
    });

    if (!userRes.ok) {
      const res = c.html(
        renderOAuthCallbackHtml(false, '/login?error=google_profile', 'Could not load your Google profile.'),
        400
      );
      res.headers.append('Set-Cookie', clearStateCookie);
      return res;
    }

    const profile = (await userRes.json()) as {
      sub?: string;
      email?: string;
      name?: string;
      picture?: string;
    };

    if (!profile.email || !profile.sub) {
      const res = c.html(
        renderOAuthCallbackHtml(false, '/login?error=google_profile', 'Google profile did not include an email address.'),
        400
      );
      res.headers.append('Set-Cookie', clearStateCookie);
      return res;
    }

    const user = await repo.findOrCreateGoogleUser({
      email: profile.email,
      name: profile.name || profile.email.split('@')[0] || 'Merchant',
      avatarUrl: profile.picture || '',
      googleSub: profile.sub,
    });

    const secret = await getSessionSigningSecretForContext(c, repo);
    const sessionToken = await createSignedUserSessionToken(
      {
        uid: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        provider: 'google',
      },
      60 * 60 * 24 * 7,
      secret
    );

    const sessionCookie = buildCookieHeader(USER_SESSION_COOKIE_NAME, sessionToken, {
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
      httpOnly: true,
      secure: true,
      sameSite: 'None',
    });

    const res = c.html(renderOAuthCallbackHtml(true, '/dashboard'), 200);
    res.headers.append('Set-Cookie', clearStateCookie);
    res.headers.append('Set-Cookie', sessionCookie);
    return res;
  } catch {
    const res = c.html(
      renderOAuthCallbackHtml(false, '/login?error=google_network', 'Google sign-in failed temporarily. Please try again.'),
      500
    );
    res.headers.append('Set-Cookie', clearStateCookie);
    return res;
  }
}

apiApp.get('/auth/google/callback', handleGoogleOAuthCallback);
apiApp.get('/auth/google/callback/', handleGoogleOAuthCallback);

apiApp.get('/admin/check-update', async (c: Context<HonoAppEnv>) => {
  if (!(await requireAdminBearer(c))) {
    return c.json({ ok: false, error: 'Admin authentication required.' }, 401);
  }
  c.set('adminAuthenticated', true);

  const { appVersion, packageSlug, masterPanelUrl } = getUpdateConfig(c);
  if (!masterPanelUrl || !packageSlug) {
    return c.json({
      ok: true,
      configured: false,
      update_available: false,
      current_version: appVersion,
    });
  }

  const urlCheck = validateSafeExternalUrl(masterPanelUrl);
  if (!urlCheck.ok || !urlCheck.url) {
    return c.json({
      ok: true,
      configured: false,
      update_available: false,
      current_version: appVersion,
    });
  }

  const baseUrl = urlCheck.url.replace(/\/+$/, '');
  const versionUrl = `${baseUrl}/api/public/version?slug=${encodeURIComponent(packageSlug)}&current=${encodeURIComponent(appVersion)}`;

  try {
    const response = await fetch(versionUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(3000),
      redirect: 'error',
    });

    if (!response.ok) {
      return c.json({
        ok: true,
        configured: true,
        update_available: false,
        current_version: appVersion,
      });
    }

    const payload = (await response.json()) as Record<string, unknown>;
    const currentFromResp = normalizeVersionText(payload.current_version ?? payload.current, appVersion);
    const latestVersion = normalizeVersionText(
      payload.latest_version ?? payload.latest ?? payload.version,
      ''
    );
    const updateAvailable = Boolean(payload.update_available === true && latestVersion);
    const releaseNotes = sanitizeReleaseNotes(
      payload.release_notes ?? payload.notes ?? payload.changelog ?? payload.summary
    );
    const publishedAt =
      typeof payload.published_at === 'string' ? payload.published_at.trim().slice(0, 64) : undefined;

    return c.json({
      ok: true,
      configured: true,
      update_available: updateAvailable,
      current_version: currentFromResp,
      latest_version: latestVersion || undefined,
      release_notes: releaseNotes || undefined,
      published_at: publishedAt || undefined,
    });
  } catch {
    return c.json({
      ok: true,
      configured: true,
      update_available: false,
      current_version: appVersion,
    });
  }
});

apiApp.post('/admin/trigger-update', async (c: Context<HonoAppEnv>) => {
  if (!(await requireAdminBearer(c))) {
    return c.json({ ok: false, error: 'Admin authentication required.' }, 401);
  }
  c.set('adminAuthenticated', true);

  const { appVersion, packageSlug, masterPanelUrl, deploymentUpdateToken } = getUpdateConfig(c);
  if (!masterPanelUrl || !packageSlug || !deploymentUpdateToken) {
    return c.json(
      { ok: false, error: 'One-click updates are not configured for this workspace yet.' },
      400
    );
  }

  const urlCheck = validateSafeExternalUrl(masterPanelUrl);
  if (!urlCheck.ok || !urlCheck.url) {
    return c.json(
      { ok: false, error: 'Update service address is unavailable right now.' },
      502
    );
  }

  const baseUrl = urlCheck.url.replace(/\/+$/, '');
  const triggerUrl = `${baseUrl}/api/client/request-update`;

  try {
    const response = await fetch(triggerUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${deploymentUpdateToken}`,
      },
      body: JSON.stringify({
        slug: packageSlug,
        current_version: appVersion,
      }),
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
    });

    if (!response.ok) {
      return c.json(
        {
          ok: false,
          error: 'Could not start the update right now. Please try again in a moment.',
        },
        502
      );
    }

    return c.json({
      ok: true,
      status: 'updating',
      message: 'Updating your site... Your data stays completely safe.',
    });
  } catch (err) {
    const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return c.json(
      {
        ok: false,
        error: isTimeout
          ? 'Update request timed out. Please try again in a moment.'
          : 'Could not reach the update service right now. Please try again.',
      },
      isTimeout ? 504 : 502
    );
  }
});

// ============================================================
// BRANDED SMS RADAR APK BUILDER PROXY (VIA ZXSTUDIO)
// ============================================================

apiApp.get('/apk/status', async (c: Context<HonoAppEnv>) => {
  const repo = getRepo(c);
  const access = await requireAdminBridgeAccess(c, repo);
  if (!access.ok) return access.response;

  const [gatewaySettings, tpConfig, storedBuild] = await Promise.all([
    repo.getGatewaySettings(),
    repo.getStoredTakaPulseConfig(getEncryptionSecretMaterial(c), getTakaPulseEnvFallback(c)),
    repo.getApkBuildState(),
  ]);

  const resolvedBaseUrl = (tpConfig.baseUrl || resolveSiteOrigin(c, gatewaySettings.site_url)).replace(/\/+$/, '');
  const { apiUrl, bridgeSecret } = getZxStudioBridgeConfig(c);
  const missingEnvVars: string[] = [];
  if (!apiUrl) missingEnvVars.push('ZXSTUDIO_API_URL');
  if (!bridgeSecret) missingEnvVars.push('ZXSTUDIO_BRIDGE_SECRET');

  let bridgeHost = '';
  let bridgeUrlValid = false;
  if (apiUrl) {
    const check = validateSafeExternalUrl(apiUrl);
    if (check.ok && check.url) {
      try {
        bridgeHost = new URL(check.url).host;
        bridgeUrlValid = true;
      } catch {
        bridgeHost = '';
      }
    }
  }
  const configured = missingEnvVars.length === 0 && bridgeUrlValid;

  let currentBuild = storedBuild;
  const requestedBuildId = c.req.query('build_id')?.trim() || currentBuild.build_id;

  if (
    configured &&
    (currentBuild.status === 'queued' || currentBuild.status === 'building')
  ) {
    const bridgeUrlCheck = validateSafeExternalUrl(apiUrl);
    if (bridgeUrlCheck.ok && bridgeUrlCheck.url) {
      const statusUrl = new URL(`${bridgeUrlCheck.url.replace(/\/+$/, '')}/api/apk/status`);
      statusUrl.searchParams.set('repo', ZXSTUDIO_APK_REPO);
      if (requestedBuildId) statusUrl.searchParams.set('build_id', requestedBuildId);
      if (currentBuild.package_suffix) {
        statusUrl.searchParams.set('package_suffix', currentBuild.package_suffix);
      }

      try {
        const upstream = await fetch(statusUrl.toString(), {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'X-Bridge-Secret': bridgeSecret,
          },
          signal: AbortSignal.timeout(5000),
          redirect: 'error',
        });

        if (upstream.ok) {
          const payload = (await upstream.json()) as Record<string, unknown>;
          const mappedStatus = normalizeApkBuildStatus(
            payload.status ?? payload.state ?? payload.conclusion,
            currentBuild.status
          );
          const safeDownload = extractSafeDownloadUrl(payload) || currentBuild.download_url;
          const upstreamError =
            mappedStatus === 'failed'
              ? String(payload.error ?? payload.message ?? 'APK build failed on build service.').slice(0, 240)
              : '';
          const nextBuildId = String(payload.build_id ?? payload.id ?? payload.run_id ?? currentBuild.build_id).trim();

          if (
            mappedStatus !== currentBuild.status ||
            safeDownload !== currentBuild.download_url ||
            upstreamError !== currentBuild.error_message ||
            nextBuildId !== currentBuild.build_id
          ) {
            currentBuild = await repo.saveApkBuildState({
              ...currentBuild,
              build_id: nextBuildId,
              status: mappedStatus,
              download_url: mappedStatus === 'ready' ? safeDownload : currentBuild.download_url,
              error_message: upstreamError,
            });
          }
        }
      } catch {
        // Keep last persisted status on transient network timeouts
      }
    }
  }

  return c.json({
    ok: true,
    configured,
    missing_env_vars: missingEnvVars,
    bridge_host: bridgeHost,
    base_url: resolvedBaseUrl,
    brand_key_configured: Boolean(tpConfig.brandKey),
    brand_key_masked: maskBrandKeyPreview(tpConfig.brandKey),
    build: currentBuild,
  });
});

apiApp.post('/apk/request-build', async (c: Context<HonoAppEnv>) => {
  const repo = getRepo(c);
  const access = await requireAdminBridgeAccess(c, repo);
  if (!access.ok) return access.response;

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON request body.' }, 400);
  }

  const parsed = apkBuildRequestSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Provide a valid app name and package suffix.',
      },
      400
    );
  }

  const { apiUrl, bridgeSecret } = getZxStudioBridgeConfig(c);
  if (!apiUrl || !bridgeSecret) {
    return c.json(
      {
        ok: false,
        error: 'APK build service is not configured yet. Set ZXSTUDIO_API_URL and ZXSTUDIO_BRIDGE_SECRET in server environment settings.',
      },
      503
    );
  }

  const bridgeUrlCheck = validateSafeExternalUrl(apiUrl);
  if (!bridgeUrlCheck.ok || !bridgeUrlCheck.url) {
    return c.json({ ok: false, error: 'Configured build service URL is invalid.' }, 502);
  }

  const [gatewaySettings, tpConfig] = await Promise.all([
    repo.getGatewaySettings(),
    repo.getStoredTakaPulseConfig(getEncryptionSecretMaterial(c), getTakaPulseEnvFallback(c)),
  ]);

  const resolvedBaseUrl = (tpConfig.baseUrl || resolveSiteOrigin(c, gatewaySettings.site_url)).replace(/\/+$/, '');
  if (!resolvedBaseUrl) {
    return c.json({ ok: false, error: 'Could not determine storefront base URL.' }, 400);
  }

  if (!tpConfig.brandKey) {
    return c.json(
      {
        ok: false,
        error: 'Configure and save your Brand Key in Payment Gateways before building a branded APK.',
      },
      400
    );
  }

  let normalizedLogoUrl = parsed.data.logo_url.trim();
  if (normalizedLogoUrl) {
    if (normalizedLogoUrl.startsWith('/api/public/media/')) {
      normalizedLogoUrl = `${resolvedBaseUrl}${normalizedLogoUrl}`;
    }
    const logoCheck = validateSafeExternalUrl(normalizedLogoUrl);
    if (!logoCheck.ok || !logoCheck.url) {
      return c.json(
        {
          ok: false,
          error: 'Logo URL must be a valid public https:// PNG image link (or leave blank).',
        },
        400
      );
    }
    normalizedLogoUrl = logoCheck.url;
  }

  const dispatchUrl = `${bridgeUrlCheck.url.replace(/\/+$/, '')}/api/apk/dispatch`;
  const requestedAt = new Date().toISOString();

  try {
    const upstream = await fetch(dispatchUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Bridge-Secret': bridgeSecret,
      },
      body: JSON.stringify({
        repo: ZXSTUDIO_APK_REPO,
        app_name: parsed.data.app_name,
        base_url: resolvedBaseUrl,
        brand_key: tpConfig.brandKey,
        logo_url: normalizedLogoUrl,
        package_suffix: parsed.data.package_suffix,
      }),
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
    });

    let upstreamPayload: Record<string, unknown> = {};
    try {
      const rawJson = await upstream.json();
      if (rawJson && typeof rawJson === 'object' && !Array.isArray(rawJson)) {
        upstreamPayload = rawJson as Record<string, unknown>;
      }
    } catch {
      upstreamPayload = {};
    }

    if (!upstream.ok) {
      const errorMsg = String(
        upstreamPayload.error ??
          upstreamPayload.message ??
          'Could not queue the branded APK build right now. Please try again.'
      ).slice(0, 240);

      const failedBuild = await repo.saveApkBuildState({
        status: 'failed',
        build_id: String(upstreamPayload.build_id ?? upstreamPayload.id ?? '').trim(),
        app_name: parsed.data.app_name,
        package_suffix: parsed.data.package_suffix,
        logo_url: normalizedLogoUrl,
        base_url: resolvedBaseUrl,
        download_url: '',
        error_message: errorMsg,
        requested_at: requestedAt,
        updated_at: requestedAt,
      });

      return c.json(
        {
          ok: false,
          error: errorMsg,
          build: failedBuild,
        },
        502
      );
    }

    const mappedStatus = normalizeApkBuildStatus(
      upstreamPayload.status ?? upstreamPayload.state,
      'queued'
    );
    const safeDownloadUrl = extractSafeDownloadUrl(upstreamPayload);
    const buildId = String(
      upstreamPayload.build_id ?? upstreamPayload.id ?? upstreamPayload.run_id ?? generateShortId('apk')
    ).trim();

    const savedBuild = await repo.saveApkBuildState({
      status: mappedStatus,
      build_id: buildId,
      app_name: parsed.data.app_name,
      package_suffix: parsed.data.package_suffix,
      logo_url: normalizedLogoUrl,
      base_url: resolvedBaseUrl,
      download_url: mappedStatus === 'ready' ? safeDownloadUrl : '',
      error_message: '',
      requested_at: requestedAt,
      updated_at: requestedAt,
    });

    return c.json(
      {
        ok: true,
        configured: true,
        base_url: resolvedBaseUrl,
        brand_key_configured: true,
        brand_key_masked: maskBrandKeyPreview(tpConfig.brandKey),
        build: savedBuild,
      },
      202
    );
  } catch (err) {
    const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    const errorMsg = isTimeout
      ? 'Build service request timed out. Please try again in a moment.'
      : 'Could not reach the APK build service right now. Please try again.';

    const failedBuild = await repo.saveApkBuildState({
      status: 'failed',
      build_id: '',
      app_name: parsed.data.app_name,
      package_suffix: parsed.data.package_suffix,
      logo_url: normalizedLogoUrl,
      base_url: resolvedBaseUrl,
      download_url: '',
      error_message: errorMsg,
      requested_at: requestedAt,
      updated_at: requestedAt,
    });

    return c.json(
      {
        ok: false,
        error: errorMsg,
        build: failedBuild,
      },
      isTimeout ? 504 : 502
    );
  }
});
