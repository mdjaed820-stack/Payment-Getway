'use client';

import { Battery, Plus, RotateCw, Smartphone, Wifi, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { useBranding } from '@/components/BrandingProvider';
import CopyButton from '@/components/CopyButton';
import ScrollReveal from '@/components/ScrollReveal';
import { useToast } from '@/components/ToastProvider';
import { formatClientFetchError, readApiJson } from '@/lib/http-client';
import { formatRelativeTime } from '@/lib/sms-parser';
import type { PayDeviceRecord } from '@/lib/types';

interface AndroidBridgePanelProps {
  devices: Array<Omit<PayDeviceRecord, 'device_token_hash'>>;
  webhookEndpoint: string;
  heartbeatEndpoint: string;
  onRefresh: () => Promise<void>;
}

export default function AndroidBridgePanel({
  devices,
  webhookEndpoint,
  heartbeatEndpoint,
  onRefresh,
}: AndroidBridgePanelProps) {
  const { showToast } = useToast();
  const { resolvedOrigin } = useBranding();
  const liveWebhookEndpoint = resolvedOrigin ? `${resolvedOrigin}/api/webhook/sms` : webhookEndpoint;
  const liveHeartbeatEndpoint = resolvedOrigin ? `${resolvedOrigin}/api/webhook/heartbeat` : heartbeatEndpoint;
  const [deviceName, setDeviceName] = useState('');
  const [simSlot, setSimSlot] = useState('SIM 1 (GP / bKash + Nagad)');
  const [revealedToken, setRevealedToken] = useState<{ name: string; token: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  async function handleAddDevice(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);
    if (deviceName.trim().length < 2) {
      setFeedback({ type: 'err', text: 'Enter a recognizable Android device name.' });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/merchant/devices', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device_name: deviceName.trim(),
          sim_slot: simSlot.trim() || 'SIM 1',
        }),
      });
      const { data, errorText } = await readApiJson<{
        ok?: boolean;
        device?: { device_name: string };
        raw_token?: string;
        error?: string;
      }>(res);
      if (!res.ok || !data?.ok || !data.device || !data.raw_token) {
        setFeedback({ type: 'err', text: errorText || `Could not pair device (HTTP ${res.status}).` });
        return;
      }
      setRevealedToken({ name: data.device.device_name, token: data.raw_token });
      setDeviceName('');
      const msg = `Device "${data.device.device_name}" paired. Copy its X-Device-Token into your Android SMS Forwarder app.`;
      setFeedback({ type: 'ok', text: msg });
      showToast(`Paired ${data.device.device_name}`, 'success');
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'err', text: formatClientFetchError(err, 'pairing Android device') });
    } finally {
      setBusy(false);
    }
  }

  async function handleRotateToken(device: Omit<PayDeviceRecord, 'device_token_hash'>) {
    setFeedback(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/merchant/devices/${encodeURIComponent(device.id)}/rotate`, {
        method: 'POST',
        credentials: 'include',
      });
      const { data, errorText } = await readApiJson<{
        ok?: boolean;
        raw_token?: string;
        error?: string;
      }>(res);
      if (!res.ok || !data?.ok || !data.raw_token) {
        setFeedback({ type: 'err', text: errorText || `Could not rotate device token (HTTP ${res.status}).` });
        return;
      }
      setRevealedToken({ name: device.device_name, token: data.raw_token });
      const msg = `Rotated token for "${device.device_name}". Update your Android forwarder settings.`;
      setFeedback({ type: 'ok', text: msg });
      showToast(`Rotated token for ${device.device_name}`, 'success');
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'err', text: formatClientFetchError(err, 'rotating device token') });
    } finally {
      setBusy(false);
    }
  }

  const forwarderTemplate = JSON.stringify(
    {
      sender_address: '%from%',
      body: '%message%',
    },
    null,
    2
  );

  return (
    <div className="space-y-6">
      {/* Copyable Webhook Endpoints */}
      <ScrollReveal>
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-sm">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-base font-bold text-white">
              Android SMS Forwarder Webhook Setup
            </h2>
            <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30 whitespace-nowrap shrink-0">
              Live
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Configure your Android SMS Forwarder app to POST incoming bKash, Nagad, and Rocket (16216) SMS notifications with your unique <span className="font-mono text-zinc-200">X-Device-Token</span> header.
          </p>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-black/40 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-300">SMS Webhook Endpoint (POST)</span>
                <CopyButton value={liveWebhookEndpoint} label="Copy URL" toastText="SMS webhook URL copied" />
              </div>
              <p className="mt-2 break-all font-mono text-xs text-indigo-300">{liveWebhookEndpoint}</p>
            </div>

            <div className="rounded-xl border border-white/10 bg-black/40 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-300">Device Heartbeat Endpoint (POST)</span>
                <CopyButton value={liveHeartbeatEndpoint} label="Copy URL" toastText="Heartbeat URL copied" />
              </div>
              <p className="mt-2 break-all font-mono text-xs text-zinc-200">{liveHeartbeatEndpoint}</p>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-white/10 bg-[#05060a] p-4 text-zinc-100">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-zinc-400">JSON Payload Template (Header: X-Device-Token)</span>
              <CopyButton value={forwarderTemplate} label="Copy JSON" toastText="Payload template copied" />
            </div>
            <pre className="mt-2 overflow-x-auto font-mono text-xs text-zinc-200">
              <code>{forwarderTemplate}</code>
            </pre>
          </div>
        </section>
      </ScrollReveal>

      {/* Pair New Android Device */}
      <ScrollReveal delayMs={60}>
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-sm">
          <h2 className="font-display text-base font-bold text-white">
            Paired Android Devices
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            Each Android device receives a private device token and reports live online/offline status.
          </p>

          <form onSubmit={handleAddDevice} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              aria-label="Android device name"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder="e.g. Poco C65 · Counter 2"
              className="min-h-[42px] rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
            />
            <input
              type="text"
              aria-label="SIM slot and carrier"
              value={simSlot}
              onChange={(e) => setSimSlot(e.target.value)}
              placeholder="SIM 1 (GP / bKash)"
              className="min-h-[42px] rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20 transition-[transform,filter] duration-150 hover:brightness-110 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Generate Device Token</span>
            </button>
          </form>

          {revealedToken ? (
            <div className="mt-4 rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-indigo-200">
                    Device Token for {revealedToken.name} (Shown Once)
                  </p>
                  <p className="mt-1 break-all font-mono text-xs font-semibold text-white">{revealedToken.token}</p>
                </div>
                <CopyButton value={revealedToken.token} label="Copy Token" toastText="Device token copied" size="md" />
              </div>
            </div>
          ) : null}

          {feedback ? (
            <p
              role="status"
              className={`mt-3 text-xs font-medium ${
                feedback.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {feedback.text}
            </p>
          ) : null}

          <div className="mt-5 divide-y divide-white/[0.06] border-t border-white/10">
            {devices.map((dev) => {
              const isOnline = dev.status === 'online';
              return (
                <div key={dev.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Smartphone className="h-4 w-4 text-indigo-400 shrink-0" aria-hidden="true" />
                      <span className="text-sm font-bold text-white">{dev.device_name}</span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${
                          isOnline
                            ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-300 ring-rose-500/30'
                        }`}
                      >
                        {isOnline ? (
                          <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                          </span>
                        ) : (
                          <WifiOff className="h-3 w-3" aria-hidden="true" />
                        )}
                        {isOnline ? <Wifi className="h-3 w-3" aria-hidden="true" /> : null}
                        <span>{isOnline ? 'Online' : dev.status === 'revoked' ? 'Revoked' : 'Offline'}</span>
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-400 font-mono tabular-nums">
                      <span>{dev.sim_slot}</span>
                      <span aria-hidden="true">·</span>
                      <span>Token {dev.token_prefix}••••</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Battery className="h-3.5 w-3.5" aria-hidden="true" />
                        {dev.battery_level}%
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{dev.sms_received_count} SMS</span>
                      <span aria-hidden="true">·</span>
                      <span>Seen {formatRelativeTime(dev.last_heartbeat_at)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRotateToken(dev)}
                      aria-label={`Rotate token for ${dev.device_name}`}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs font-semibold text-zinc-200 transition-[background-color,transform] duration-150 hover:bg-white/[0.08] hover:text-white active:scale-[0.97] whitespace-nowrap"
                    >
                      <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Rotate Token</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </ScrollReveal>
    </div>
  );
}
