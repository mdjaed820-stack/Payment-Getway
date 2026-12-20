'use client';

import {
  AlertTriangle,
  ExternalLink,
  Globe,
  KeyRound,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  MessageSquareText,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  RefreshCw,
  Search,
  SearchX,
  Shield,
  Smartphone,
  TrendingUp,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AnimatedCounter from '@/components/AnimatedCounter';
import { BrandMark, useBranding } from '@/components/BrandingProvider';
import CopyButton from '@/components/CopyButton';
import HighlightText from '@/components/HighlightText';
import PageTransition from '@/components/PageTransition';
import ScrollReveal from '@/components/ScrollReveal';
import { formatBdt, formatRelativeTime, PROVIDER_META } from '@/lib/sms-parser';
import type { AuthUserPayload, MerchantOverviewResponse } from '@/lib/types';
import AndroidBridgePanel from './AndroidBridgePanel';
import ApiWebhooksPanel from './ApiWebhooksPanel';
import InvoicesPanel from './InvoicesPanel';
import SmsLogsPanel from './SmsLogsPanel';

type DashboardTab = 'overview' | 'sms' | 'api' | 'bridge' | 'invoices';
type RevenuePeriod = 'daily' | 'monthly';

const NAV_ITEMS: Array<{ id: DashboardTab; label: string; shortLabel: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'sms', label: 'Live SMS Logs', shortLabel: 'SMS', icon: MessageSquareText },
  { id: 'api', label: 'Connected Sites', shortLabel: 'Sites', icon: Globe },
  { id: 'invoices', label: 'Invoices', shortLabel: 'Invoices', icon: ReceiptText },
  { id: 'bridge', label: 'Android Bridge', shortLabel: 'Bridge', icon: Smartphone },
];

const SITE_ACCENTS = [
  { bar: 'bg-indigo-600', iconBg: 'bg-indigo-50 text-indigo-700 ring-indigo-200/70' },
  { bar: 'bg-violet-600', iconBg: 'bg-violet-50 text-violet-700 ring-violet-200/70' },
  { bar: 'bg-emerald-600', iconBg: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70' },
  { bar: 'bg-sky-600', iconBg: 'bg-sky-50 text-sky-700 ring-sky-200/70' },
];

export default function MerchantDashboardClient() {
  const prefersReduced = useReducedMotion();
  const { branding } = useBranding();
  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [revenuePeriod, setRevenuePeriod] = useState<RevenuePeriod>('daily');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUserPayload | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const [quickQuery, setQuickQuery] = useState('');
  const [jumpOpen, setJumpOpen] = useState(false);
  const [subTabSeedQuery, setSubTabSeedQuery] = useState<{ tab: DashboardTab; q: string; nonce: number }>({
    tab: 'overview',
    q: '',
    nonce: 0,
  });
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const [data, setData] = useState<MerchantOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let ticking = false;
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(() => {
          setScrolled(window.scrollY > 14);
          ticking = false;
        });
      }
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setJumpOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const loadOverview = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    setError('');
    try {
      const res = await fetch('/api/merchant/overview', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error || 'Could not load merchant dashboard.');
        return;
      }
      setData(json.data);
    } catch {
      setError('Network error while loading dashboard data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadOverview(false);
    fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { authenticated?: boolean; user?: AuthUserPayload } | null) => {
        if (json?.authenticated && json.user) {
          setAuthUser(json.user);
        }
      })
      .catch(() => {
        // Ignore transient session lookup errors
      });
  }, [loadOverview]);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
      setAuthUser(null);
    } finally {
      setSigningOut(false);
    }
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];
  const failedWebhookCount = data?.stats.failed_webhooks ?? 0;

  const quickResults = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    if (!q || !data) return { sms: [], invoices: [], sites: [] };
    return {
      sms: data.sms_logs
        .filter((r) => `${r.trx_id} ${r.sender_number} ${r.provider}`.toLowerCase().includes(q))
        .slice(0, 3),
      invoices: data.invoices
        .filter((inv) =>
          `${inv.track_id} ${inv.customer_name} ${inv.source_site} ${inv.matched_trx_id ?? ''}`
            .toLowerCase()
            .includes(q)
        )
        .slice(0, 3),
      sites: data.site_revenues
        .filter((s) => `${s.site_name} ${s.key_prefix}`.toLowerCase().includes(q))
        .slice(0, 3),
    };
  }, [quickQuery, data]);

  const totalQuickMatches =
    quickResults.sms.length + quickResults.invoices.length + quickResults.sites.length;

  function handleSelectTab(tab: DashboardTab) {
    setActiveTab(tab);
    setMobileDrawerOpen(false);
  }

  function handleJumpTo(tab: DashboardTab, filterTerm: string) {
    setSubTabSeedQuery({ tab, q: filterTerm, nonce: Date.now() });
    setActiveTab(tab);
    setJumpOpen(false);
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20 md:pb-0">
      <div className="mx-auto flex max-w-[1440px] min-h-screen">
        {/* Desktop Collapsible Left Sidebar */}
        <aside
          className={`hidden md:flex md:shrink-0 md:flex-col border-r border-slate-200/90 bg-white transition-[width] duration-200 ease-out ${
            sidebarCollapsed ? 'md:w-[72px]' : 'md:w-[248px]'
          }`}
        >
          <div className="flex h-14 items-center justify-between border-b border-slate-200 px-3.5">
            <Link
              href="/"
              className="flex items-center gap-2.5 overflow-hidden whitespace-nowrap"
              title={`${branding.site_name} Home`}
            >
              <BrandMark size="md" showText={!sidebarCollapsed} />
            </Link>

            {!sidebarCollapsed ? (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 active:scale-[0.95] transition-[background-color,transform]"
              >
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {sidebarCollapsed ? (
            <div className="flex justify-center border-b border-slate-100 py-2">
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                aria-label="Expand sidebar"
                title="Expand sidebar"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 active:scale-[0.95] transition-[background-color,transform]"
              >
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          <nav aria-label="Merchant workspace sections" className="flex-1 space-y-1 p-2.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const showBadge = item.id === 'api' && failedWebhookCount > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  title={item.label}
                  aria-label={item.label}
                  className={`flex w-full min-h-[42px] items-center rounded-xl text-sm font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.98] whitespace-nowrap ${
                    sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-3'
                  } ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 font-semibold shadow-xs ring-1 ring-indigo-100'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {!sidebarCollapsed ? <span className="truncate">{item.label}</span> : null}
                  </span>
                  {!sidebarCollapsed && showBadge ? (
                    <span className="rounded-md bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-700 tabular-nums">
                      {failedWebhookCount}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="border-t border-slate-200 p-2.5 space-y-1">
            {authUser ? (
              <div
                className={`flex items-center rounded-xl bg-slate-50 px-2.5 py-2 ${
                  sidebarCollapsed ? 'justify-center' : 'justify-between gap-2'
                }`}
              >
                {!sidebarCollapsed ? (
                  <div className="flex min-w-0 items-center gap-2">
                    {authUser.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={authUser.avatar_url}
                        alt={authUser.name}
                        referrerPolicy="no-referrer"
                        className="h-7 w-7 shrink-0 rounded-full object-cover ring-1 ring-slate-200"
                      />
                    ) : (
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-bold text-indigo-700">
                        {authUser.name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900">{authUser.name}</p>
                      <p className="truncate text-[10px] text-slate-500">{authUser.email}</p>
                    </div>
                  </div>
                ) : null}
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={signingOut}
                  title="Sign Out"
                  aria-label="Sign Out"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-white hover:text-rose-700 transition-colors"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                title="Sign In"
                className={`flex min-h-[40px] items-center rounded-xl text-xs font-semibold text-indigo-700 hover:bg-indigo-50 transition-colors ${
                  sidebarCollapsed ? 'justify-center px-0' : 'gap-2 px-3'
                }`}
              >
                <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
                {!sidebarCollapsed ? <span>Sign In / Google</span> : null}
              </Link>
            )}
            <Link
              href="/pay/inv_demo_bkash_01"
              title="Hosted Checkout Demo"
              className={`flex min-h-[40px] items-center rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors ${
                sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-3'
              }`}
            >
              {!sidebarCollapsed ? <span>Checkout Demo</span> : null}
              <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
            <Link
              href="/admin"
              title="Admin Workspace"
              className={`flex min-h-[40px] items-center rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors ${
                sidebarCollapsed ? 'justify-center px-0' : 'gap-2 px-3'
              }`}
            >
              <Shield className="h-4 w-4 shrink-0" aria-hidden="true" />
              {!sidebarCollapsed ? <span>Admin Workspace</span> : null}
            </Link>
          </div>
        </aside>

        {/* Mobile Slide-Out Navigation Drawer */}
        <AnimatePresence>
          {mobileDrawerOpen ? (
            <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Merchant menu">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                onClick={() => setMobileDrawerOpen(false)}
                className="fixed inset-0 bg-slate-950/40 backdrop-blur-[2px]"
              />
              <motion.aside
                initial={prefersReduced ? { opacity: 0 } : { x: '-100%' }}
                animate={prefersReduced ? { opacity: 1 } : { x: 0 }}
                exit={prefersReduced ? { opacity: 0 } : { x: '-100%' }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="fixed inset-y-0 left-0 flex w-[272px] max-w-[82vw] flex-col bg-white shadow-2xl"
              >
                <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
                  <Link href="/" className="flex items-center gap-2.5 min-w-0">
                    <BrandMark size="md" showText />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setMobileDrawerOpen(false)}
                    aria-label="Close navigation drawer"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>

                <nav className="flex-1 space-y-1 p-3">
                  {NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    const showBadge = item.id === 'api' && failedWebhookCount > 0;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectTab(item.id)}
                        className={`flex w-full min-h-[44px] items-center justify-between rounded-xl px-3.5 text-sm font-medium transition-colors active:scale-[0.98] ${
                          active
                            ? 'bg-indigo-50 text-indigo-700 font-semibold'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{item.label}</span>
                        </span>
                        {showBadge ? (
                          <span className="rounded-md bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-700 tabular-nums">
                            {failedWebhookCount}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </nav>

                <div className="border-t border-slate-200 p-3 space-y-1">
                  {authUser ? (
                    <div className="mb-1 flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">{authUser.name}</p>
                        <p className="truncate text-[11px] text-slate-500">{authUser.email}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setMobileDrawerOpen(false);
                          handleSignOut();
                        }}
                        disabled={signingOut}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:text-rose-700"
                      >
                        <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  ) : (
                    <Link
                      href="/login"
                      onClick={() => setMobileDrawerOpen(false)}
                      className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-3.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                    >
                      <LogIn className="h-4 w-4" aria-hidden="true" />
                      <span>Sign In / Google</span>
                    </Link>
                  )}
                  <Link
                    href="/pay/inv_demo_bkash_01"
                    onClick={() => setMobileDrawerOpen(false)}
                    className="flex min-h-[44px] items-center justify-between rounded-xl px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <span>Hosted Checkout Demo</span>
                    <ExternalLink className="h-4 w-4 text-slate-400" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/admin"
                    onClick={() => setMobileDrawerOpen(false)}
                    className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Shield className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                    <span>Admin Control Workspace</span>
                  </Link>
                </div>
              </motion.aside>
            </div>
          ) : null}
        </AnimatePresence>

        {/* Main Content Viewport */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Smart Sticky Frosted Top Bar with Quick Search / Filter Jump */}
          <header
            className={`sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b px-3.5 transition-[background-color,box-shadow,border-color] duration-200 sm:px-6 ${
              scrolled
                ? 'border-slate-200/90 bg-white/92 backdrop-blur-lg shadow-[0_2px_14px_-6px_rgba(15,23,42,0.10)]'
                : 'border-slate-200/80 bg-white/95 backdrop-blur-sm'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                aria-label="Open navigation menu"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 md:hidden shrink-0"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>
              <span className="hidden text-slate-500 lg:inline">Merchant</span>
              <span className="hidden text-slate-300 lg:inline" aria-hidden="true">/</span>
              <h1 className="font-display font-bold text-slate-900 truncate">
                {currentNav.label}
              </h1>
            </div>

            {/* Quick Search / Filter Jump */}
            <div ref={searchBoxRef} className="relative hidden sm:block sm:w-64 lg:w-80">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Quick search TrxIDs, invoices, or websites"
                value={quickQuery}
                onFocus={() => setJumpOpen(true)}
                onChange={(e) => {
                  setQuickQuery(e.target.value);
                  setJumpOpen(true);
                }}
                placeholder="Quick jump: TrxID, invoice, site..."
                className="block w-full min-h-[36px] rounded-xl border border-slate-200 bg-slate-50/90 pl-8 pr-8 text-xs text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
              {quickQuery ? (
                <button
                  type="button"
                  onClick={() => setQuickQuery('')}
                  aria-label="Clear quick search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}

              <AnimatePresence>
                {jumpOpen && quickQuery.trim().length > 0 ? (
                  <motion.div
                    initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
                    transition={{ duration: 0.14 }}
                    className="absolute left-0 right-0 top-full z-40 mt-2 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xl shadow-indigo-950/10"
                  >
                    {totalQuickMatches === 0 ? (
                      <div className="p-5 text-center">
                        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                          <SearchX className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <p className="mt-2 text-xs font-semibold text-slate-800">
                          No matches for &ldquo;{quickQuery}&rdquo;
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Search a TrxID, Track ID, customer, or connected site.
                        </p>
                      </div>
                    ) : (
                      <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto p-1.5 text-xs">
                        {quickResults.sms.length > 0 ? (
                          <div className="py-1">
                            <p className="px-2.5 py-1 text-[10px] font-semibold text-slate-400">SMS Logs</p>
                            {quickResults.sms.map((row) => (
                              <button
                                key={row.id}
                                type="button"
                                onClick={() => handleJumpTo('sms', row.trx_id)}
                                className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-indigo-50/70 transition-colors"
                              >
                                <span className="truncate font-mono font-semibold text-slate-900">
                                  <HighlightText text={row.trx_id} query={quickQuery} />
                                </span>
                                <span className="font-mono text-[11px] font-semibold text-emerald-700 shrink-0 tabular-nums">
                                  {formatBdt(row.amount_bdt)}
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : null}

                        {quickResults.invoices.length > 0 ? (
                          <div className="py-1">
                            <p className="px-2.5 py-1 text-[10px] font-semibold text-slate-400">Invoices</p>
                            {quickResults.invoices.map((inv) => (
                              <button
                                key={inv.id}
                                type="button"
                                onClick={() => handleJumpTo('invoices', inv.track_id)}
                                className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-indigo-50/70 transition-colors"
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-mono font-semibold text-slate-900">
                                    <HighlightText text={inv.track_id} query={quickQuery} />
                                  </p>
                                  <p className="truncate text-[11px] text-slate-500">
                                    <HighlightText text={`${inv.source_site} · ${inv.customer_name}`} query={quickQuery} />
                                  </p>
                                </div>
                                <span className="font-mono text-[11px] font-semibold text-slate-700 shrink-0 tabular-nums">
                                  {formatBdt(inv.amount_bdt)}
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : null}

                        {quickResults.sites.length > 0 ? (
                          <div className="py-1">
                            <p className="px-2.5 py-1 text-[10px] font-semibold text-slate-400">Connected Websites</p>
                            {quickResults.sites.map((s) => (
                              <button
                                key={s.site_name}
                                type="button"
                                onClick={() => handleJumpTo('api', s.site_name)}
                                className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-indigo-50/70 transition-colors"
                              >
                                <span className="truncate font-semibold text-slate-900">
                                  <HighlightText text={s.site_name} query={quickQuery} />
                                </span>
                                <span className="font-mono text-[11px] text-indigo-700 shrink-0 tabular-nums">
                                  {formatBdt(s.daily_verified_bdt)}
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    )}
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => loadOverview(true)}
                disabled={refreshing}
                aria-label="Refresh dashboard data"
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-[0.97] transition-[background-color,transform] whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span className="hidden sm:inline">Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectTab('invoices')}
                className="inline-flex min-h-[38px] items-center justify-center rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 text-xs font-semibold text-white shadow-sm shadow-indigo-600/20 hover:brightness-105 active:scale-[0.98] transition-[transform,filter] whitespace-nowrap"
              >
                New Invoice
              </button>
            </div>
          </header>

          <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
            <PageTransition>
              {loading ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
                    ))}
                  </div>
                  <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
                </div>
              ) : error || !data ? (
                <div className="rounded-2xl border border-rose-200 bg-white p-6 shadow-sm">
                  <p className="text-sm font-semibold text-rose-700">{error || 'Unable to load dashboard.'}</p>
                  <button
                    type="button"
                    onClick={() => loadOverview(true)}
                    className="mt-3 inline-flex min-h-[40px] items-center rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 active:scale-[0.98]"
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  {activeTab === 'overview' ? (
                    <>
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                        <div>
                          <p className="text-xs text-slate-500">
                            {data.merchant.business_name} · {data.merchant.email}
                          </p>
                          <h2 className="mt-0.5 font-display text-xl font-bold text-slate-900">
                            Multi-Site Payment Overview
                          </h2>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 font-mono">
                          <span>bKash {data.merchant.bkash_number || '—'}</span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span>Nagad {data.merchant.nagad_number || '—'}</span>
                        </div>
                      </div>

                      {failedWebhookCount > 0 ? (
                        <ScrollReveal>
                          <div className="flex flex-col gap-3 rounded-2xl border border-rose-200/90 bg-rose-50/80 px-4 py-3.5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-start gap-2.5 text-xs text-rose-900">
                              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                              <div>
                                <p className="font-semibold">
                                  {failedWebhookCount} webhook {failedWebhookCount === 1 ? 'delivery' : 'deliveries'} failed while a connected site was offline
                                </p>
                                <p className="mt-0.5 text-rose-700">
                                  Use 1-click Resend Webhook to replay signed payment callbacks immediately.
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleSelectTab('api')}
                              className="inline-flex min-h-[36px] items-center justify-center rounded-xl bg-rose-700 px-3.5 text-xs font-semibold text-white hover:bg-rose-800 active:scale-[0.98] transition-[background-color,transform] whitespace-nowrap shrink-0 self-start sm:self-auto"
                            >
                              Retry Failed Webhooks
                            </button>
                          </div>
                        </ScrollReveal>
                      ) : null}

                      {/* 4 Upgraded KPI Summary Cards with Animated Counters */}
                      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                        <ScrollReveal delayMs={0}>
                          <div className="h-full rounded-2xl border border-slate-200/80 bg-white p-4 ring-1 ring-inset ring-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_22px_-14px_rgba(79,70,229,0.12)] sm:p-5">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-medium text-slate-500 truncate">Daily Verified Volume</p>
                              <span className="inline-flex items-center rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70 shrink-0">
                                Verified
                              </span>
                            </div>
                            <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
                              <AnimatedCounter value={data.stats.daily_verified_bdt} format="bdt" />
                            </p>
                            <p className="mt-1 text-xs font-medium text-emerald-700 tabular-nums">
                              {formatBdt(data.stats.monthly_verified_bdt)} this month
                            </p>
                          </div>
                        </ScrollReveal>

                        <ScrollReveal delayMs={50}>
                          <div className="h-full rounded-2xl border border-slate-200/80 bg-white p-4 ring-1 ring-inset ring-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_22px_-14px_rgba(79,70,229,0.12)] sm:p-5">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-medium text-slate-500 truncate">Unmatched Queue</p>
                              <span className="inline-flex items-center rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-amber-200/70 shrink-0">
                                Instant
                              </span>
                            </div>
                            <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
                              <AnimatedCounter value={data.stats.unmatched_count} />
                            </p>
                            <p className="mt-1 text-xs font-medium text-amber-700 tabular-nums">
                              {data.stats.pending_invoices} pending invoices
                            </p>
                          </div>
                        </ScrollReveal>

                        <ScrollReveal delayMs={100}>
                          <div className="h-full rounded-2xl border border-slate-200/80 bg-white p-4 ring-1 ring-inset ring-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_22px_-14px_rgba(79,70,229,0.12)] sm:p-5">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-medium text-slate-500 truncate">Connected Sites</p>
                              <span className="inline-flex items-center rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 ring-1 ring-indigo-200/70 shrink-0">
                                Active
                              </span>
                            </div>
                            <p className="mt-2 font-mono text-2xl font-bold text-indigo-700">
                              <AnimatedCounter value={data.api_keys.filter((k) => k.status === 'active').length} />
                            </p>
                            <p className="mt-1 text-xs text-slate-600 tabular-nums">
                              <AnimatedCounter value={data.stats.api_requests_today} /> API calls today
                            </p>
                          </div>
                        </ScrollReveal>

                        <ScrollReveal delayMs={150}>
                          <div className="h-full rounded-2xl border border-slate-200/80 bg-white p-4 ring-1 ring-inset ring-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_22px_-14px_rgba(79,70,229,0.12)] sm:p-5">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-medium text-slate-500 truncate">Shared Bridge</p>
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70 shrink-0">
                                {data.stats.online_devices > 0 ? (
                                  <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
                                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-600" />
                                  </span>
                                ) : null}
                                <span>Live</span>
                              </span>
                            </div>
                            <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                              {data.stats.online_devices}/{data.stats.total_devices}
                            </p>
                            <p className="mt-1 text-xs font-medium text-emerald-700">
                              1 phone · zero duplicates
                            </p>
                          </div>
                        </ScrollReveal>
                      </section>

                      {/* Multi-Site Revenue Breakdown */}
                      <ScrollReveal delayMs={40}>
                        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 ring-1 ring-inset ring-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_28px_-14px_rgba(79,70,229,0.12)]">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <div className="flex items-center gap-2">
                                <TrendingUp className="h-4 w-4 text-indigo-600 shrink-0" aria-hidden="true" />
                                <h3 className="font-display text-sm font-bold text-slate-900">
                                  Multi-Site Revenue Breakdown
                                </h3>
                              </div>
                              <p className="mt-0.5 text-xs text-slate-500">
                                Verified revenue per connected website sharing one Android SMS Forwarder ({data.devices[0]?.device_name ?? 'Primary SIM'}).
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <div className="inline-flex items-center rounded-xl bg-slate-100 p-1">
                                <button
                                  type="button"
                                  onClick={() => setRevenuePeriod('daily')}
                                  className={`min-h-[32px] rounded-lg px-3 text-xs font-semibold transition-colors active:scale-[0.98] whitespace-nowrap ${
                                    revenuePeriod === 'daily'
                                      ? 'bg-white text-indigo-700 shadow-sm'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  Daily
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRevenuePeriod('monthly')}
                                  className={`min-h-[32px] rounded-lg px-3 text-xs font-semibold transition-colors active:scale-[0.98] whitespace-nowrap ${
                                    revenuePeriod === 'monthly'
                                      ? 'bg-white text-indigo-700 shadow-sm'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  Monthly
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleSelectTab('api')}
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 active:scale-[0.98] transition-[background-color,transform] whitespace-nowrap"
                              >
                                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Manage Site Keys</span>
                              </button>
                            </div>
                          </div>

                          {(() => {
                            const sites = data.site_revenues ?? [];
                            const periodTotal = sites.reduce(
                              (sum, s) =>
                                sum + (revenuePeriod === 'daily' ? s.daily_verified_bdt : s.monthly_verified_bdt),
                              0
                            );
                            const maxRevenue = Math.max(
                              0,
                              ...sites.map((s) =>
                                revenuePeriod === 'daily' ? s.daily_verified_bdt : s.monthly_verified_bdt
                              )
                            );

                            return (
                              <div className="mt-4 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                                {sites.map((site, idx) => {
                                  const accent = SITE_ACCENTS[idx % SITE_ACCENTS.length];
                                  const amount =
                                    revenuePeriod === 'daily'
                                      ? site.daily_verified_bdt
                                      : site.monthly_verified_bdt;
                                  const orders =
                                    revenuePeriod === 'daily'
                                      ? site.verified_count_today
                                      : site.verified_count_month;
                                  const sharePct =
                                    periodTotal > 0 ? Math.max(4, Math.round((amount / periodTotal) * 100)) : 0;
                                  const isTopSite = maxRevenue > 0 && amount === maxRevenue;

                                  return (
                                    <ScrollReveal key={site.site_name} delayMs={idx * 45} className="h-full">
                                      <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 ring-1 ring-inset ring-white/80 transition-[transform,box-shadow,border-color,background-color] duration-200 hover:-translate-y-0.5 hover:border-indigo-200 hover:bg-white hover:shadow-[0_8px_20px_-12px_rgba(79,70,229,0.2)]">
                                        <div>
                                          <div className="flex items-center justify-between gap-2">
                                            <div className="flex min-w-0 items-center gap-2">
                                              <span
                                                aria-hidden="true"
                                                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ring-1 ${accent.iconBg}`}
                                              >
                                                <Globe className="h-3.5 w-3.5" />
                                              </span>
                                              <span className="truncate text-sm font-bold text-slate-900">
                                                {site.site_name}
                                              </span>
                                            </div>
                                            {isTopSite ? (
                                              <span className="inline-flex items-center rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 ring-1 ring-indigo-200/70 shrink-0">
                                                Popular
                                              </span>
                                            ) : (
                                              <span
                                                className={`text-[11px] font-semibold shrink-0 ${
                                                  site.status === 'active' ? 'text-emerald-700' : 'text-slate-400'
                                                }`}
                                              >
                                                {site.status === 'active' ? 'Live' : 'Paused'}
                                              </span>
                                            )}
                                          </div>

                                          <p className="mt-3 font-mono text-xl font-bold text-slate-900">
                                            <AnimatedCounter value={amount} format="bdt" durationMs={460} />
                                          </p>
                                          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                                            {orders} verified {orders === 1 ? 'order' : 'orders'} ·{' '}
                                            {revenuePeriod === 'daily' ? 'Today' : 'Last 30 days'}
                                          </p>
                                        </div>

                                        <div className="mt-3 pt-2.5 border-t border-slate-200/70">
                                          <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 tabular-nums">
                                            <span>{site.key_prefix}••••</span>
                                            <span>
                                              {periodTotal > 0 ? `${Math.round((amount / periodTotal) * 100)}% share` : '0%'}
                                            </span>
                                          </div>
                                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                                            <div
                                              className={`h-full rounded-full ${accent.bar} transition-[width] duration-300`}
                                              style={{ width: `${sharePct}%` }}
                                            />
                                          </div>
                                        </div>
                                      </div>
                                    </ScrollReveal>
                                  );
                                })}
                              </div>
                            );
                          })()}
                        </section>
                      </ScrollReveal>

                      {/* Overview Split: Latest SMS Feed + Active Hosted Checkout Links */}
                      <div className="grid gap-6 lg:grid-cols-12">
                        <ScrollReveal delayMs={40} className="lg:col-span-7">
                          <section className="h-full overflow-hidden rounded-2xl border border-slate-200/80 bg-white ring-1 ring-inset ring-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-14px_rgba(79,70,229,0.12)]">
                            <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4">
                              <div>
                                <div className="flex items-center gap-2">
                                  <h3 className="font-display text-sm font-bold text-slate-900">
                                    Latest Incoming SMS
                                  </h3>
                                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
                                    <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
                                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-600" />
                                    </span>
                                    <span>Live</span>
                                  </span>
                                </div>
                                <p className="mt-0.5 text-xs text-slate-500">Real-time feed from your shared Android SIM</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleSelectTab('sms')}
                                className="text-xs font-semibold text-indigo-700 hover:underline whitespace-nowrap"
                              >
                                View all
                              </button>
                            </div>

                            <div className="divide-y divide-slate-100">
                              {data.sms_logs.slice(0, 5).map((row) => (
                                <div
                                  key={row.id}
                                  className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-indigo-50/25"
                                >
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2 text-xs">
                                      <span className="font-mono font-bold text-slate-900">{row.trx_id}</span>
                                      <span aria-hidden="true" className="text-slate-300">·</span>
                                      <span className={`font-semibold ${PROVIDER_META[row.provider].accentText}`}>
                                        {PROVIDER_META[row.provider].shortLabel}
                                      </span>
                                      <span aria-hidden="true" className="text-slate-300">·</span>
                                      <span
                                        className={`font-semibold ${
                                          row.status === 'matched' || row.status === 'manual'
                                            ? 'text-emerald-700'
                                            : 'text-amber-700'
                                        }`}
                                      >
                                        {row.status === 'unused' ? 'Unmatched' : 'Verified'}
                                      </span>
                                    </div>
                                    <p className="mt-0.5 font-mono text-[11px] text-slate-500 truncate">
                                      From {row.sender_number} · {formatRelativeTime(row.received_at)}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                                      {formatBdt(row.amount_bdt)}
                                    </span>
                                    <CopyButton
                                      value={row.trx_id}
                                      label="Copy"
                                      toastText={`TrxID ${row.trx_id} copied`}
                                      className="min-h-[30px] px-2 text-[11px]"
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>
                          </section>
                        </ScrollReveal>

                        <ScrollReveal delayMs={90} className="lg:col-span-5">
                          <section className="h-full overflow-hidden rounded-2xl border border-slate-200/80 bg-white ring-1 ring-inset ring-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-14px_rgba(79,70,229,0.12)]">
                            <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4">
                              <div>
                                <h3 className="font-display text-sm font-bold text-slate-900">
                                  Hosted Checkout Links
                                </h3>
                                <p className="mt-0.5 text-xs text-slate-500">Test mobile TrxID auto-verify</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleSelectTab('invoices')}
                                className="text-xs font-semibold text-indigo-700 hover:underline whitespace-nowrap"
                              >
                                Create new
                              </button>
                            </div>

                            <div className="divide-y divide-slate-100">
                              {data.invoices.slice(0, 5).map((inv) => (
                                <div
                                  key={inv.id}
                                  className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-indigo-50/25"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 text-xs">
                                      <span className="font-mono font-bold text-slate-900 truncate">
                                        {inv.track_id}
                                      </span>
                                      <span aria-hidden="true" className="text-slate-300">·</span>
                                      <span
                                        className={`font-semibold ${
                                          inv.status === 'verified' ? 'text-emerald-700' : 'text-amber-700'
                                        }`}
                                      >
                                        {inv.status === 'verified' ? 'Verified' : 'Pending'}
                                      </span>
                                    </div>
                                    <p className="mt-0.5 text-[11px] text-slate-500 truncate">
                                      <span className="font-medium text-indigo-700">{inv.source_site || 'BoostGrid'}</span> · {inv.customer_name || 'Customer'}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                                      {formatBdt(inv.amount_bdt)}
                                    </span>
                                    <Link
                                      href={`/pay/${inv.id}`}
                                      className="inline-flex min-h-[32px] items-center rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-semibold text-indigo-700 transition-[background-color,transform] duration-150 hover:bg-indigo-100 active:scale-[0.97]"
                                    >
                                      Pay
                                    </Link>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </section>
                        </ScrollReveal>
                      </div>
                    </>
                  ) : null}

                  {activeTab === 'sms' ? (
                    <SmsLogsPanel
                      key={`sms-${subTabSeedQuery.nonce}`}
                      smsLogs={data.sms_logs}
                      devices={data.devices}
                      initialQuery={subTabSeedQuery.tab === 'sms' ? subTabSeedQuery.q : ''}
                      onRefresh={() => loadOverview(true)}
                    />
                  ) : null}

                  {activeTab === 'invoices' ? (
                    <InvoicesPanel
                      key={`inv-${subTabSeedQuery.nonce}`}
                      invoices={data.invoices}
                      initialQuery={subTabSeedQuery.tab === 'invoices' ? subTabSeedQuery.q : ''}
                      onRefresh={() => loadOverview(true)}
                    />
                  ) : null}

                  {activeTab === 'bridge' ? (
                    <AndroidBridgePanel
                      devices={data.devices}
                      webhookEndpoint={data.webhook_endpoint}
                      heartbeatEndpoint={data.heartbeat_endpoint}
                      onRefresh={() => loadOverview(true)}
                    />
                  ) : null}

                  {activeTab === 'api' ? (
                    <ApiWebhooksPanel
                      key={`api-${subTabSeedQuery.nonce}`}
                      merchant={data.merchant}
                      apiKeys={data.api_keys}
                      devices={data.devices}
                      webhookLogs={data.webhook_logs}
                      initialQuery={subTabSeedQuery.tab === 'api' ? subTabSeedQuery.q : ''}
                      onRefresh={() => loadOverview(true)}
                    />
                  ) : null}
                </div>
              )}
            </PageTransition>
          </main>
        </div>
      </div>

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar */}
      <nav
        aria-label="Mobile dashboard navigation"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden"
      >
        <div className="grid h-14 grid-cols-5 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`flex h-full flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors active:scale-[0.95] ${
                  active ? 'text-indigo-700 font-semibold' : 'text-slate-500'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className="truncate">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
