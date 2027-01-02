'use client';

import {
  ArrowRight,
  CheckCircle2,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
  Terminal,
  Zap,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import AnimatedCounter from './AnimatedCounter';
import { BrandMark, useBranding } from './BrandingProvider';
import CopyButton from './CopyButton';
import PageTransition from './PageTransition';
import ScrollReveal from './ScrollReveal';
import { formatBdt, PROVIDER_META } from '@/lib/sms-parser';
import type { PaymentProvider } from '@/lib/types';

const PROVIDERS: PaymentProvider[] = ['bkash', 'nagad', 'rocket'];

export default function LandingClient() {
  const router = useRouter();
  const { branding, resolvedOrigin } = useBranding();
  const [provider, setProvider] = useState<PaymentProvider>('bkash');
  const [amount, setAmount] = useState('1250');
  const [customerName, setCustomerName] = useState('Sadia Islam');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [activeApiTab, setActiveApiTab] = useState<'create' | 'verify' | 'sms'>('create');
  const [scrolled, setScrolled] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { authenticated?: boolean } | null) => {
        if (json?.authenticated) {
          setIsAuthenticated(true);
        }
      })
      .catch(() => {
        // Ignore transient auth probe errors on public landing page
      });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let ticking = false;
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(() => {
          setScrolled(window.scrollY > 18);
          ticking = false;
        });
      }
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  async function handleLaunchCheckout(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    const parsedAmount = Number.parseFloat(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter a valid BDT amount greater than 0.');
      return;
    }
    setCreating(true);
    try {
      const res = await fetch('/api/public/demo-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          amount_bdt: parsedAmount,
          customer_name: customerName.trim() || 'Walk-in Customer',
          expires_in_minutes: 30,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Could not create invoice.');
        return;
      }
      router.push(data.checkout_path);
    } catch {
      setError('Network error while creating checkout invoice.');
    } finally {
      setCreating(false);
    }
  }

  const apiBaseUrl = resolvedOrigin || '';

  const apiSnippets: Record<'create' | 'verify' | 'sms', string> = {
    create: `curl -X POST ${apiBaseUrl}/api/v1/payment/create \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: tp_live_bgsm_your_site_key" \\
  -d '{
    "amount_bdt": 1250,
    "provider": "bkash",
    "customer_name": "Sadia Islam",
    "expires_in_minutes": 30
  }'`,
    verify: `curl -X POST ${apiBaseUrl}/api/v1/payment/verify \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: tp_live_bgsm_your_site_key" \\
  -d '{
    "track_id": "TRK-2026-8841",
    "provider": "bkash",
    "amount_bdt": 1250,
    "trx_id": "BKA9X2M7Q1"
  }'`,
    sms: `curl -X POST ${apiBaseUrl}/api/webhook/sms \\
  -H "Content-Type: application/json" \\
  -H "X-Device-Token: tp_dev_redm_shared_device_token" \\
  -d '{
    "sender_address": "bKash",
    "body": "You have received Tk 1,250.00 from 01715442211. TrxID BKA9X2M7Q1"
  }'`,
  };

  const activeMeta = PROVIDER_META[provider];

  const featureCards = [
    {
      icon: Globe,
      iconTone: 'bg-indigo-500/15 text-indigo-300 ring-indigo-500/30',
      badge: 'Popular',
      badgeTone: 'bg-indigo-500/15 text-indigo-300 ring-indigo-500/30',
      title: 'Multi-Website Keys, Single Phone',
      description:
        'Issue dedicated X-API-Key credentials for BoostGrid, PassDesk, TeleSync Cloud, and Auto Web Delivery—all sharing one Android forwarder with zero duplicate records.',
    },
    {
      icon: ShieldCheck,
      iconTone: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
      badge: 'Verified',
      badgeTone: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
      title: 'Protected Single-Use Verification',
      description:
        'Every TrxID is matched and locked on first use with automatic cooldown throttling against repeated invalid guesses—protecting every order in real time.',
    },
    {
      icon: Smartphone,
      iconTone: 'bg-violet-500/15 text-violet-300 ring-violet-500/30',
      badge: 'Instant',
      badgeTone: 'bg-violet-500/15 text-violet-300 ring-violet-500/30',
      title: 'Auto-Parsed bKash, Nagad & Rocket',
      description:
        'Instantly extracts TrxID, exact BDT amount, and sender number from bKash, Nagad, and Rocket SMS confirmations with signed webhook callbacks.',
    },
  ];

  return (
    <div className="min-h-screen bg-[#09090b] bg-[radial-gradient(ellipse_at_top,_rgba(99,102,241,0.16),_transparent_52%)] text-zinc-100">
      {/* Smart Sticky 3-Zone Top Bar */}
      <header
        className={`sticky top-0 z-30 border-b transition-[background-color,box-shadow,border-color] duration-200 ${
          scrolled
            ? 'border-white/10 bg-[#09090b]/92 backdrop-blur-xl shadow-[0_8px_30px_-16px_rgba(0,0,0,0.85)]'
            : 'border-white/[0.06] bg-[#09090b]/75 backdrop-blur-md'
        }`}
      >
        <div
          className={`mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 transition-[padding] duration-200 sm:gap-6 sm:px-6 ${
            scrolled ? 'py-2' : 'py-2.5 sm:py-3'
          }`}
        >
          <Link
            href="/"
            className="min-w-0 max-w-[148px] shrink sm:max-w-none sm:shrink-0 whitespace-nowrap"
          >
            <BrandMark
              size="md"
              showText
              textClassName="font-display text-base sm:text-lg font-bold tracking-tight text-white truncate"
            />
          </Link>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-400">
            <Link href="/docs" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              API Docs
            </Link>
            <Link href="/pay/inv_demo_bkash_01" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Checkout Demo
            </Link>
            <Link href="/v" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Releases
            </Link>
            {isAuthenticated ? (
              <Link href="/dashboard" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
                Dashboard
              </Link>
            ) : null}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!isAuthenticated ? (
              <Link
                href="/login?next=/dashboard"
                className="inline-flex min-h-[36px] sm:min-h-[38px] items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-[11px] sm:text-xs font-semibold text-zinc-200 transition-colors hover:border-indigo-400/40 hover:bg-indigo-500/10 hover:text-indigo-200 whitespace-nowrap shrink-0"
              >
                Sign In
              </Link>
            ) : null}
            <Link
              href={isAuthenticated ? '/dashboard' : '/signup?next=/dashboard'}
              className="inline-flex min-h-[36px] sm:min-h-[38px] items-center justify-center gap-1 sm:gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-2.5 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition-[transform,box-shadow,filter] duration-150 hover:brightness-110 active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090b]"
            >
              <span className="sm:hidden">{isAuthenticated ? 'Dashboard' : 'Get Started'}</span>
              <span className="hidden sm:inline">{isAuthenticated ? 'Open Dashboard' : 'Get Started'}</span>
              <ArrowRight className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <PageTransition>
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
          {/* Hero Split: Clean Hero Card + Compact Live Checkout Preview Card */}
          <section className="grid gap-6 lg:grid-cols-12 lg:items-stretch">
            <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-sm shadow-[0_20px_50px_-24px_rgba(0,0,0,0.9)] sm:p-8 lg:col-span-7">
              <div>
                <p className="text-xs font-semibold tracking-wide text-indigo-300">
                  bKash · Nagad · Rocket Personal Send Money Auto-Verifier
                </p>
                <h1 className="mt-4 max-w-xl font-display text-3xl font-bold tracking-tight text-white text-balance sm:text-[42px] sm:leading-[1.1]">
                  One Android SIM. Instant TrxID checkout for every store.
                </h1>
                <p className="mt-3.5 max-w-lg text-sm leading-relaxed text-zinc-400 sm:text-base">
                  Connect one Android SMS Forwarder and issue separate API keys for BoostGrid, PassDesk, TeleSync Cloud, and Auto Web Delivery—with protected single-use TrxID verification and zero gateway commission.
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <Link
                    href={isAuthenticated ? '/dashboard' : '/login?next=/dashboard'}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition-[transform,box-shadow,filter] duration-150 hover:brightness-110 active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090b]"
                  >
                    <span>{isAuthenticated ? 'Open Merchant Panel' : 'Get Started — Sign In'}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/pay/inv_demo_bkash_01"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-zinc-200 transition-[background-color,border-color,transform] duration-150 hover:border-indigo-400/40 hover:bg-indigo-500/10 hover:text-white active:scale-[0.98] whitespace-nowrap shrink-0"
                  >
                    <span>Try Hosted Checkout</span>
                  </Link>
                  <Link
                    href="/docs"
                    className="inline-flex min-h-[44px] items-center justify-center px-2.5 py-2 text-sm font-medium text-zinc-400 hover:text-indigo-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    API Docs &amp; Kits
                  </Link>
                </div>
              </div>

              <div className="mt-8 grid grid-cols-3 gap-4 border-t border-white/10 pt-5">
                <div>
                  <p className="font-mono text-lg font-bold text-white tabular-nums sm:text-xl">
                    <AnimatedCounter value={120} prefix="<" suffix="ms" />
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-400">Instant TrxID match</p>
                </div>
                <div>
                  <p className="font-mono text-lg font-bold text-emerald-400 tabular-nums sm:text-xl">
                    <AnimatedCounter value={1} suffix=" SIM" />
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-400">Multi-site zero dupes</p>
                </div>
                <div>
                  <p className="font-mono text-lg font-bold text-indigo-300 tabular-nums sm:text-xl">
                    <AnimatedCounter value={0} suffix="% Fee" />
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-400">Personal Send Money</p>
                </div>
              </div>
            </div>

            {/* Compact Live Checkout Preview Card */}
            <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-white/10 bg-[#0f111a]/90 backdrop-blur-sm shadow-[0_24px_60px_-24px_rgba(0,0,0,0.95)] lg:col-span-5">
              <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-gradient-to-r from-white/[0.03] via-transparent to-indigo-500/10 px-5 py-3.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <BrandMark size="md" showText={false} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-sm font-bold text-white truncate">
                        Live Checkout Preview
                      </h2>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30 whitespace-nowrap shrink-0">
                        <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        </span>
                        <span>Live</span>
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400">Launch a real hosted payment page</p>
                  </div>
                </div>
                <span className="font-mono text-sm font-bold text-indigo-300 tabular-nums shrink-0">
                  {formatBdt(Number.parseFloat(amount) || 0)}
                </span>
              </div>

              <form onSubmit={handleLaunchCheckout} className="flex flex-1 flex-col justify-between p-5 space-y-4">
                <div className="space-y-3.5">
                  {/* Branded Wallet Selector */}
                  <div className="grid grid-cols-3 gap-2">
                    {PROVIDERS.map((p) => {
                      const meta = PROVIDER_META[p];
                      const active = provider === p;
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setProvider(p)}
                          className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-[border-color,background-color,box-shadow,transform] duration-150 active:scale-[0.97] whitespace-nowrap ${
                            active
                              ? `${meta.ringClass} shadow-sm`
                              : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/20 hover:text-white'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: meta.brandHex }}
                          />
                          <span>{meta.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="quick-amount" className="block text-xs font-medium text-zinc-300">
                        Amount (BDT)
                      </label>
                      <input
                        id="quick-amount"
                        type="number"
                        step="0.01"
                        min="1"
                        required
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className="mt-1 block w-full min-h-[42px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-sm font-semibold text-white tabular-nums focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                      />
                    </div>
                    <div>
                      <label htmlFor="quick-customer" className="block text-xs font-medium text-zinc-300">
                        Customer
                      </label>
                      <input
                        id="quick-customer"
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Name"
                        className="mt-1 block w-full min-h-[42px] rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                      />
                    </div>
                  </div>

                  <div className={`rounded-xl border bg-gradient-to-br px-3.5 py-2.5 text-xs ${activeMeta.cardGradient}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-semibold ${activeMeta.accentText}`}>{activeMeta.label}</span>
                      <span className="font-mono text-[11px] text-zinc-400">Dial {activeMeta.ussd}</span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <p className="text-[11px] text-zinc-400 truncate">
                        Demo:{' '}
                        <Link href="/pay/inv_demo_bkash_01" className="font-mono font-semibold text-indigo-300 hover:underline">
                          inv_demo_bkash_01
                        </Link>{' '}
                        · <span className="font-mono font-bold text-white">BKA9X2M7Q1</span>
                      </p>
                      <CopyButton
                        value="BKA9X2M7Q1"
                        label="TrxID"
                        toastText="Demo TrxID BKA9X2M7Q1 copied"
                        className="min-h-[28px] px-2 py-0.5 text-[11px]"
                      />
                    </div>
                  </div>

                  {error ? (
                    <p role="alert" className="text-xs font-medium text-rose-400">
                      {error}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2.5">
                  <button
                    type="submit"
                    disabled={creating}
                    className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition-[transform,filter,box-shadow] duration-150 hover:brightness-110 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
                  >
                    {creating ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Zap className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{creating ? 'Generating Checkout...' : `Launch ${activeMeta.shortLabel} Checkout`}</span>
                    {!creating ? <ArrowRight className="h-4 w-4" aria-hidden="true" /> : null}
                  </button>
                  <p className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-400">
                    <Lock className="h-3 w-3 text-emerald-400 shrink-0" aria-hidden="true" />
                    <span>Single-Use TrxID Protected · Ultra-Fast Global Hosting</span>
                  </p>
                </div>
              </form>
            </div>
          </section>

          {/* 3 Upgraded Feature Cards with Staggered Bidirectional Scroll Reveal */}
          <section className="mt-10 grid gap-5 md:grid-cols-3">
            {featureCards.map((card, idx) => {
              const Icon = card.icon;
              return (
                <ScrollReveal key={card.title} delayMs={idx * 60} className="h-full">
                  <div className="flex h-full flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-sm shadow-[0_14px_36px_-22px_rgba(0,0,0,0.85)] transition-[transform,box-shadow,border-color,background-color] duration-200 hover:-translate-y-0.5 hover:border-indigo-500/40 hover:bg-white/[0.045]">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className={`flex h-10 w-10 items-center justify-center rounded-xl ring-1 ${card.iconTone}`}
                        >
                          <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                        </div>
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 whitespace-nowrap shrink-0 ${card.badgeTone}`}
                        >
                          {card.badge}
                        </span>
                      </div>
                      <h3 className="mt-4 font-display text-sm font-bold text-white">
                        {card.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                        {card.description}
                      </p>
                    </div>
                  </div>
                </ScrollReveal>
              );
            })}
          </section>

          {/* Tabbed Public API Docs */}
          <ScrollReveal delayMs={40}>
            <section
              id="api-reference"
              className="mt-10 rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-sm shadow-[0_16px_40px_-24px_rgba(0,0,0,0.85)] sm:p-6"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-lg font-bold text-white">
                      Developer API &amp; Webhook Reference
                    </h2>
                    <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30 whitespace-nowrap shrink-0">
                      Verified
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    Integrate any storefront or SaaS billing backend in under five minutes.
                  </p>
                </div>
                <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/40 p-1 self-start sm:self-auto">
                  {(
                    [
                      ['create', 'Create Invoice'],
                      ['verify', 'Verify TrxID'],
                      ['sms', 'SMS Webhook'],
                    ] as const
                  ).map(([tabId, label]) => (
                    <button
                      key={tabId}
                      type="button"
                      onClick={() => setActiveApiTab(tabId)}
                      className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 ${
                        activeApiTab === tabId
                          ? 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/30'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4 overflow-hidden rounded-xl border border-white/10 bg-[#05060a] text-zinc-100 shadow-inner">
                <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-white/[0.02] px-4 py-2.5">
                  <div className="flex min-w-0 items-center gap-2 font-mono text-xs text-zinc-300">
                    <Terminal className="h-3.5 w-3.5 shrink-0 text-indigo-400" aria-hidden="true" />
                    <span className="truncate">
                      {activeApiTab === 'create'
                        ? 'POST /api/v1/payment/create'
                        : activeApiTab === 'verify'
                          ? 'POST /api/v1/payment/verify'
                          : 'POST /api/webhook/sms'}
                    </span>
                  </div>
                  <CopyButton
                    value={apiSnippets[activeApiTab]}
                    label="Copy cURL"
                    toastText="cURL snippet copied to clipboard"
                  />
                </div>
                <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-zinc-200">
                  <code>{apiSnippets[activeApiTab]}</code>
                </pre>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-indigo-400 shrink-0" aria-hidden="true" />
                  Enterprise-Grade Key &amp; Device Security
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                  Signed Webhook Delivery &amp; 1-Click Retry
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                  Dedicated Private Workspace · 24/7 Cloud Uptime
                </span>
              </div>
            </section>
          </ScrollReveal>
        </main>
      </PageTransition>

      <footer className="border-t border-white/10 bg-[#09090b]">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-5 text-xs text-zinc-400 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark size="sm" showText={false} />
            <p className="font-medium text-zinc-200 truncate">
              {branding.site_name}
              {branding.site_tagline ? ` · ${branding.site_tagline}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/docs" className="hover:text-white transition-colors">
              API Docs &amp; Starter Kits
            </Link>
            <Link href="/login?next=/dashboard" className="hover:text-white transition-colors">
              Sign In
            </Link>
            <Link href="/signup?next=/dashboard" className="hover:text-white transition-colors">
              Get Started
            </Link>
            <Link href="/pay/inv_demo_bkash_01" className="hover:text-white transition-colors">
              Hosted Checkout
            </Link>
            <Link href="/v" className="hover:text-white transition-colors">
              Releases
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
