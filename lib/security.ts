const textEncoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(input) as BufferSource);
  return bytesToHex(new Uint8Array(digest));
}

export async function signWebhookPayload(payload: string, secret: string, timestampSec?: number): Promise<string> {
  const ts = timestampSec ?? Math.floor(Date.now() / 1000);
  const signedMessage = `${ts}.${payload}`;
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret) as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuffer = await crypto.subtle.sign('HMAC', key, textEncoder.encode(signedMessage) as BufferSource);
  return `t=${ts},v1=${bytesToHex(new Uint8Array(sigBuffer))}`;
}

export function generateToken(prefix: string, byteLength = 24): string {
  const randomBytes = new Uint8Array(byteLength);
  crypto.getRandomValues(randomBytes);
  return `${prefix}_${bytesToHex(randomBytes)}`;
}

export function generateShortId(prefix: string): string {
  const randomBytes = new Uint8Array(6);
  crypto.getRandomValues(randomBytes);
  return `${prefix}_${bytesToHex(randomBytes)}`;
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const aBytes = textEncoder.encode(a);
  const bBytes = textEncoder.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

export async function hashPasscode(passcode: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(passcode) as BufferSource,
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return `pbkdf2_sha256$100000$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(derived))}`;
}

export async function verifyPasscode(passcode: string, encodedHash: string): Promise<boolean> {
  const parts = encodedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') {
    return false;
  }
  const iterations = Number.parseInt(parts[1], 10);
  if (!Number.isFinite(iterations) || iterations < 10000) {
    return false;
  }
  const salt = hexToBytes(parts[2]);
  const expectedHex = parts[3];
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(passcode) as BufferSource,
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  const actualHex = bytesToHex(new Uint8Array(derived));
  return timingSafeEqualString(actualHex, expectedHex);
}

// Per-runtime fallback HMAC signing key when no persistent secret material is supplied.
const globalSigningState = globalThis as unknown as {
  __takapulseSessionKey?: string;
  __takapulseAdminPasscodeHash?: string | null;
};

function getSessionSigningSecret(secretMaterial?: string): string {
  const supplied = (secretMaterial ?? '').trim();
  if (supplied) {
    return supplied;
  }
  const envFallback = (
    process.env.SETTINGS_ENCRYPTION_KEY ??
    process.env.ADMIN_PASSCODE ??
    process.env.DEPLOYMENT_UPDATE_TOKEN ??
    ''
  ).trim();
  if (envFallback) {
    return envFallback;
  }
  if (!globalSigningState.__takapulseSessionKey) {
    const raw = new Uint8Array(32);
    crypto.getRandomValues(raw);
    globalSigningState.__takapulseSessionKey = bytesToHex(raw);
  }
  return globalSigningState.__takapulseSessionKey;
}

export function getClaimedAdminPasscodeHash(): string | null {
  return globalSigningState.__takapulseAdminPasscodeHash ?? null;
}

export function setClaimedAdminPasscodeHash(hash: string): void {
  globalSigningState.__takapulseAdminPasscodeHash = hash;
}

export async function createAdminSessionToken(
  ttlSeconds = 60 * 60 * 6,
  secretMaterial?: string
): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const nonce = bytesToHex(crypto.getRandomValues(new Uint8Array(8)));
  const payload = `admin:${exp}:${nonce}`;
  const sig = await sha256Hex(`${payload}:${getSessionSigningSecret(secretMaterial)}`);
  return `${payload}.${sig}`;
}

export async function verifyAdminSessionToken(
  token: string | undefined,
  secretMaterial?: string
): Promise<boolean> {
  if (!token) return false;
  const dotIdx = token.lastIndexOf('.');
  if (dotIdx <= 0) return false;
  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const parts = payload.split(':');
  if (parts.length !== 3 || parts[0] !== 'admin') return false;
  const exp = Number.parseInt(parts[1], 10);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expectedSig = await sha256Hex(`${payload}:${getSessionSigningSecret(secretMaterial)}`);
  return timingSafeEqualString(sig, expectedSig);
}

function isPrivateOrBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

export function validateSafeExternalUrl(rawUrl: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: true, url: '' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Enter a valid http:// or https:// URL.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only http:// and https:// URLs are allowed.' };
  }
  if (isPrivateOrBlockedHostname(parsed.hostname)) {
    return { ok: false, error: 'Localhost and private network addresses are not permitted.' };
  }
  return { ok: true, url: parsed.toString() };
}

export function normalizeBdPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('880') && digits.length >= 13) {
    return `0${digits.slice(3, 13)}`;
  }
  return digits.slice(0, 12);
}

export function normalizeTrxId(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// ============================================================
// WEB CRYPTO AES-GCM ENCRYPTION AT REST (SETTINGS CREDENTIALS)
// ============================================================

const textDecoder = new TextDecoder();

async function deriveAesGcmKey(secretMaterial?: string): Promise<CryptoKey> {
  const source =
    (secretMaterial && secretMaterial.trim()) ||
    process.env.SETTINGS_ENCRYPTION_KEY?.trim() ||
    process.env.ADMIN_PASSCODE?.trim() ||
    getSessionSigningSecret();
  const keyBytes = await crypto.subtle.digest('SHA-256', textEncoder.encode(`takapulse:aesgcm:v1:${source}`) as BufferSource);
  return crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptSettingSecret(plaintext: string, secretMaterial?: string): Promise<string> {
  const clean = plaintext.trim();
  if (!clean) return '';
  const key = await deriveAesGcmKey(secretMaterial);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    textEncoder.encode(clean) as BufferSource
  );
  return `enc_v1:${bytesToHex(iv)}:${bytesToHex(new Uint8Array(encrypted))}`;
}

export async function decryptSettingSecret(encoded: string, secretMaterial?: string): Promise<string> {
  const clean = encoded.trim();
  if (!clean) return '';
  if (!clean.startsWith('enc_v1:')) {
    return '';
  }
  const parts = clean.split(':');
  if (parts.length !== 3) return '';
  try {
    const iv = hexToBytes(parts[1]);
    const cipherBytes = hexToBytes(parts[2]);
    if (iv.length !== 12 || cipherBytes.length === 0) return '';
    const key = await deriveAesGcmKey(secretMaterial);
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      cipherBytes as BufferSource
    );
    return textDecoder.decode(decrypted);
  } catch {
    return '';
  }
}

// ============================================================
// SIGNED USER SESSION COOKIES & BROWSER-BOUND OAUTH STATE
// ============================================================

export const USER_SESSION_COOKIE_NAME = 'tp_session';
export const OAUTH_STATE_COOKIE_NAME = 'oauth_state_nonce';

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_OAUTH_STATES = 1000;

interface PendingOAuthStateEntry {
  nonceHash: string;
  redirectUri: string;
  expiresAt: number;
}

const globalOAuthState = globalThis as unknown as {
  __tpOAuthPendingStates?: Map<string, PendingOAuthStateEntry>;
};

function getPendingOAuthStates(): Map<string, PendingOAuthStateEntry> {
  if (!globalOAuthState.__tpOAuthPendingStates) {
    globalOAuthState.__tpOAuthPendingStates = new Map();
  }
  return globalOAuthState.__tpOAuthPendingStates;
}

export async function createOAuthStateEntry(redirectUri: string): Promise<{ state: string; nonce: string }> {
  const store = getPendingOAuthStates();
  const now = Date.now();
  for (const [key, entry] of store.entries()) {
    if (entry.expiresAt <= now) store.delete(key);
  }
  while (store.size >= MAX_PENDING_OAUTH_STATES) {
    const oldestKey = store.keys().next().value;
    if (!oldestKey) break;
    store.delete(oldestKey);
  }
  const state = bytesToHex(crypto.getRandomValues(new Uint8Array(24)));
  const nonce = bytesToHex(crypto.getRandomValues(new Uint8Array(24)));
  const nonceHash = await sha256Hex(nonce);
  store.set(state, {
    nonceHash,
    redirectUri,
    expiresAt: now + OAUTH_STATE_TTL_MS,
  });
  return { state, nonce };
}

export async function consumeOAuthStateEntry(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): Promise<{ ok: true; redirectUri: string } | { ok: false }> {
  if (!incomingState || !cookieNonce) return { ok: false };
  const store = getPendingOAuthStates();
  const entry = store.get(incomingState);
  if (!entry) return { ok: false };
  store.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return { ok: false };
  const actualHash = await sha256Hex(cookieNonce);
  if (!timingSafeEqualString(entry.nonceHash, actualHash)) {
    return { ok: false };
  }
  return { ok: true, redirectUri: entry.redirectUri };
}

export interface SignedUserSessionPayload {
  uid: string;
  email: string;
  name: string;
  role: 'merchant' | 'admin';
  provider: 'google' | 'password';
  exp: number;
}

function toBase64Url(input: string): string {
  const bytes = textEncoder.encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64url: string): string {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return textDecoder.decode(bytes);
}

async function hmacSha256Hex(message: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret) as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, textEncoder.encode(message) as BufferSource);
  return bytesToHex(new Uint8Array(sig));
}

export async function createSignedUserSessionToken(
  data: Omit<SignedUserSessionPayload, 'exp'>,
  ttlSeconds = 60 * 60 * 24 * 7,
  secretMaterial?: string
): Promise<string> {
  const payload: SignedUserSessionPayload = {
    ...data,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = toBase64Url(JSON.stringify(payload));
  const sig = await hmacSha256Hex(encoded, getSessionSigningSecret(secretMaterial));
  return `${encoded}.${sig}`;
}

export async function verifySignedUserSessionToken(
  token: string | undefined,
  secretMaterial?: string
): Promise<SignedUserSessionPayload | null> {
  if (!token) return null;
  const dotIdx = token.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = await hmacSha256Hex(encoded, getSessionSigningSecret(secretMaterial));
  if (!timingSafeEqualString(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(fromBase64Url(encoded)) as SignedUserSessionPayload;
    if (!parsed || typeof parsed.uid !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

export function sanitizeUploadedSvg(rawSvg: string): string | null {
  const trimmed = rawSvg.trim();
  if (!trimmed.toLowerCase().includes('<svg')) return null;
  const cleaned = trimmed
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(iframe|object|embed|meta|link)[\s\S]*?(\/>|<\/\1>)/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|xlink:href)\s*=\s*["']\s*(javascript|vbscript|data:text\/html)[^"']*["']/gi, '');
  if (!cleaned.toLowerCase().includes('<svg')) return null;
  return cleaned;
}

export function isAllowedBrandingAssetUrl(url: string): boolean {
  const clean = url.trim();
  if (!clean) return true;
  if (clean.startsWith('/api/media/')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=]+$/.test(clean)) {
    return clean.length <= 2_500_000;
  }
  const externalCheck = validateSafeExternalUrl(clean);
  return externalCheck.ok;
}

