'use client';

import { Inbox, RefreshCw, Search, Send, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import CopyButton from '@/components/CopyButton';
import HighlightText from '@/components/HighlightText';
import ScrollReveal from '@/components/ScrollReveal';
import { useToast } from '@/components/ToastProvider';
import { formatClientFetchError, readApiJson } from '@/lib/http-client';
import { formatBdt, formatRelativeTime, PROVIDER_META } from '@/lib/sms-parser';
import type { PayDeviceRecord, PaymentProvider, SmsLogRecord, SmsStatus } from '@/lib/types';

interface SmsLogsPanelProps {
  smsLogs: SmsLogRecord[];
  devices: Array<Omit<PayDeviceRecord, 'device_token_hash'>>;
  canSimulateSms?: boolean;
  initialQuery?: string;
  onRefresh: () => Promise<void>;
}

export default function SmsLogsPanel({
  smsLogs,
  devices,
  canSimulateSms = false,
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
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');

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
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: simProvider,
          amount_bdt: parsedAmount,
          trx_id: simTrxId.trim() || undefined,
          sender_number: simSender.trim() || undefined,
        }),
      });
      const { data, errorText } = await readApiJson<{
        ok?: boolean;
        sms?: SmsLogRecord;
        error?: string;
      }>(res);
      if (!res.ok || !data?.ok || !data.sms) {
        setSimMessage({ type: 'err', text: errorText || `Could not record test SMS (HTTP ${res.status}).` });
        return;
      }
      setSimTrxId('');
      const meta = PROVIDER_META[data.sms.provider as PaymentProvider] ?? PROVIDER_META.bkash;
      const msg = `Received ${meta.shortLabel} TrxID ${data.sms.trx_id} (${formatBdt(data.sms.amount_bdt)}).`;
      setSimMessage({ type: 'ok', text: msg });
      showToast(msg, 'success');
      await onRefresh();
    } catch (err) {
      setSimMessage({ type: 'err', text: formatClientFetchError(err, 'sending test SMS') });
    } finally {
      setSimLoading(false);
    }
  }

  async function handleSyncLogs() {
    setSyncError('');
    setSyncing(true);
    try {
      const res = await fetch('/api/sms', {
        credentials: 'include',
        cache: 'no-store',
      });
      const { data, errorText } = await readApiJson<{
        ok?: boolean;
        sms_logs?: SmsLogRecord[];
        error?: string;
      }>(res);
      if (!res.ok || !data?.ok) {
        setSyncError(errorText || `Could not sync SMS logs (HTTP ${res.status}).`);
        return;
      }
      await onRefresh();
    } catch (err) {
      setSyncError(formatClientFetchError(err, 'syncing SMS logs'));
    } finally {
      setSyncing(false);
    }
  }

  function renderStatusLabel(status: SmsStatus) {
    if (status === 'matched') {
      return <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30">Verified</span>;
    }
    if (status === 'manual') {
      return <span className="inline-flex items-center rounded-full bg-indigo-500/15 px-2 py-0.5 text-[11px] font-semibold text-indigo-300 ring-1 ring-indigo-500/30">Manual Match</span>;
    }
    if (status === 'unused') {
      return <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-500/30">Unmatched</span>;
    }
    return <span className="inline-flex items-center rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-zinc-400">Ignored</span>;
  }

  return (
    <div className="space-y-6">
      {/* Admin-only Live SMS Ingest Test Bar */}
      {canSimulateSms ? (
        <ScrollReveal>
          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-sm">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-bold text-white">
                  Test Live SMS Auto-Verification
                </h2>
                <span className="inline-flex items-center rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-300 ring-1 ring-indigo-500/30 whitespace-nowrap shrink-0">
                  Instant
                </span>
              </div>
              <p className="mt-0.5 text-xs text-zinc-400">
                Simulate an incoming bKash, Nagad, or Rocket SMS from a paired Android device to test automatic TrxID matching.
              </p>
            </div>
          </div>

          <form onSubmit={handleSimulateSms} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label htmlFor="sim-provider" className="block text-xs font-medium text-zinc-300">
                Provider
              </label>
              <select
                id="sim-provider"
                value={simProvider}
                onChange={(e) => setSimProvider(e.target.value as PaymentProvider)}
                className="mt-1 block w-full min-h-[42px] rounded-xl border border-white/10 bg-[#0f111a] px-3 text-sm text-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
              >
                <option value="bkash">bKash</option>
                <option value="nagad">Nagad</option>
                <option value="rocket">Rocket</option>
              </select>
            </div>

            <div>
              <label htmlFor="sim-amount" className="block text-xs font-medium text-zinc-300">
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
                className="mt-1 block w-full min-h-[42px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-sm text-white tabular-nums focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
              />
            </div>

            <div>
              <label htmlFor="sim-trx" className="block text-xs font-medium text-zinc-300">
                Custom TrxID (optional)
              </label>
              <input
                id="sim-trx"
                type="text"
                value={simTrxId}
                onChange={(e) => setSimTrxId(e.target.value.toUpperCase())}
                placeholder="Auto-generated"
                className="mt-1 block w-full min-h-[42px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-sm uppercase text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
              />
            </div>

            <div>
              <label htmlFor="sim-device" className="block text-xs font-medium text-zinc-300">
                Android Device
              </label>
              <select
                id="sim-device"
                value={simDeviceId || devices[0]?.id || ''}
                onChange={(e) => setSimDeviceId(e.target.value)}
                className="mt-1 block w-full min-h-[42px] rounded-xl border border-white/10 bg-[#0f111a] px-3 text-sm text-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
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
                className="inline-flex w-full min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20 transition-[transform,filter] duration-150 hover:brightness-110 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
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
                simMessage.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {simMessage.text}
            </p>
          ) : null}
          </section>
        </ScrollReveal>
      ) : null}

      {/* SMS Logs Table & Quick Search Filter */}
      <ScrollReveal delayMs={60}>
        <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] backdrop-blur-sm">
          <div className="flex flex-col gap-3 border-b border-white/10 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-bold text-white">
                  Incoming SMS Logs
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30 whitespace-nowrap shrink-0">
                  <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  </span>
                  <span>Live</span>
                </span>
              </div>
              <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
                {filtered.length} of {smsLogs.length} entries shown
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="relative flex-1 sm:w-60 sm:flex-none">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search TrxID or sender number"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search TrxID, sender, invoice..."
                  className="block w-full min-h-[38px] rounded-xl border border-white/10 bg-white/[0.04] pl-9 pr-8 text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear SMS search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/40 p-1">
                {(['all', 'bkash', 'nagad', 'rocket'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setProviderFilter(p)}
                    className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors active:scale-[0.98] whitespace-nowrap ${
                      providerFilter === p
                        ? 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/30'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {p === 'all' ? 'All' : PROVIDER_META[p].shortLabel}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/40 p-1">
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
                        ? 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/30'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleSyncLogs}
                disabled={syncing}
                aria-label="Refresh SMS logs"
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-semibold text-zinc-200 hover:bg-white/[0.08] active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{syncing ? 'Syncing...' : 'Sync'}</span>
              </button>
            </div>
          </div>

          {syncError ? (
            <div className="border-b border-rose-500/20 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-300 sm:px-5">
              {syncError}
            </div>
          ) : null}

          {filtered.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-500/30">
                <Inbox className="h-7 w-7" aria-hidden="true" />
              </div>
              <p className="mt-3.5 font-display text-sm font-bold text-white">
                {smsLogs.length === 0 ? 'No incoming SMS logs yet' : 'No SMS records match your filter'}
              </p>
              <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-zinc-400">
                {canSimulateSms
                  ? 'Try clearing your search keyword or push a test SMS above to inspect real-time TrxID matching.'
                  : 'Verified incoming mobile wallet alerts for your merchant account will stream here automatically.'}
              </p>
              {(query || providerFilter !== 'all' || statusFilter !== 'all') ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setProviderFilter('all');
                    setStatusFilter('all');
                  }}
                  className="mt-4 inline-flex min-h-[36px] items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/15 px-3.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 active:scale-[0.98]"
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
                  <thead className="border-b border-white/10 bg-white/[0.04] text-zinc-400">
                    <tr>
                      <th className="px-4 py-3 font-semibold">TrxID</th>
                      <th className="px-4 py-3 font-semibold">Provider &amp; Sender</th>
                      <th className="px-4 py-3 font-semibold text-right">Amount</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Received</th>
                      <th className="px-4 py-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filtered.map((row) => (
                      <tr key={row.id} className="hover:bg-white/[0.04] transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-mono font-semibold text-white">
                            <HighlightText text={row.trx_id} query={query} />
                          </div>
                          {row.matched_invoice_id ? (
                            <div className="mt-0.5 font-mono text-[11px] text-zinc-400">
                              Invoice: <HighlightText text={row.matched_invoice_id} query={query} />
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5 text-zinc-200">
                            <span className={`font-semibold ${(PROVIDER_META[row.provider] ?? PROVIDER_META.bkash).accentText}`}>
                              {(PROVIDER_META[row.provider] ?? PROVIDER_META.bkash).shortLabel}
                            </span>
                            <span aria-hidden="true" className="text-zinc-700">·</span>
                            <span className="font-mono text-zinc-300">
                              <HighlightText text={row.sender_number} query={query} />
                            </span>
                          </div>
                          <p className="mt-0.5 max-w-md truncate text-[11px] text-zinc-500" title={row.raw_body}>
                            <HighlightText text={row.raw_body} query={query} />
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-white tabular-nums">
                          {formatBdt(row.amount_bdt)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">{renderStatusLabel(row.status)}</td>
                        <td className="px-4 py-3 font-mono text-zinc-400 tabular-nums whitespace-nowrap">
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
              <div className="divide-y divide-white/[0.06] md:hidden">
                {filtered.map((row) => (
                  <div key={row.id} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-mono text-sm font-bold text-white">
                          <HighlightText text={row.trx_id} query={query} />
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
                          <span className={`font-semibold ${(PROVIDER_META[row.provider] ?? PROVIDER_META.bkash).accentText}`}>
                            {(PROVIDER_META[row.provider] ?? PROVIDER_META.bkash).shortLabel}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-zinc-300">
                            <HighlightText text={row.sender_number} query={query} />
                          </span>
                          <span aria-hidden="true">·</span>
                          {renderStatusLabel(row.status)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-sm font-bold text-white tabular-nums">
                          {formatBdt(row.amount_bdt)}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-zinc-400 tabular-nums">
                          {formatRelativeTime(row.received_at)}
                        </div>
                      </div>
                    </div>
                    <p className="mt-2 line-clamp-2 text-xs text-zinc-400">
                      <HighlightText text={row.raw_body} query={query} />
                    </p>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-zinc-500 truncate">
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
