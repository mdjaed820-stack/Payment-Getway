'use client';

import {
  AlertCircle,
  CheckCircle2,
  Globe,
  KeyRound,
  Loader2,
  Plus,
  RotateCw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import CopyButton from '@/components/CopyButton';
import HighlightText from '@/components/HighlightText';
import ScrollReveal from '@/components/ScrollReveal';
import { useToast } from '@/components/ToastProvider';
import { formatClientFetchError, readApiJson } from '@/lib/http-client';
import { formatRelativeTime } from '@/lib/sms-parser';
import type { ApiKeyRecord, MerchantOverviewResponse, PayDeviceRecord, WebhookLogRecord } from '@/lib/types';

interface ApiWebhooksPanelProps {
  merchant: MerchantOverviewResponse['merchant'];
  apiKeys: Array<Omit<ApiKeyRecord, 'key_hash'>>;
  devices: Array<Omit<PayDeviceRecord, 'device_token_hash'>>;
  webhookLogs: WebhookLogRecord[];
  initialQuery?: string;
  onRefresh: () => Promise<void>;
}

const SITE_PRESETS = ['BoostGrid', 'PassDesk', 'TeleSync Cloud', 'Auto Web Delivery'];

export default function ApiWebhooksPanel({
  merchant,
  apiKeys,
  devices,
  webhookLogs,
  initialQuery = '',
  onRefresh,
}: ApiWebhooksPanelProps) {
  const { showToast } = useToast();
  const [siteQuery, setSiteQuery] = useState(initialQuery);
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [revealedKey, setRevealedKey] = useState<{ label: string; key: string } | null>(null);
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyFeedback, setKeyFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [businessName, setBusinessName] = useState(merchant.business_name);
  const [bkashNumber, setBkashNumber] = useState(merchant.bkash_number);
  const [nagadNumber, setNagadNumber] = useState(merchant.nagad_number);
  const [rocketNumber, setRocketNumber] = useState(merchant.rocket_number);
  const [webhookUrl, setWebhookUrl] = useState(merchant.webhook_url);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [resendingId, setResendingId] = useState<string | null>(null);
  const [webhookFeedback, setWebhookFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const primaryDevice = devices.find((d) => d.status === 'online') ?? devices[0];
  const activeKeysCount = apiKeys.filter((k) => k.status === 'active').length;
  const failedCount = webhookLogs.filter((w) => w.status === 'failed').length;

  const filteredKeys = useMemo(() => {
    const q = siteQuery.trim().toLowerCase();
    if (!q) return apiKeys;
    return apiKeys.filter((k) => `${k.label} ${k.key_prefix} ${k.status}`.toLowerCase().includes(q));
  }, [apiKeys, siteQuery]);

  async function issueKeyForLabel(label: string) {
    setKeyFeedback(null);
    const clean = label.trim();
    if (clean.length < 2) {
      setKeyFeedback({ type: 'err', text: 'Enter a website or app name (at least 2 characters).' });
      return;
    }
    setKeyBusy(true);
    try {
      const res = await fetch('/api/merchant/api-keys', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: clean }),
      });
      const { data, errorText } = await readApiJson<{ ok?: boolean; raw_key?: string; error?: string }>(res);
      if (!res.ok || !data?.ok || !data.raw_key) {
        setKeyFeedback({ type: 'err', text: errorText || `Could not issue API key (HTTP ${res.status}).` });
        return;
      }
      setRevealedKey({ label: clean, key: data.raw_key });
      setNewKeyLabel('');
      setKeyFeedback({
        type: 'ok',
        text: `Issued X-API-Key for "${clean}". Copy and save it now—for your security it will not be shown again.`,
      });
      showToast(`Issued X-API-Key for ${clean}`, 'success');
      await onRefresh();
    } catch (err) {
      setKeyFeedback({ type: 'err', text: formatClientFetchError(err, 'generating API key') });
    } finally {
      setKeyBusy(false);
    }
  }

  async function handleGenerateKey(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await issueKeyForLabel(newKeyLabel);
  }

  async function handleRotateKey(key: Omit<ApiKeyRecord, 'key_hash'>) {
    setKeyFeedback(null);
    setKeyBusy(true);
    try {
      const baseLabel = key.label.replace(/\s*\(Rotated\)$/i, '');
      const res = await fetch('/api/merchant/api-keys', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: baseLabel, rotate_key_id: key.id }),
      });
      const { data, errorText } = await readApiJson<{ ok?: boolean; raw_key?: string; error?: string }>(res);
      if (!res.ok || !data?.ok || !data.raw_key) {
        setKeyFeedback({ type: 'err', text: errorText || `Could not rotate API key (HTTP ${res.status}).` });
        return;
      }
      setRevealedKey({ label: baseLabel, key: data.raw_key });
      setKeyFeedback({
        type: 'ok',
        text: `Rotated X-API-Key for "${baseLabel}". Previous key revoked immediately.`,
      });
      showToast(`Rotated API key for ${baseLabel}`, 'success');
      await onRefresh();
    } catch (err) {
      setKeyFeedback({ type: 'err', text: formatClientFetchError(err, 'rotating API key') });
    } finally {
      setKeyBusy(false);
    }
  }

  async function handleRevokeKey(keyId: string, label: string) {
    setKeyFeedback(null);
    setKeyBusy(true);
    try {
      const res = await fetch(`/api/merchant/api-keys/${encodeURIComponent(keyId)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const { data, errorText } = await readApiJson<{ ok?: boolean; error?: string }>(res);
      if (!res.ok || !data?.ok) {
        setKeyFeedback({ type: 'err', text: errorText || `Could not revoke API key (HTTP ${res.status}).` });
        return;
      }
      setKeyFeedback({ type: 'ok', text: `Revoked X-API-Key for "${label}".` });
      showToast(`Revoked key for ${label}`, 'info');
      await onRefresh();
    } catch (err) {
      setKeyFeedback({ type: 'err', text: formatClientFetchError(err, 'revoking API key') });
    } finally {
      setKeyBusy(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSettingsMsg(null);
    setSavingSettings(true);
    try {
      const res = await fetch('/api/merchant/settings', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business_name: businessName.trim(),
          bkash_number: bkashNumber.trim(),
          nagad_number: nagadNumber.trim(),
          rocket_number: rocketNumber.trim(),
          webhook_url: webhookUrl.trim(),
        }),
      });
      const { data, errorText } = await readApiJson<{ ok?: boolean; error?: string }>(res);
      if (!res.ok || !data?.ok) {
        setSettingsMsg({ type: 'err', text: errorText || `Failed to save merchant settings (HTTP ${res.status}).` });
        return;
      }
      setSettingsMsg({ type: 'ok', text: 'Personal wallet numbers and webhook URL updated.' });
      showToast('Wallet & webhook settings saved', 'success');
      await onRefresh();
    } catch (err) {
      setSettingsMsg({ type: 'err', text: formatClientFetchError(err, 'saving settings') });
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleResendWebhook(log: WebhookLogRecord) {
    setWebhookFeedback(null);
    setResendingId(log.id);
    try {
      const res = await fetch(`/api/merchant/webhooks/${encodeURIComponent(log.id)}/resend`, {
        method: 'POST',
        credentials: 'include',
      });
      const { data: json, errorText } = await readApiJson<{
        ok?: boolean;
        webhook?: WebhookLogRecord;
        error?: string;
      }>(res);
      if (!res.ok || !json?.ok || !json.webhook) {
        const msg = errorText || `Could not resend webhook delivery (HTTP ${res.status}).`;
        setWebhookFeedback({
          type: 'err',
          text: msg,
        });
        showToast(msg, 'error');
        return;
      }
      const updated = json.webhook;
      if (updated.status === 'delivered') {
        const msg = `Webhook re-delivered to ${updated.source_site} (HTTP ${updated.http_status}, attempt #${updated.attempt_count}).`;
        setWebhookFeedback({ type: 'ok', text: msg });
        showToast(`Re-delivered webhook to ${updated.source_site}`, 'success');
      } else {
        const msg = `Retry #${updated.attempt_count} to ${updated.source_site} returned HTTP ${updated.http_status || 'timeout'}. Check that your callback URL is online.`;
        setWebhookFeedback({ type: 'err', text: msg });
        showToast(`Retry failed for ${updated.source_site}`, 'error');
      }
      await onRefresh();
    } catch (err) {
      setWebhookFeedback({ type: 'err', text: formatClientFetchError(err, 'resending webhook') });
    } finally {
      setResendingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Connected Websites / Multi-Site API Keys */}
      <ScrollReveal>
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-bold text-white">
                  Connected Websites &amp; API Keys
                </h2>
                <span className="inline-flex items-center rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-300 ring-1 ring-indigo-500/30 whitespace-nowrap shrink-0">
                  Multi-Site
                </span>
              </div>
              <p className="mt-0.5 text-xs text-zinc-400">
                Issue a dedicated <span className="font-mono text-zinc-200">X-API-Key</span> per website—all sharing your verified SIM sync feed with zero duplicate records.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs shrink-0">
              <Smartphone className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <div className="leading-tight">
                <p className="font-semibold text-emerald-200">
                  SIM Sync Feed: {primaryDevice ? primaryDevice.device_name : 'Managed Gateway'}
                </p>
                <p className="text-[11px] text-emerald-400/90 tabular-nums">
                  {activeKeysCount} active sites · Shared auto-verify
                </p>
              </div>
            </div>
          </div>

          {/* Quick Site Presets + Filter */}
          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-zinc-500">Quick-fill:</span>
              {SITE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setNewKeyLabel(preset)}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-xs font-medium text-zinc-300 transition-[background-color,border-color,color,transform] duration-150 hover:border-indigo-400/40 hover:bg-indigo-500/15 hover:text-indigo-200 active:scale-[0.97] whitespace-nowrap"
                >
                  <Globe className="h-3 w-3" aria-hidden="true" />
                  <span>{preset}</span>
                </button>
              ))}
            </div>

            <div className="relative sm:w-52">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
              <input
                type="search"
                aria-label="Filter connected websites"
                value={siteQuery}
                onChange={(e) => setSiteQuery(e.target.value)}
                placeholder="Filter sites..."
                className="block w-full min-h-[34px] rounded-xl border border-white/10 bg-white/[0.04] pl-8 pr-7 text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
              />
              {siteQuery ? (
                <button
                  type="button"
                  onClick={() => setSiteQuery('')}
                  aria-label="Clear site filter"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:text-white"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>

          <form onSubmit={handleGenerateKey} className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              aria-label="Website or application name for new X-API-Key"
              value={newKeyLabel}
              onChange={(e) => setNewKeyLabel(e.target.value)}
              placeholder="Website name (e.g. BoostGrid, PassDesk, TeleSync Cloud)"
              className="flex-1 min-h-[42px] rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
            />
            <button
              type="submit"
              disabled={keyBusy}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20 transition-[transform,filter] duration-150 hover:brightness-110 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Issue Site API Key</span>
            </button>
          </form>

          {revealedKey ? (
            <div className="mt-4 rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-indigo-200">
                    One-Time X-API-Key for {revealedKey.label} — Copy Now
                  </p>
                  <p className="mt-1 break-all font-mono text-xs font-semibold text-white">
                    {revealedKey.key}
                  </p>
                </div>
                <CopyButton
                  value={revealedKey.key}
                  label="Copy X-API-Key"
                  toastText={`API key for ${revealedKey.label} copied`}
                  size="md"
                />
              </div>
            </div>
          ) : null}

          {keyFeedback ? (
            <p
              role="status"
              className={`mt-3 text-xs font-medium ${
                keyFeedback.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {keyFeedback.text}
            </p>
          ) : null}

          {/* Connected Sites List */}
          <div className="mt-5 divide-y divide-white/[0.06] border-t border-white/10">
            {filteredKeys.map((key) => {
              const isActive = key.status === 'active';
              return (
                <div
                  key={key.id}
                  className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      aria-hidden="true"
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        isActive
                          ? 'bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-500/30'
                          : 'bg-white/[0.04] text-zinc-500'
                      }`}
                    >
                      <KeyRound className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-white truncate">
                          <HighlightText text={key.label} query={siteQuery} />
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${
                            isActive
                              ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'
                              : 'bg-white/[0.06] text-zinc-400 ring-white/10'
                          }`}
                        >
                          {isActive ? <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> : null}
                          <span>{isActive ? 'Active' : 'Revoked'}</span>
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-xs text-zinc-400 tabular-nums">
                        <span className="text-zinc-200">
                          <HighlightText text={key.key_prefix} query={siteQuery} />••••••••••••
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{key.requests_today} calls today</span>
                        <span aria-hidden="true">·</span>
                        <span>{key.last_used_at ? `Used ${formatRelativeTime(key.last_used_at)}` : 'Ready to connect'}</span>
                      </div>
                    </div>
                  </div>

                  {isActive ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={keyBusy}
                        onClick={() => handleRotateKey(key)}
                        aria-label={`Rotate API key for ${key.label}`}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs font-semibold text-zinc-200 hover:bg-white/[0.08] active:scale-[0.97] transition-[background-color,transform] whitespace-nowrap"
                      >
                        <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Rotate</span>
                      </button>
                      <button
                        type="button"
                        disabled={keyBusy}
                        onClick={() => handleRevokeKey(key.id, key.label)}
                        aria-label={`Revoke API key for ${key.label}`}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 active:scale-[0.97] transition-[background-color,transform] whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Revoke</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      </ScrollReveal>

      {/* Personal Receiving Numbers & Outbound Webhook */}
      <ScrollReveal delayMs={50}>
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-sm">
          <h2 className="font-display text-base font-bold text-white">
            Personal Wallet Numbers &amp; Outbound Webhook
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Displayed on your hosted <span className="font-mono text-zinc-200">/pay/[invoice_id]</span> checkout card and notified instantly after secure TrxID verification.
          </p>

          <form onSubmit={handleSaveSettings} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="merchant-biz" className="block text-xs font-medium text-zinc-300">
                Merchant Display Name
              </label>
              <input
                id="merchant-biz"
                type="text"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="mt-1 block w-full min-h-[42px] rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
              />
            </div>

            <div>
              <label htmlFor="merchant-webhook" className="block text-xs font-medium text-zinc-300">
                Default Outbound Webhook URL (HTTPS)
              </label>
              <input
                id="merchant-webhook"
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://yourstore.com/webhooks/takapulse"
                className="mt-1 block w-full min-h-[42px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
              />
            </div>

            <div>
              <label htmlFor="merchant-bkash" className="block text-xs font-medium text-zinc-300">
                bKash Personal Number
              </label>
              <input
                id="merchant-bkash"
                type="tel"
                value={bkashNumber}
                onChange={(e) => setBkashNumber(e.target.value)}
                placeholder="017XXXXXXXX"
                className="mt-1 block w-full min-h-[42px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
              />
            </div>

            <div>
              <label htmlFor="merchant-nagad" className="block text-xs font-medium text-zinc-300">
                Nagad Personal Number
              </label>
              <input
                id="merchant-nagad"
                type="tel"
                value={nagadNumber}
                onChange={(e) => setNagadNumber(e.target.value)}
                placeholder="018XXXXXXXX"
                className="mt-1 block w-full min-h-[42px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
              />
            </div>

            <div>
              <label htmlFor="merchant-rocket" className="block text-xs font-medium text-zinc-300">
                Rocket Personal Number (12 digits)
              </label>
              <input
                id="merchant-rocket"
                type="tel"
                value={rocketNumber}
                onChange={(e) => setRocketNumber(e.target.value)}
                placeholder="019XXXXXXXXX"
                className="mt-1 block w-full min-h-[42px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex w-full min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20 transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{savingSettings ? 'Saving...' : 'Save Wallet & Webhook Settings'}</span>
              </button>
            </div>
          </form>

          {settingsMsg ? (
            <p
              role="status"
              className={`mt-3 text-xs font-medium ${
                settingsMsg.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {settingsMsg.text}
            </p>
          ) : null}
        </section>
      </ScrollReveal>

      {/* Outbound Signed Webhook Delivery & Retry Queue */}
      <ScrollReveal delayMs={80}>
        <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] backdrop-blur-sm">
          <div className="flex flex-col gap-2 border-b border-white/10 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Webhook Delivery &amp; Retry Queue
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Every <span className="font-mono text-zinc-200">payment.verified</span> callback includes an{' '}
                <span className="font-mono text-zinc-200">X-TakaPulse-Signature</span> header. Retry failed deliveries with 1 click.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {failedCount > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/15 px-2.5 py-1 text-xs font-semibold text-rose-300 tabular-nums">
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{failedCount} failed</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Verified</span>
                </span>
              )}
            </div>
          </div>

          {webhookFeedback ? (
            <div
              role="status"
              className={`mx-5 mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                webhookFeedback.type === 'ok'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
              }`}
            >
              {webhookFeedback.text}
            </div>
          ) : null}

          {webhookLogs.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-400">
              No webhooks dispatched yet. Verified payments will log signed callback deliveries here.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {webhookLogs.map((log) => {
                const isFailed = log.status === 'failed';
                const isBusy = resendingId === log.id;
                return (
                  <div
                    key={log.id}
                    className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-white/[0.03] lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-white">{log.source_site || 'Merchant Site'}</span>
                        <span aria-hidden="true" className="text-zinc-700">·</span>
                        <span className="font-mono font-semibold text-zinc-300">{log.event_type}</span>
                        <span aria-hidden="true" className="text-zinc-700">·</span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ring-1 ${
                            isFailed
                              ? 'bg-rose-500/15 text-rose-300 ring-rose-500/30'
                              : 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'
                          }`}
                        >
                          {isFailed ? (
                            <AlertCircle className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>
                            {isFailed ? 'Failed' : 'Delivered'} (HTTP {log.http_status || 'ERR'})
                          </span>
                        </span>
                        <span aria-hidden="true" className="text-zinc-700">·</span>
                        <span className="font-mono text-zinc-400 tabular-nums">
                          Attempt #{log.attempt_count} · {formatRelativeTime(log.created_at)}
                        </span>
                      </div>

                      <p className="truncate font-mono text-[11px] text-zinc-400">{log.target_url}</p>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                        <span className="font-mono text-zinc-300">Invoice: {log.invoice_id ?? '—'}</span>
                        {log.signature_header ? (
                          <>
                            <span aria-hidden="true" className="text-zinc-700">·</span>
                            <span className="inline-flex items-center gap-1 font-medium text-indigo-300">
                              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                              <span>Signed (X-TakaPulse-Signature)</span>
                            </span>
                          </>
                        ) : null}
                        {log.response_snippet ? (
                          <>
                            <span aria-hidden="true" className="text-zinc-700">·</span>
                            <span className="truncate text-zinc-500">{log.response_snippet}</span>
                          </>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleResendWebhook(log)}
                        className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-[transform,filter,background-color] duration-150 active:scale-[0.97] whitespace-nowrap disabled:opacity-60 ${
                          isFailed
                            ? 'bg-gradient-to-r from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/20 hover:brightness-110'
                            : 'border border-white/10 bg-white/[0.04] text-zinc-200 hover:bg-white/[0.08]'
                        }`}
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{isBusy ? 'Sending...' : 'Resend Webhook'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </ScrollReveal>
    </div>
  );
}
