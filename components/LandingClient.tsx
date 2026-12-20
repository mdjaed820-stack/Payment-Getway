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
      iconTone: 'bg-indigo-50 text-indigo-600 ring-indigo-200/70',
      badge: 'Popular',
      badgeTone: 'bg-indigo-50 text-indigo-700 ring-indigo-200/70',
      title: 'Multi-Website Keys, Single Phone',
      description:
        'Issue dedicated X-API-Key credentials for BoostGrid, PassDesk, TeleSync Cloud, and Auto Web Delivery—all sharing one Android forwarder with zero duplicate records.',
    },
    {
      icon: ShieldCheck,
      iconTone: 'bg-emerald-50 text-emerald-600 ring-emerald-200/70',
      badge: 'Verified',
      badgeTone: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70',
      title: 'Protected Single-Use Verification',
      description:
        'Every TrxID is matched and locked on first use with automatic cooldown throttling against repeated invalid guesses—protecting every order in real time.',
    },
    {
      icon: Smartphone,
      iconTone: 'bg-violet-50 text-violet-600 ring-violet-200/70',
      badge: 'Instant',
      badgeTone: 'bg-violet-50 text-violet-700 ring-violet-200/70',
      title: 'Auto-Parsed bKash, Nagad & Rocket',
      description:
        'Instantly extracts TrxID, exact BDT amount, and sender number from bKash, Nagad, and Rocket SMS confirmations with signed webhook callbacks.',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 bg-[radial-gradient(ellipse_at_top,_rgba(79,70,229,0.08),_transparent_54%)] text-slate-900">
      {/* Smart Sticky 3-Zone Top Bar */}
      <header
        className={`sticky top-0 z-30 border-b transition-[background-color,box-shadow,border-color] duration-200 ${
          scrolled
            ? 'border-slate-200/90 bg-white/92 backdrop-blur-lg shadow-[0_2px_16px_-6px_rgba(15,23,42,0.10)]'
            : 'border-slate-200/70 bg-white/80 backdrop-blur-md'
        }`}
      >
        <div
          className={`mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 transition-[padding] duration-200 sm:px-6 ${
            scrolled ? 'py-2' : 'py-3'
          }`}
        >
          <Link
            href="/"
            className="whitespace-nowrap shrink-0"
          >
            <BrandMark
              size="md"
              showText
              textClassName="font-display text-lg font-bold tracking-tight text-slate-900 truncate"
            />
          </Link>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <Link href="/dashboard" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Dashboard
            </Link>
            <Link href="/pay/inv_demo_bkash_01" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Checkout Demo
            </Link>
            <Link href="/admin" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Admin
            </Link>
            <a href="#api-reference" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              API Docs
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/login"
              className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-indigo-200 hover:bg-indigo-50/40 hover:text-indigo-700 whitespace-nowrap shrink-0"
            >
              Sign In
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-600/20 transition-[transform,box-shadow,filter] duration-150 hover:brightness-105 active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              <span>Open Dashboard</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <PageTransition>
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
          {/* Hero Split: Clean Hero Card + Compact Live Checkout Preview Card */}
          <section className="grid gap-6 lg:grid-cols-12 lg:items-stretch">
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-6 ring-1 ring-inset ring-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-16px_rgba(79,70,229,0.14)] sm:p-8 lg:col-span-7">
              <div>
                <p className="text-xs font-semibold text-indigo-700">
                  bKash · Nagad · Rocket Personal Send Money Auto-Verifier
                </p>
                <h1 className="mt-3 max-w-xl font-display text-3xl font-bold tracking-tight text-slate-900 text-balance sm:text-[42px] sm:leading-[1.1]">
                  One Android SIM. Instant TrxID checkout for every store.
                </h1>
                <p className="mt-3.5 max-w-lg text-sm leading-relaxed text-slate-600 sm:text-base">
                  Connect one Android SMS Forwarder and issue separate API keys for BoostGrid, PassDesk, TeleSync Cloud, and Auto Web Delivery—with protected single-use TrxID verification and zero gateway commission.
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <Link
                    href="/dashboard"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition-[transform,box-shadow,filter] duration-150 hover:brightness-105 active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                  >
                    <span>Open Merchant Panel</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/pay/inv_demo_bkash_01"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300/90 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-xs transition-[background-color,border-color,transform] duration-150 hover:border-indigo-300 hover:bg-indigo-50/40 active:scale-[0.98] whitespace-nowrap shrink-0"
                  >
                    <span>Try Hosted Checkout</span>
                  </Link>
                  <Link
                    href="/admin"
                    className="inline-flex min-h-[44px] items-center justify-center px-2.5 py-2 text-sm font-medium text-slate-600 hover:text-indigo-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    Admin Workspace
                  </Link>
                </div>
              </div>

              <div className="mt-8 grid grid-cols-3 gap-4 border-t border-slate-100 pt-5">
                <div>
                  <p className="font-mono text-lg font-bold text-slate-900 tabular-nums sm:text-xl">
                    <AnimatedCounter value={120} prefix="<" suffix="ms" />
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">Instant TrxID match</p>
                </div>
                <div>
                  <p className="font-mono text-lg font-bold text-emerald-700 tabular-nums sm:text-xl">
                    <AnimatedCounter value={1} suffix=" SIM" />
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">Multi-site zero dupes</p>
                </div>
                <div>
                  <p className="font-mono text-lg font-bold text-slate-900 tabular-nums sm:text-xl">
                    <AnimatedCounter value={0} suffix="% Fee" />
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">Personal Send Money</p>
                </div>
              </div>
            </div>

            {/* Compact Live Checkout Preview Card */}
            <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white ring-1 ring-inset ring-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_16px_36px_-16px_rgba(79,70,229,0.18)] lg:col-span-5">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-gradient-to-r from-slate-50 via-white to-indigo-50/40 px-5 py-3.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <BrandMark size="md" showText={false} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-sm font-bold text-slate-900 truncate">
                        Live Checkout Preview
                      </h2>
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200/80 whitespace-nowrap shrink-0">
                        <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
                          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-600" />
                        </span>
                        <span>Live</span>
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">Launch a real hosted payment page</p>
                  </div>
                </div>
                <span className="font-mono text-sm font-bold text-indigo-700 tabular-nums shrink-0">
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
                              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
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
                      <label htmlFor="quick-amount" className="block text-xs font-medium text-slate-700">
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
                        className="mt-1 block w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm font-semibold text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="quick-customer" className="block text-xs font-medium text-slate-700">
                        Customer
                      </label>
                      <input
                        id="quick-customer"
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Name"
                        className="mt-1 block w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                      />
                    </div>
                  </div>

                  <div className={`rounded-xl border bg-gradient-to-br px-3.5 py-2.5 text-xs ${activeMeta.cardGradient}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-semibold ${activeMeta.accentText}`}>{activeMeta.label}</span>
                      <span className="font-mono text-[11px] text-slate-500">Dial {activeMeta.ussd}</span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <p className="text-[11px] text-slate-600 truncate">
                        Demo:{' '}
                        <Link href="/pay/inv_demo_bkash_01" className="font-mono font-semibold text-indigo-700 hover:underline">
                          inv_demo_bkash_01
                        </Link>{' '}
                        · <span className="font-mono font-bold text-slate-900">BKA9X2M7Q1</span>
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
                    <p role="alert" className="text-xs font-medium text-rose-700">
                      {error}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2.5">
                  <button
                    type="submit"
                    disabled={creating}
                    className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition-[transform,filter,box-shadow] duration-150 hover:brightness-105 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
                  >
                    {creating ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Zap className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{creating ? 'Generating Checkout...' : `Launch ${activeMeta.shortLabel} Checkout`}</span>
                    {!creating ? <ArrowRight className="h-4 w-4" aria-hidden="true" /> : null}
                  </button>
                  <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                    <Lock className="h-3 w-3 text-emerald-600 shrink-0" aria-hidden="true" />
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
                  <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 ring-1 ring-inset ring-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-14px_rgba(79,70,229,0.12)] transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-indigo-200/90 hover:shadow-[0_4px_12px_rgba(15,23,42,0.05),0_14px_30px_-14px_rgba(79,70,229,0.18)]">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className={`flex h-10 w-10 items-center justify-center rounded-xl ring-1 ${card.iconTone}`}
                        >
                          <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                        </div>
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 whitespace-nowrap shrink-0 ${card.badgeTone}`}
                        >
                          {card.badge}
                        </span>
                      </div>
                      <h3 className="mt-4 font-display text-sm font-bold text-slate-900">
                        {card.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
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
              className="mt-10 rounded-2xl border border-slate-200/80 bg-white p-5 ring-1 ring-inset ring-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_28px_-14px_rgba(79,70,229,0.12)] sm:p-6"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      Developer API &amp; Webhook Reference
                    </h2>
                    <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70 whitespace-nowrap shrink-0">
                      Verified
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Integrate any storefront or SaaS billing backend in under five minutes.
                  </p>
                </div>
                <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 self-start sm:self-auto">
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
                          ? 'bg-white text-indigo-700 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-900 text-slate-100 shadow-inner">
                <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-2.5">
                  <div className="flex min-w-0 items-center gap-2 font-mono text-xs text-slate-300">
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
                <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-200">
                  <code>{apiSnippets[activeApiTab]}</code>
                </pre>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-indigo-600 shrink-0" aria-hidden="true" />
                  Enterprise-Grade Key &amp; Device Security
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                  Signed Webhook Delivery &amp; 1-Click Retry
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                  Dedicated Private Workspace · 24/7 Cloud Uptime
                </span>
              </div>
            </section>
          </ScrollReveal>
        </main>
      </PageTransition>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark size="sm" showText={false} />
            <p className="font-medium text-slate-700 truncate">
              {branding.site_name}
              {branding.site_tagline ? ` · ${branding.site_tagline}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/login" className="hover:text-slate-900 transition-colors">
              Sign In
            </Link>
            <Link href="/dashboard" className="hover:text-slate-900 transition-colors">
              Merchant Dashboard
            </Link>
            <Link href="/pay/inv_demo_bkash_01" className="hover:text-slate-900 transition-colors">
              Hosted Checkout
            </Link>
            <Link href="/admin" className="hover:text-slate-900 transition-colors">
              Admin Workspace
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
