'use client';

import { Coins, ExternalLink, FileSearch, Plus, Search, X } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useBranding } from '@/components/BrandingProvider';
import CopyButton from '@/components/CopyButton';
import HighlightText from '@/components/HighlightText';
import ScrollReveal from '@/components/ScrollReveal';
import { useToast } from '@/components/ToastProvider';
import { formatUsdt } from '@/lib/bep20';
import { formatBdt, formatRelativeTime, PROVIDER_META } from '@/lib/sms-parser';
import type { InvoiceRecord, InvoiceStatus, PaymentMethod, PaymentProvider } from '@/lib/types';

interface InvoicesPanelProps {
  invoices: InvoiceRecord[];
  initialQuery?: string;
  onRefresh: () => Promise<void>;
}

const SITE_OPTIONS = ['BoostGrid', 'PassDesk', 'TeleSync Cloud', 'Auto Web Delivery'];

export default function InvoicesPanel({
  invoices,
  initialQuery = '',
  onRefresh,
}: InvoicesPanelProps) {
  const { showToast } = useToast();
  const { resolvedOrigin } = useBranding();
  const [sourceSite, setSourceSite] = useState<string>('BoostGrid');
  const [method, setMethod] = useState<PaymentMethod>('MFS');
  const [provider, setProvider] = useState<PaymentProvider>('bkash');
  const [amount, setAmount] = useState('1250');
  const [amountUsdt, setAmountUsdt] = useState('12.50');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string; checkoutPath?: string } | null>(null);

  const [query, setQuery] = useState(initialQuery);
  const [statusFilter, setStatusFilter] = useState<'all' | 'verified' | 'pending'>('all');

  const filteredInvoices = useMemo(() => {
    const q = query.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter === 'verified' && inv.status !== 'verified') return false;
      if (statusFilter === 'pending' && inv.status !== 'pending') return false;
      if (q) {
        const hay = `${inv.track_id} ${inv.id} ${inv.customer_name} ${inv.source_site} ${inv.matched_trx_id ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [invoices, query, statusFilter]);

  async function handleCreateInvoice(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);
    const isBep20 = method === 'USDT_BEP20';
    const parsedBdt = Number.parseFloat(amount);
    const parsedUsdt = Number.parseFloat(amountUsdt);

    if (isBep20) {
      if (!Number.isFinite(parsedUsdt) || parsedUsdt <= 0) {
        setFeedback({ type: 'err', text: 'Enter a valid USDT amount greater than 0.' });
        return;
      }
    } else if (!Number.isFinite(parsedBdt) || parsedBdt <= 0) {
      setFeedback({ type: 'err', text: 'Enter a valid BDT amount greater than 0.' });
      return;
    }

    setCreating(true);
    try {
      const payload = isBep20
        ? {
            source_site: sourceSite,
            method: 'USDT_BEP20' as PaymentMethod,
            provider,
            amount_usdt: parsedUsdt,
            amount_bdt: Math.round(parsedUsdt * 122 * 100) / 100,
            customer_name: customerName.trim() || 'Customer',
            customer_phone: customerPhone.trim(),
            expires_in_minutes: 45,
          }
        : {
            source_site: sourceSite,
            method: 'MFS' as PaymentMethod,
            provider,
            amount_bdt: parsedBdt,
            customer_name: customerName.trim() || 'Customer',
            customer_phone: customerPhone.trim(),
            expires_in_minutes: 45,
          };

      const res = await fetch('/api/public/demo-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({ type: 'err', text: data.error || 'Could not create invoice.' });
        return;
      }
      setCustomerName('');
      setCustomerPhone('');
      const createdLabel =
        data.invoice.method === 'USDT_BEP20' && typeof data.invoice.amount_usdt === 'number'
          ? formatUsdt(data.invoice.amount_usdt)
          : formatBdt(data.invoice.amount_bdt);
      const msg = `Invoice ${data.invoice.track_id} created for ${createdLabel}.`;
      setFeedback({
        type: 'ok',
        text: msg,
        checkoutPath: data.checkout_path,
      });
      showToast(msg, 'success');
      await onRefresh();
    } catch {
      setFeedback({ type: 'err', text: 'Network error while creating invoice.' });
    } finally {
      setCreating(false);
    }
  }

  function renderStatus(status: InvoiceStatus) {
    if (status === 'verified') {
      return (
        <span className="inline-flex items-center rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
          Verified
        </span>
      );
    }
    if (status === 'pending') {
      return (
        <span className="inline-flex items-center rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-200/70">
          Pending
        </span>
      );
    }
    if (status === 'expired') return <span className="font-medium text-slate-500">Expired</span>;
    return <span className="font-semibold text-rose-700">Failed</span>;
  }

  function getAbsoluteCheckoutUrl(id: string) {
    if (resolvedOrigin) {
      return `${resolvedOrigin}/pay/${id}`;
    }
    if (typeof window !== 'undefined') {
      return `${window.location.origin}/pay/${id}`;
    }
    return `/pay/${id}`;
  }

  return (
    <div className="space-y-6">
      <ScrollReveal>
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 ring-1 ring-inset ring-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-14px_rgba(79,70,229,0.12)]">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-base font-bold text-slate-900">
              Create Payment Invoice
            </h2>
            <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-200/70 whitespace-nowrap shrink-0">
              Instant
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            Generate a tracked checkout link (<span className="font-mono text-slate-800">/pay/[invoice_id]</span>) to share over WhatsApp, Messenger, or your storefront.
          </p>

          <form onSubmit={handleCreateInvoice} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
            <div className="lg:col-span-3">
              <label htmlFor="inv-site" className="block text-xs font-medium text-slate-700">
                Website
              </label>
              <select
                id="inv-site"
                value={sourceSite}
                onChange={(e) => setSourceSite(e.target.value)}
                className="mt-1 block w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                {SITE_OPTIONS.map((site) => (
                  <option key={site} value={site}>
                    {site}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3">
              <label htmlFor="inv-method" className="block text-xs font-medium text-slate-700">
                Payment Method
              </label>
              <select
                id="inv-method"
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="mt-1 block w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                <option value="MFS">bKash / Nagad / Rocket</option>
                <option value="USDT_BEP20">USDT (BSC / BEP20)</option>
              </select>
            </div>

            {method === 'MFS' ? (
              <div className="lg:col-span-3">
                <label htmlFor="inv-provider" className="block text-xs font-medium text-slate-700">
                  Default Wallet
                </label>
                <select
                  id="inv-provider"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as PaymentProvider)}
                  className="mt-1 block w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                >
                  <option value="bkash">bKash</option>
                  <option value="nagad">Nagad</option>
                  <option value="rocket">Rocket</option>
                </select>
              </div>
            ) : (
              <div className="lg:col-span-3">
                <label htmlFor="inv-amount-usdt" className="block text-xs font-medium text-slate-700">
                  Amount (USDT)
                </label>
                <input
                  id="inv-amount-usdt"
                  type="number"
                  step="0.01"
                  min="0.1"
                  required
                  value={amountUsdt}
                  onChange={(e) => setAmountUsdt(e.target.value)}
                  className="mt-1 block w-full min-h-[42px] rounded-xl border border-emerald-300 bg-emerald-50/40 px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                />
              </div>
            )}

            {method === 'MFS' ? (
              <div className="lg:col-span-3">
                <label htmlFor="inv-amount" className="block text-xs font-medium text-slate-700">
                  Amount (BDT)
                </label>
                <input
                  id="inv-amount"
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="mt-1 block w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            ) : (
              <div className="hidden lg:block lg:col-span-3" aria-hidden="true" />
            )}

            <div className="lg:col-span-4">
              <label htmlFor="inv-name" className="block text-xs font-medium text-slate-700">
                Customer Name
              </label>
              <input
                id="inv-name"
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Optional"
                className="mt-1 block w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div className="lg:col-span-4">
              <label htmlFor="inv-phone" className="block text-xs font-medium text-slate-700">
                Customer Phone
              </label>
              <input
                id="inv-phone"
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="017XXXXXXXX"
                className="mt-1 block w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div className="flex items-end sm:col-span-2 lg:col-span-4">
              <button
                type="submit"
                disabled={creating}
                className="inline-flex w-full min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-xs font-semibold text-white shadow-sm shadow-indigo-600/20 transition-[transform,filter] duration-150 hover:brightness-105 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{creating ? 'Creating...' : 'Create Invoice'}</span>
              </button>
            </div>
          </form>

          {feedback ? (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <p
                role="status"
                className={`text-xs font-medium ${
                  feedback.type === 'ok' ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {feedback.text}
              </p>
              {feedback.checkoutPath ? (
                <Link
                  href={feedback.checkoutPath}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline"
                >
                  <span>Open Hosted Checkout</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              ) : null}
            </div>
          ) : null}
        </section>
      </ScrollReveal>

      <ScrollReveal delayMs={60}>
        <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white ring-1 ring-inset ring-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-14px_rgba(79,70,229,0.12)]">
          <div className="flex flex-col gap-3 border-b border-slate-200/80 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Recent Payment Invoices
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {filteredInvoices.length} of {invoices.length} invoices tracked
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative sm:w-56">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Filter invoices by track ID, customer, or website"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter track ID, site, TrxID..."
                  className="block w-full min-h-[36px] rounded-xl border border-slate-300 bg-white pl-8 pr-7 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear invoice filter"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 p-1 self-start sm:self-auto">
                {(
                  [
                    ['all', 'All'],
                    ['verified', 'Verified'],
                    ['pending', 'Pending'],
                  ] as const
                ).map(([st, label]) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`min-h-[30px] rounded-lg px-2.5 text-xs font-semibold transition-colors active:scale-[0.98] whitespace-nowrap ${
                      statusFilter === st
                        ? 'bg-white text-indigo-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredInvoices.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/70">
                <FileSearch className="h-7 w-7" aria-hidden="true" />
              </div>
              <p className="mt-3.5 font-display text-sm font-bold text-slate-900">
                No matching invoices found
              </p>
              <p className="mx-auto mt-1 max-w-xs text-xs text-slate-500">
                Clear the search keyword or create a fresh hosted checkout link above.
              </p>
              {query || statusFilter !== 'all' ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setStatusFilter('all');
                  }}
                  className="mt-4 inline-flex min-h-[36px] items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 active:scale-[0.98]"
                >
                  Clear Filter
                </button>
              ) : null}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredInvoices.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-col gap-3 p-4 transition-colors hover:bg-indigo-50/25 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-slate-900">
                        <HighlightText text={inv.track_id} query={query} />
                      </span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      {inv.method === 'USDT_BEP20' ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
                          <Coins className="h-3 w-3" aria-hidden="true" />
                          <span>USDT BEP20</span>
                        </span>
                      ) : (
                        <span className={`font-semibold ${PROVIDER_META[inv.provider].accentText}`}>
                          {PROVIDER_META[inv.provider].shortLabel}
                        </span>
                      )}
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      {renderStatus(inv.status)}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-indigo-700">
                        <HighlightText text={inv.source_site || 'BoostGrid'} query={query} />
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        <HighlightText text={inv.customer_name || 'Walk-in Customer'} query={query} />
                      </span>
                      {inv.matched_trx_id ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-slate-700">
                            {inv.method === 'USDT_BEP20' ? 'Tx ' : 'TrxID '}
                            <HighlightText
                              text={
                                inv.method === 'USDT_BEP20' && inv.matched_trx_id.length > 18
                                  ? `${inv.matched_trx_id.slice(0, 10)}...${inv.matched_trx_id.slice(-6)}`
                                  : inv.matched_trx_id
                              }
                              query={query}
                            />
                          </span>
                        </>
                      ) : null}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatRelativeTime(inv.created_at)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:justify-end shrink-0">
                    {inv.method === 'USDT_BEP20' && typeof inv.amount_usdt === 'number' ? (
                      <div className="mr-1 text-right">
                        <span className="block font-mono text-sm font-bold text-emerald-700 tabular-nums">
                          {formatUsdt(inv.amount_usdt)}
                        </span>
                        <span className="block font-mono text-[10px] text-slate-500 tabular-nums">
                          {formatBdt(inv.amount_bdt)}
                        </span>
                      </div>
                    ) : (
                      <span className="mr-1 font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {formatBdt(inv.amount_bdt)}
                      </span>
                    )}
                    <CopyButton
                      value={getAbsoluteCheckoutUrl(inv.id)}
                      label="Copy Link"
                      toastText={`Checkout link for ${inv.track_id} copied`}
                    />
                    <Link
                      href={`/pay/${inv.id}`}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 transition-[background-color,transform] duration-150 hover:bg-indigo-100 active:scale-[0.97] whitespace-nowrap"
                    >
                      <span>Checkout</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </ScrollReveal>
    </div>
  );
}
