'use client';

import { Inbox, RefreshCw, Search, Send, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import CopyButton from '@/components/CopyButton';
import HighlightText from '@/components/HighlightText';
import ScrollReveal from '@/components/ScrollReveal';
import { useToast } from '@/components/ToastProvider';
import { formatBdt, formatRelativeTime, PROVIDER_META } from '@/lib/sms-parser';
import type { PayDeviceRecord, PaymentProvider, SmsLogRecord, SmsStatus } from '@/lib/types';

interface SmsLogsPanelProps {
  smsLogs: SmsLogRecord[];
  devices: Array<Omit<PayDeviceRecord, 'device_token_hash'>>;
  initialQuery?: string;
  onRefresh: () => Promise<void>;
}

export default function SmsLogsPanel({
  smsLogs,
  devices,
  initialQuery = '',
  onRefresh,
}: SmsLogsPanelProps) {
  const { showToast } = useToast();
  const [providerFilter, setProviderFilter] = useState<'all' | PaymentProvider>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | SmsStatus>('all');
  const [query, setQuery] = useState(initialQuery);

  const [simProvider, setSimProvider] = useState<PaymentProvider>('bkash');
  const [simAmount, setSimAmount] = useState('1500');
  const [simTrxId, setSimTrxId] = useState('');
  const [simSender, setSimSender] = useState('01718223344');
  const [simDeviceId, setSimDeviceId] = useState(devices[0]?.id ?? '');
  const [simLoading, setSimLoading] = useState(false);
  const [simMessage, setSimMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return smsLogs.filter((row) => {
      if (providerFilter !== 'all' && row.provider !== providerFilter) return false;
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (q) {
        const hay = `${row.trx_id} ${row.sender_number} ${row.raw_body} ${row.matched_invoice_id ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [smsLogs, providerFilter, statusFilter, query]);

  async function handleSimulateSms(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSimMessage(null);
    const targetDevice = simDeviceId || devices[0]?.id;
    if (!targetDevice) {
      setSimMessage({ type: 'err', text: 'Register an Android device first to receive SMS.' });
      return;
    }
    const parsedAmount = Number.parseFloat(simAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setSimMessage({ type: 'err', text: 'Enter a valid BDT amount greater than 0.' });
      return;
    }

    setSimLoading(true);
    try {
      const res = await fetch(`/api/merchant/devices/${encodeURIComponent(targetDevice)}/simulate-sms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: simProvider,
          amount_bdt: parsedAmount,
          trx_id: simTrxId.trim() || undefined,
          sender_number: simSender.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setSimMessage({ type: 'err', text: data.error || 'Could not record test SMS.' });
        return;
      }
      setSimTrxId('');
      const msg = `Received ${PROVIDER_META[data.sms.provider as PaymentProvider].shortLabel} TrxID ${data.sms.trx_id} (${formatBdt(data.sms.amount_bdt)}).`;
      setSimMessage({ type: 'ok', text: msg });
      showToast(msg, 'success');
      await onRefresh();
    } catch {
      setSimMessage({ type: 'err', text: 'Network error while sending test SMS.' });
    } finally {
      setSimLoading(false);
    }
  }

  function renderStatusLabel(status: SmsStatus) {
    if (status === 'matched') {
      return <span className="font-semibold text-emerald-700">Verified</span>;
    }
    if (status === 'manual') {
      return <span className="font-semibold text-indigo-700">Manual Match</span>;
    }
    if (status === 'unused') {
      return <span className="font-semibold text-amber-700">Unmatched</span>;
    }
    return <span className="font-medium text-slate-500">Ignored</span>;
  }

  return (
    <div className="space-y-6">
      {/* Live SMS Ingest Test Bar */}
      <ScrollReveal>
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 ring-1 ring-inset ring-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-14px_rgba(79,70,229,0.12)]">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Test Live SMS Auto-Verification
                </h2>
                <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-200/70 whitespace-nowrap shrink-0">
                  Instant
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                Simulate an incoming bKash, Nagad, or Rocket SMS from a paired Android device to test automatic TrxID matching.
              </p>
            </div>
          </div>

          <form onSubmit={handleSimulateSms} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label htmlFor="sim-provider" className="block text-xs font-medium text-slate-700">
                Provider
              </label>
              <select
                id="sim-provider"
                value={simProvider}
                onChange={(e) => setSimProvider(e.target.value as PaymentProvider)}
                className="mt-1 block w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                <option value="bkash">bKash</option>
                <option value="nagad">Nagad</option>
                <option value="rocket">Rocket</option>
              </select>
            </div>

            <div>
              <label htmlFor="sim-amount" className="block text-xs font-medium text-slate-700">
                Amount (BDT)
              </label>
              <input
                id="sim-amount"
                type="number"
                step="0.01"
                min="1"
                required
                value={simAmount}
                onChange={(e) => setSimAmount(e.target.value)}
                className="mt-1 block w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label htmlFor="sim-trx" className="block text-xs font-medium text-slate-700">
                Custom TrxID (optional)
              </label>
              <input
                id="sim-trx"
                type="text"
                value={simTrxId}
                onChange={(e) => setSimTrxId(e.target.value.toUpperCase())}
                placeholder="Auto-generated"
                className="mt-1 block w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm uppercase text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label htmlFor="sim-device" className="block text-xs font-medium text-slate-700">
                Android Device
              </label>
              <select
                id="sim-device"
                value={simDeviceId || devices[0]?.id || ''}
                onChange={(e) => setSimDeviceId(e.target.value)}
                className="mt-1 block w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.device_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={simLoading}
                className="inline-flex w-full min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-600/20 transition-[transform,filter] duration-150 hover:brightness-105 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{simLoading ? 'Sending...' : 'Push Test SMS'}</span>
              </button>
            </div>
          </form>

          {simMessage ? (
            <p
              role="status"
              className={`mt-3 text-xs font-medium ${
                simMessage.type === 'ok' ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {simMessage.text}
            </p>
          ) : null}
        </section>
      </ScrollReveal>

      {/* SMS Logs Table & Quick Search Filter */}
      <ScrollReveal delayMs={60}>
        <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white ring-1 ring-inset ring-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-14px_rgba(79,70,229,0.12)]">
          <div className="flex flex-col gap-3 border-b border-slate-200/80 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Incoming SMS Logs
                </h2>
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70 whitespace-nowrap shrink-0">
                  <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-600" />
                  </span>
                  <span>Live</span>
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {filtered.length} of {smsLogs.length} entries shown
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="relative flex-1 sm:w-60 sm:flex-none">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search TrxID or sender number"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search TrxID, sender, invoice..."
                  className="block w-full min-h-[38px] rounded-xl border border-slate-300 bg-white pl-9 pr-8 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear SMS search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
                {(['all', 'bkash', 'nagad', 'rocket'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setProviderFilter(p)}
                    className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors active:scale-[0.98] whitespace-nowrap ${
                      providerFilter === p
                        ? 'bg-white text-indigo-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {p === 'all' ? 'All' : PROVIDER_META[p].shortLabel}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
                {(
                  [
                    ['all', 'All'],
                    ['unused', 'Unmatched'],
                    ['matched', 'Verified'],
                  ] as const
                ).map(([st, label]) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors active:scale-[0.98] whitespace-nowrap ${
                      statusFilter === st
                        ? 'bg-white text-indigo-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => onRefresh()}
                aria-label="Refresh SMS logs"
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-[0.98] whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sync</span>
              </button>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/70">
                <Inbox className="h-7 w-7" aria-hidden="true" />
              </div>
              <p className="mt-3.5 font-display text-sm font-bold text-slate-900">
                No SMS records match your filter
              </p>
              <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
                Try clearing your search keyword or push a test SMS above to inspect real-time TrxID matching.
              </p>
              {(query || providerFilter !== 'all' || statusFilter !== 'all') ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setProviderFilter('all');
                    setStatusFilter('all');
                  }}
                  className="mt-4 inline-flex min-h-[36px] items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 active:scale-[0.98]"
                >
                  Reset Filters
                </button>
              ) : null}
            </div>
          ) : (
            <>
              {/* Desktop High-Density Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/80 text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-semibold">TrxID</th>
                      <th className="px-4 py-3 font-semibold">Provider &amp; Sender</th>
                      <th className="px-4 py-3 font-semibold text-right">Amount</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Received</th>
                      <th className="px-4 py-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((row) => (
                      <tr key={row.id} className="hover:bg-indigo-50/30 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-mono font-semibold text-slate-900">
                            <HighlightText text={row.trx_id} query={query} />
                          </div>
                          {row.matched_invoice_id ? (
                            <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                              Invoice: <HighlightText text={row.matched_invoice_id} query={query} />
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5 text-slate-800">
                            <span className={`font-semibold ${PROVIDER_META[row.provider].accentText}`}>
                              {PROVIDER_META[row.provider].shortLabel}
                            </span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="font-mono text-slate-600">
                              <HighlightText text={row.sender_number} query={query} />
                            </span>
                          </div>
                          <p className="mt-0.5 max-w-md truncate text-[11px] text-slate-500" title={row.raw_body}>
                            <HighlightText text={row.raw_body} query={query} />
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {formatBdt(row.amount_bdt)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">{renderStatusLabel(row.status)}</td>
                        <td className="px-4 py-3 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                          {formatRelativeTime(row.received_at)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <CopyButton
                            value={row.trx_id}
                            label="Copy TrxID"
                            toastText={`TrxID ${row.trx_id} copied`}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Touch-First List Rows */}
              <div className="divide-y divide-slate-100 md:hidden">
                {filtered.map((row) => (
                  <div key={row.id} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-mono text-sm font-bold text-slate-900">
                          <HighlightText text={row.trx_id} query={query} />
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                          <span className={`font-semibold ${PROVIDER_META[row.provider].accentText}`}>
                            {PROVIDER_META[row.provider].shortLabel}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">
                            <HighlightText text={row.sender_number} query={query} />
                          </span>
                          <span aria-hidden="true">·</span>
                          {renderStatusLabel(row.status)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {formatBdt(row.amount_bdt)}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                          {formatRelativeTime(row.received_at)}
                        </div>
                      </div>
                    </div>
                    <p className="mt-2 line-clamp-2 text-xs text-slate-500">
                      <HighlightText text={row.raw_body} query={query} />
                    </p>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-slate-500 truncate">
                        {row.matched_invoice_id ? `Invoice ${row.matched_invoice_id}` : 'Awaiting checkout verify'}
                      </span>
                      <CopyButton
                        value={row.trx_id}
                        label="Copy TrxID"
                        toastText={`TrxID ${row.trx_id} copied`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </ScrollReveal>
    </div>
  );
}
