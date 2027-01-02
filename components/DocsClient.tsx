'use client';

import {
  ArrowRight,
  BookOpen,
  Code2,
  Download,
  FileArchive,
  KeyRound,
  Lock,
  ShieldCheck,
  Terminal,
  Webhook,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { BrandMark, useBranding } from '@/components/BrandingProvider';
import CopyButton from '@/components/CopyButton';
import ScrollReveal from '@/components/ScrollReveal';

type DocsTab = 'curl' | 'nodejs' | 'python' | 'php' | 'webhooks';

const CODE_TABS: Array<{ id: DocsTab; label: string }> = [
  { id: 'curl', label: 'cURL' },
  { id: 'nodejs', label: 'Node.js / Next.js' },
  { id: 'python', label: 'Python' },
  { id: 'php', label: 'PHP' },
  { id: 'webhooks', label: 'Webhook Verify' },
];

const STARTER_BUNDLES = [
  {
    id: 'complete',
    title: 'Complete Multi-Language Starter Kit',
    badge: 'All-in-One',
    filename: 'takapulse-complete-starter-kit.zip',
    href: '/docs/takapulse-complete-starter-kit.zip',
    description:
      'Every integration template in one bundle: cURL scripts, Node.js/Next.js, Python (requests + aiohttp), and PHP.',
    files: [
      'curl/examples.sh',
      'nodejs-nextjs/takapulse-client.ts',
      'nodejs-nextjs/next-webhook-route.ts',
      'python/takapulse_requests.py',
      'python/takapulse_aiohttp.py',
      'php/takapulse.php & webhook.php',
    ],
  },
  {
    id: 'nodejs',
    title: 'Node.js & Next.js App Router Kit',
    badge: 'TypeScript',
    filename: 'takapulse-nextjs-node-starter.zip',
    href: '/docs/takapulse-nextjs-node-starter.zip',
    description:
      'Typed create/verify client plus a ready-to-paste Next.js App Router webhook route with timing-safe HMAC verification.',
    files: ['takapulse-client.ts', 'next-webhook-route.ts', '.env.example', 'README.md'],
  },
  {
    id: 'python',
    title: 'Python Starter Kit (requests + aiohttp)',
    badge: 'Sync & Async',
    filename: 'takapulse-python-starter.zip',
    href: '/docs/takapulse-python-starter.zip',
    description:
      'Ready for Django, Flask, FastAPI, or Telegram bots—includes sync requests, async aiohttp, and HMAC-SHA256 verifier.',
    files: ['takapulse_requests.py', 'takapulse_aiohttp.py', '.env.example', 'README.md'],
  },
  {
    id: 'php',
    title: 'PHP & Laravel / WordPress Kit',
    badge: 'PHP 8+',
    filename: 'takapulse-php-starter.zip',
    href: '/docs/takapulse-php-starter.zip',
    description:
      'Zero-dependency PHP cURL client and standalone webhook receiver using native hash_hmac and hash_equals.',
    files: ['takapulse.php', 'webhook.php', '.env.example', 'README.md'],
  },
];

export default function DocsClient() {
  const { branding, resolvedOrigin } = useBranding();
  const [activeTab, setActiveTab] = useState<DocsTab>('curl');
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  const baseUrl = useMemo(
    () => (resolvedOrigin || 'https://payment.jahid.host').replace(/\/+$/, ''),
    [resolvedOrigin]
  );

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { authenticated?: boolean } | null) => {
        if (active && json?.authenticated) {
          setIsAuthenticated(true);
        }
      })
      .catch(() => {
        // Public docs page stays accessible if session check fails
      });
    return () => {
      active = false;
    };
  }, []);

  const snippets = useMemo(() => {
    return {
      curl: {
        title: 'Create Hosted Checkout & Verify TrxID via cURL',
        subtitle:
          'Pass your merchant X-API-Key header. Requires an active 30-day merchant subscription.',
        code: `# 1. Create a hosted checkout invoice
curl -X POST "${baseUrl}/api/v1/payment/create" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: tp_live_your_api_key" \\
  -d '{
    "amount_bdt": 1500,
    "provider": "bkash",
    "customer_name": "Tanvir Ahmed",
    "customer_phone": "01712345678",
    "source_site": "MyStore",
    "redirect_url": "https://yourstore.com/order/success",
    "metadata": { "order_id": "ORD-1024" }
  }'

# Response (201 Created):
# {
#   "ok": true,
#   "invoice_id": "inv_9a82b4c1d0",
#   "track_id": "TP-2026-4810",
#   "checkout_url": "${baseUrl}/pay/inv_9a82b4c1d0",
#   "status": "pending"
# }

# 2. Verify a customer TrxID server-to-server (optional if using hosted checkout)
curl -X POST "${baseUrl}/api/v1/payment/verify" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: tp_live_your_api_key" \\
  -d '{
    "invoice_id": "inv_9a82b4c1d0",
    "trx_id": "BK9X4T2M1A",
    "provider": "bkash",
    "amount_bdt": 1500
  }'`,
      },
      nodejs: {
        title: 'Node.js / Next.js App Router Integration',
        subtitle:
          'Keep TAKAPULSE_API_KEY and TAKAPULSE_WEBHOOK_SECRET on the server only—never expose them in browser bundles.',
        code: `// lib/takapulse.ts
import crypto from 'node:crypto';

const BASE_URL = process.env.TAKAPULSE_BASE_URL || '${baseUrl}';
const API_KEY = process.env.TAKAPULSE_API_KEY!;

export async function createCheckoutInvoice(order: {
  orderId: string;
  amountBdt: number;
  customerName: string;
  provider?: 'bkash' | 'nagad' | 'rocket';
}) {
  const res = await fetch(\`\${BASE_URL}/api/v1/payment/create\`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': API_KEY,
    },
    body: JSON.stringify({
      amount_bdt: order.amountBdt,
      provider: order.provider ?? 'bkash',
      customer_name: order.customerName,
      redirect_url: 'https://yourstore.com/orders/' + order.orderId,
      metadata: { order_id: order.orderId },
    }),
  });

  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Failed to create TakaPulse invoice');
  }
  // Redirect customer to data.checkout_url
  return data;
}

// app/api/webhooks/takapulse/route.ts
export async function POST(req: Request) {
  const rawBody = await req.text();
  const sigHeader = req.headers.get('x-takapulse-signature') || '';
  const secret = process.env.TAKAPULSE_WEBHOOK_SECRET || '';

  const parts = Object.fromEntries(
    sigHeader.split(',').map((item) => item.trim().split('='))
  );
  const ts = Number(parts.t);
  if (!Number.isFinite(ts) || Math.abs(Math.floor(Date.now() / 1000) - ts) > 300) {
    return Response.json({ ok: false, error: 'Stale signature' }, { status: 401 });
  }

  const expected = crypto
    .createHmac('sha256', secret)
    .update(\`\${ts}.\${rawBody}\`)
    .digest('hex');

  const valid =
    typeof parts.v1 === 'string' &&
    parts.v1.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(parts.v1), Buffer.from(expected));

  if (!valid) {
    return Response.json({ ok: false, error: 'Invalid signature' }, { status: 401 });
  }

  const payload = JSON.parse(rawBody);
  if (payload.event === 'payment.verified') {
    // Mark order paid idempotently using payload.invoice_id / payload.trx_id
  }
  return Response.json({ ok: true });
}`,
      },
      python: {
        title: 'Python (requests & aiohttp)',
        subtitle:
          'Works cleanly with Django, Flask, FastAPI, or async Telegram bots.',
        code: `# --- Sync example with requests ---
import os, requests

BASE_URL = os.getenv("TAKAPULSE_BASE_URL", "${baseUrl}")
API_KEY = os.environ["TAKAPULSE_API_KEY"]

resp = requests.post(
    f"{BASE_URL}/api/v1/payment/create",
    headers={"X-API-Key": API_KEY, "Content-Type": "application/json"},
    json={
        "amount_bdt": 1500,
        "provider": "bkash",
        "customer_name": "Tanvir Ahmed",
        "redirect_url": "https://yourstore.com/success",
        "metadata": {"order_id": "ORD-1024"},
    },
    timeout=15,
)
resp.raise_for_status()
invoice = resp.json()
print("Checkout URL:", invoice["checkout_url"])


# --- Async example with aiohttp ---
import aiohttp

async def create_invoice_async(amount_bdt: float, customer_name: str):
    async with aiohttp.ClientSession() as session:
        async with session.post(
            f"{BASE_URL}/api/v1/payment/create",
            headers={"X-API-Key": API_KEY, "Content-Type": "application/json"},
            json={
                "amount_bdt": amount_bdt,
                "provider": "nagad",
                "customer_name": customer_name,
            },
            timeout=aiohttp.ClientTimeout(total=15),
        ) as r:
            data = await r.json()
            if r.status >= 400 or not data.get("ok"):
                raise RuntimeError(data.get("error", f"HTTP {r.status}"))
            return data`,
      },
      php: {
        title: 'PHP 8+ (Zero-Dependency cURL + Webhook Handler)',
        subtitle:
          'Compatible with plain PHP, Laravel, CodeIgniter, and custom WordPress/WooCommerce plugins.',
        code: `<?php
// create_payment.php
$baseUrl = '${baseUrl}';
$apiKey  = getenv('TAKAPULSE_API_KEY');

$ch = curl_init($baseUrl . '/api/v1/payment/create');
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 15,
    CURLOPT_HTTPHEADER => [
        'Content-Type: application/json',
        'X-API-Key: ' . $apiKey,
    ],
    CURLOPT_POSTFIELDS => json_encode([
        'amount_bdt' => 1500,
        'provider' => 'bkash',
        'customer_name' => 'Tanvir Ahmed',
        'redirect_url' => 'https://yourstore.com/success',
        'metadata' => ['order_id' => 'ORD-1024'],
    ]),
]);

$res = json_decode(curl_exec($ch) ?: '{}', true);
curl_close($ch);

if (!empty($res['ok']) && !empty($res['checkout_url'])) {
    header('Location: ' . $res['checkout_url']);
    exit;
}

// webhook.php — verify X-TakaPulse-Signature
$rawBody = file_get_contents('php://input') ?: '';
$header  = $_SERVER['HTTP_X_TAKAPULSE_SIGNATURE'] ?? '';
$secret  = getenv('TAKAPULSE_WEBHOOK_SECRET') ?: '';

$parts = [];
foreach (explode(',', $header) as $seg) {
    $kv = explode('=', trim($seg), 2);
    if (count($kv) === 2) $parts[$kv[0]] = $kv[1];
}

$ts = isset($parts['t']) ? (int)$parts['t'] : 0;
$expected = hash_hmac('sha256', $ts . '.' . $rawBody, $secret);
if (abs(time() - $ts) > 300 || !hash_equals($expected, $parts['v1'] ?? '')) {
    http_response_code(401);
    exit('Invalid signature');
}

$event = json_decode($rawBody, true);
http_response_code(200);
echo json_encode(['ok' => true]);`,
      },
      webhooks: {
        title: 'Webhook Verification Specification (HMAC-SHA256)',
        subtitle:
          'Every payment.verified delivery is signed with your private webhook secret using timestamped HMAC-SHA256.',
        code: `Header Name:
  X-TakaPulse-Signature: t=1770000000,v1=9f4a...64_hex_chars

Signing String:
  "\${timestamp}.\${raw_request_body}"

Algorithm:
  HMAC-SHA256(key = webhook_secret, message = "\${t}.\${rawBody}") -> lowercase hex

Example Webhook Payload:
{
  "event": "payment.verified",
  "invoice_id": "inv_9a82b4c1d0",
  "track_id": "TP-2026-4810",
  "source_site": "MyStore",
  "provider": "bkash",
  "trx_id": "BK9X4T2M1A",
  "amount_bdt": 1500,
  "verified_at": "2026-04-12T10:15:30.000Z"
}

Security Checklist:
1. Always compute the HMAC over the exact raw request body string (before JSON parsing).
2. Reject requests where |now_unix - t| > 300 seconds to prevent replay attacks.
3. Compare v1 with a constant-time function (timingSafeEqual / hmac.compare_digest / hash_equals).
4. Make order fulfillment idempotent on invoice_id / trx_id in case a delivery is retried.`,
      },
    };
  }, [baseUrl]);

  const activeSnippet = snippets[activeTab];

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      {/* Mobile-Safe Sticky Navbar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#09090b]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:h-16 sm:px-6 lg:px-8">
          <Link href="/" className="flex min-w-0 max-w-[148px] sm:max-w-none items-center gap-2">
            <BrandMark size="md" showText />
          </Link>

          <nav aria-label="Documentation navigation" className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <Link
              href="/"
              className="hidden sm:inline-flex min-h-[38px] items-center rounded-xl px-3 text-xs font-medium text-zinc-300 hover:bg-white/[0.06] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Home
            </Link>
            <Link
              href="/pay/inv_demo_bkash_01"
              className="hidden md:inline-flex min-h-[38px] items-center rounded-xl px-3 text-xs font-medium text-zinc-300 hover:bg-white/[0.06] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Checkout Demo
            </Link>
            {isAuthenticated ? (
              <Link
                href="/dashboard"
                className="inline-flex min-h-[36px] sm:min-h-[40px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-3 sm:px-4 text-[11px] sm:text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 hover:brightness-110 transition-[filter,transform] active:scale-[0.98] whitespace-nowrap shrink-0"
              >
                <span>Dashboard</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login?next=/dashboard"
                  className="inline-flex min-h-[36px] sm:min-h-[40px] items-center rounded-xl border border-white/10 bg-white/[0.04] px-2.5 sm:px-3.5 text-[11px] sm:text-xs font-semibold text-zinc-200 hover:bg-white/[0.08] transition-colors whitespace-nowrap shrink-0"
                >
                  Sign In
                </Link>
                <Link
                  href="/signup?next=/dashboard"
                  className="inline-flex min-h-[36px] sm:min-h-[40px] items-center gap-1 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-2.5 sm:px-4 text-[11px] sm:text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 hover:brightness-110 transition-[filter,transform] active:scale-[0.98] whitespace-nowrap shrink-0"
                >
                  <span>Get Started</span>
                  <ArrowRight className="h-3.5 w-3.5 hidden sm:inline" aria-hidden="true" />
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8 space-y-12">
        {/* Hero / Quickstart Header */}
        <section className="space-y-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-300">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            <span>Developer Integration Guide</span>
          </div>
          <div className="max-w-3xl">
            <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Integrate {branding.site_name} in minutes
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-zinc-400 sm:text-base">
              Accept automated bKash, Nagad, and Rocket TrxID payments across unlimited websites with one REST API, signed HMAC-SHA256 webhooks, and ready-to-drop starter bundles.
            </p>
          </div>

          {/* Live Base URL + Auth Summary */}
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                  <Terminal className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
                  <span>API Base URL</span>
                </span>
                <CopyButton value={baseUrl} label="Copy" toastText="API Base URL copied" />
              </div>
              <p className="mt-2 truncate font-mono text-xs font-semibold text-indigo-300">
                {baseUrl}
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                <KeyRound className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                <span>Authentication Header</span>
              </span>
              <p className="mt-2 font-mono text-xs text-zinc-200">
                X-API-Key: tp_live_••••••••
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                Issued per website inside your Merchant Dashboard.
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                <Lock className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                <span>30-Day Active Plan Required</span>
              </span>
              <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                Live checkout creation, verification, and SMS sync require an active 30-day plan (expired plans return HTTP <span className="font-mono text-amber-300">402</span>).
              </p>
            </div>
          </div>
        </section>

        {/* Core Endpoints Table */}
        <ScrollReveal>
          <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
            <div className="border-b border-white/10 px-5 py-4">
              <h2 className="font-display text-base font-bold text-white">Core API Endpoints</h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                All endpoints accept and return <span className="font-mono text-zinc-200">application/json</span> over HTTPS.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 bg-white/[0.03] text-zinc-400">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Method &amp; Path</th>
                    <th className="px-5 py-3 font-semibold">Auth Header</th>
                    <th className="px-5 py-3 font-semibold">Purpose</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  <tr>
                    <td className="px-5 py-3.5 font-mono font-semibold text-indigo-300 whitespace-nowrap">
                      POST /api/v1/payment/create
                    </td>
                    <td className="px-5 py-3.5 font-mono text-zinc-300 whitespace-nowrap">X-API-Key</td>
                    <td className="px-5 py-3.5 text-zinc-400">
                      Creates an invoice and returns a hosted <span className="font-mono text-zinc-200">checkout_url</span>.
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3.5 font-mono font-semibold text-indigo-300 whitespace-nowrap">
                      POST /api/v1/payment/verify
                    </td>
                    <td className="px-5 py-3.5 font-mono text-zinc-300 whitespace-nowrap">X-API-Key</td>
                    <td className="px-5 py-3.5 text-zinc-400">
                      Atomically matches a customer TrxID against incoming Android SMS logs.
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3.5 font-mono font-semibold text-indigo-300 whitespace-nowrap">
                      POST /api/v2/payment/verify/bep20
                    </td>
                    <td className="px-5 py-3.5 font-mono text-zinc-300 whitespace-nowrap">X-API-Key</td>
                    <td className="px-5 py-3.5 text-zinc-400">
                      Verifies a USDT (BEP20) transaction hash on BNB Smart Chain.
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3.5 font-mono font-semibold text-emerald-300 whitespace-nowrap">
                      POST /api/webhook/sms
                    </td>
                    <td className="px-5 py-3.5 font-mono text-zinc-300 whitespace-nowrap">X-Device-Token</td>
                    <td className="px-5 py-3.5 text-zinc-400">
                      Ingests live bKash, Nagad, and Rocket SMS from your paired Android SMS Radar app.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </ScrollReveal>

        {/* Copy-Paste Integration Code Examples */}
        <ScrollReveal delayMs={40}>
          <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
            <div className="flex flex-col gap-3 border-b border-white/10 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Code2 className="h-4 w-4 text-indigo-400 shrink-0" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-white">
                  Copy-Paste Integration Examples
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-black/40 p-1">
                {CODE_TABS.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`min-h-[32px] rounded-lg px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/30'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white">{activeSnippet.title}</h3>
                  <p className="mt-0.5 text-xs text-zinc-400">{activeSnippet.subtitle}</p>
                </div>
                <CopyButton
                  value={activeSnippet.code}
                  label="Copy Code"
                  toastText={`${activeSnippet.title} copied`}
                  size="md"
                />
              </div>

              <pre className="mt-4 overflow-x-auto rounded-xl border border-white/10 bg-[#05060a] p-4 font-mono text-xs leading-relaxed text-zinc-200">
                <code>{activeSnippet.code}</code>
              </pre>
            </div>
          </section>
        </ScrollReveal>

        {/* Downloadable Ready-to-Use ZIP Starter Kits */}
        <ScrollReveal delayMs={60}>
          <section className="space-y-4">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                  <FileArchive className="h-4 w-4" aria-hidden="true" />
                  <span>Ready-to-Use Integration Bundles</span>
                </div>
                <h2 className="mt-1 font-display text-xl font-bold text-white">
                  Download Plug-and-Play Starter ZIPs
                </h2>
                <p className="mt-1 text-xs text-zinc-400 sm:text-sm">
                  Unzip into your project, add your <span className="font-mono text-zinc-200">TAKAPULSE_API_KEY</span> and <span className="font-mono text-zinc-200">TAKAPULSE_WEBHOOK_SECRET</span>, and start accepting payments immediately.
                </p>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {STARTER_BUNDLES.map((bundle) => (
                <div
                  key={bundle.id}
                  className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-5 transition-colors hover:border-indigo-500/40"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-display text-sm font-bold text-white">
                        {bundle.title}
                      </h3>
                      <span className="font-mono text-[11px] font-semibold text-indigo-300 shrink-0">
                        {bundle.badge}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                      {bundle.description}
                    </p>
                    <div className="mt-3 rounded-xl border border-white/[0.07] bg-black/30 p-3">
                      <p className="text-[11px] font-semibold text-zinc-400">Included files:</p>
                      <ul className="mt-1.5 space-y-1 font-mono text-[11px] text-zinc-300">
                        {bundle.files.map((file) => (
                          <li key={file} className="truncate">
                            · {file}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/10 pt-3.5">
                    <span className="truncate font-mono text-[11px] text-zinc-500">
                      {bundle.filename}
                    </span>
                    <a
                      href={bundle.href}
                      download={bundle.filename}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-3.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 hover:brightness-110 active:scale-[0.98] transition-[filter,transform] whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Download ZIP</span>
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </ScrollReveal>

        {/* Webhook & Security Footnote */}
        <section className="rounded-2xl border border-indigo-500/20 bg-indigo-500/[0.06] p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300">
                <Webhook className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display text-sm font-bold text-white">
                  Ready to connect your first storefront?
                </h3>
                <p className="mt-0.5 text-xs text-zinc-300">
                  Create your merchant account, activate your 30-day plan, and issue your live <span className="font-mono">X-API-Key</span> from the dashboard.
                </p>
              </div>
            </div>

            <Link
              href={isAuthenticated ? '/dashboard' : '/signup?next=/dashboard'}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-white px-4 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>{isAuthenticated ? 'Open Merchant Dashboard' : 'Create Merchant Account'}</span>
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
