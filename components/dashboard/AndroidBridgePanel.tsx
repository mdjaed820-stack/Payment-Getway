'use client';

import { Battery, Plus, RotateCw, Smartphone, Wifi, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { useBranding } from '@/components/BrandingProvider';
import CopyButton from '@/components/CopyButton';
import ScrollReveal from '@/components/ScrollReveal';
import { useToast } from '@/components/ToastProvider';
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device_name: deviceName.trim(),
          sim_slot: simSlot.trim() || 'SIM 1',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({ type: 'err', text: data.error || 'Could not pair device.' });
        return;
      }
      setRevealedToken({ name: data.device.device_name, token: data.raw_token });
      setDeviceName('');
      const msg = `Device "${data.device.device_name}" paired. Copy its X-Device-Token into your Android SMS Forwarder app.`;
      setFeedback({ type: 'ok', text: msg });
      showToast(`Paired ${data.device.device_name}`, 'success');
      await onRefresh();
    } catch {
      setFeedback({ type: 'err', text: 'Network error while pairing Android device.' });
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
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({ type: 'err', text: data.error || 'Could not rotate device token.' });
        return;
      }
      setRevealedToken({ name: device.device_name, token: data.raw_token });
      const msg = `Rotated token for "${device.device_name}". Update your Android forwarder settings.`;
      setFeedback({ type: 'ok', text: msg });
      showToast(`Rotated token for ${device.device_name}`, 'success');
      await onRefresh();
    } catch {
      setFeedback({ type: 'err', text: 'Network error while rotating device token.' });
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
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 ring-1 ring-inset ring-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-14px_rgba(79,70,229,0.12)]">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-base font-bold text-slate-900">
              Android SMS Forwarder Webhook Setup
            </h2>
            <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70 whitespace-nowrap shrink-0">
              Live
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Configure your Android SMS Forwarder app to POST incoming bKash, Nagad, and Rocket (16216) SMS notifications with your unique <span className="font-mono text-slate-800">X-Device-Token</span> header.
          </p>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">SMS Webhook Endpoint (POST)</span>
                <CopyButton value={liveWebhookEndpoint} label="Copy URL" toastText="SMS webhook URL copied" />
              </div>
              <p className="mt-2 break-all font-mono text-xs text-indigo-700">{liveWebhookEndpoint}</p>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">Device Heartbeat Endpoint (POST)</span>
                <CopyButton value={liveHeartbeatEndpoint} label="Copy URL" toastText="Heartbeat URL copied" />
              </div>
              <p className="mt-2 break-all font-mono text-xs text-slate-700">{liveHeartbeatEndpoint}</p>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-900 p-4 text-slate-100">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-slate-300">JSON Payload Template (Header: X-Device-Token)</span>
              <CopyButton value={forwarderTemplate} label="Copy JSON" toastText="Payload template copied" />
            </div>
            <pre className="mt-2 overflow-x-auto font-mono text-xs text-slate-200">
              <code>{forwarderTemplate}</code>
            </pre>
          </div>
        </section>
      </ScrollReveal>

      {/* Pair New Android Device */}
      <ScrollReveal delayMs={60}>
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 ring-1 ring-inset ring-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-14px_rgba(79,70,229,0.12)]">
          <h2 className="font-display text-base font-bold text-slate-900">
            Paired Android Devices
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Each Android device receives a private device token and reports live online/offline status.
          </p>

          <form onSubmit={handleAddDevice} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              aria-label="Android device name"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder="e.g. Poco C65 · Counter 2"
              className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
            <input
              type="text"
              aria-label="SIM slot and carrier"
              value={simSlot}
              onChange={(e) => setSimSlot(e.target.value)}
              placeholder="SIM 1 (GP / bKash)"
              className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-xs font-semibold text-white shadow-sm shadow-indigo-600/20 transition-[transform,filter] duration-150 hover:brightness-105 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Generate Device Token</span>
            </button>
          </form>

          {revealedToken ? (
            <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/80 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-indigo-900">
                    Device Token for {revealedToken.name} (Shown Once)
                  </p>
                  <p className="mt-1 break-all font-mono text-xs font-semibold text-slate-900">{revealedToken.token}</p>
                </div>
                <CopyButton value={revealedToken.token} label="Copy Token" toastText="Device token copied" size="md" />
              </div>
            </div>
          ) : null}

          {feedback ? (
            <p
              role="status"
              className={`mt-3 text-xs font-medium ${
                feedback.type === 'ok' ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {feedback.text}
            </p>
          ) : null}

          <div className="mt-5 divide-y divide-slate-100 border-t border-slate-200">
            {devices.map((dev) => {
              const isOnline = dev.status === 'online';
              return (
                <div key={dev.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Smartphone className="h-4 w-4 text-indigo-500 shrink-0" aria-hidden="true" />
                      <span className="text-sm font-bold text-slate-900">{dev.device_name}</span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                          isOnline ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {isOnline ? (
                          <span className="relative flex h-2 w-2" aria-hidden="true">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
                            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" />
                          </span>
                        ) : (
                          <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {isOnline ? <Wifi className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                        <span>{isOnline ? 'Online' : dev.status === 'revoked' ? 'Revoked' : 'Offline'}</span>
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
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
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-[background-color,transform] duration-150 hover:bg-slate-50 active:scale-[0.97] whitespace-nowrap"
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
