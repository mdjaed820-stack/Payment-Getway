'use client';

import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Hammer,
  Info,
  KeyRound,
  Link2,
  Link2Off,
  Loader2,
  Package,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import CopyButton from '@/components/CopyButton';
import { useToast } from '@/components/ToastProvider';
import { formatRelativeTime } from '@/lib/sms-parser';
import type { ApkBuildStatus, ApkStatusResponse } from '@/lib/types';

interface BrandedApkBuilderCardProps {
  token: string;
  brandName: string;
  fallbackBaseUrl: string;
  brandLogoUrl: string;
  paymentSettingsVersion: string;
}

function toPackageSuffixSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 28);
  return cleaned.length >= 2 ? cleaned : 'takapulse';
}

const STATUS_META: Record<
  ApkBuildStatus,
  {
    label: string;
    description: string;
    textClass: string;
    surfaceClass: string;
  }
> = {
  idle: {
    label: 'Idle',
    description: 'Ready to configure and generate your branded SMS Radar APK.',
    textClass: 'text-zinc-300',
    surfaceClass: 'border-white/10 bg-white/[0.03]',
  },
  queued: {
    label: 'Queued',
    description: 'Build job queued securely. Waiting for an available Android builder.',
    textClass: 'text-amber-300',
    surfaceClass: 'border-amber-500/25 bg-amber-500/[0.07]',
  },
  building: {
    label: 'Building',
    description: 'Compiling your custom white-label SMS Radar APK with brand configuration.',
    textClass: 'text-indigo-300',
    surfaceClass: 'border-indigo-500/30 bg-indigo-500/[0.08]',
  },
  ready: {
    label: 'Ready',
    description: 'Your branded Android SMS Radar APK is signed and ready to download.',
    textClass: 'text-emerald-300',
    surfaceClass: 'border-emerald-500/30 bg-emerald-500/[0.08]',
  },
  failed: {
    label: 'Failed',
    description: 'The last build attempt did not complete. Review details and try again.',
    textClass: 'text-rose-300',
    surfaceClass: 'border-rose-500/30 bg-rose-500/[0.08]',
  },
};

export default function BrandedApkBuilderCard({
  token,
  brandName,
  fallbackBaseUrl,
  brandLogoUrl,
  paymentSettingsVersion,
}: BrandedApkBuilderCardProps) {
  const { showToast } = useToast();

  const [statusData, setStatusData] = useState<ApkStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [appName, setAppName] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [packageSuffix, setPackageSuffix] = useState('');
  const [suffixManuallyEdited, setSuffixManuallyEdited] = useState(false);
  const [iconLoadFailed, setIconLoadFailed] = useState(false);

  const initializedFormRef = useRef(false);

  const fetchApkStatus = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!token) return;
      if (!options?.silent) setRefreshing(true);
      try {
        const res = await fetch('/api/apk/status', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        const json = (await res.json().catch(() => null)) as (ApkStatusResponse & { error?: string }) | null;
        if (res.ok && json?.ok) {
          setStatusData(json);
          if (!initializedFormRef.current) {
            initializedFormRef.current = true;
            const savedAppName = json.build?.app_name?.trim();
            const savedSuffix = json.build?.package_suffix?.trim();
            const savedLogo = json.build?.logo_url?.trim();

            const defaultName = savedAppName || (brandName.trim() ? `${brandName.trim()} Pay` : 'TakaPulse Pay');
            setAppName(defaultName);

            if (savedSuffix) {
              setPackageSuffix(savedSuffix);
              setSuffixManuallyEdited(true);
            } else {
              setPackageSuffix(toPackageSuffixSlug(brandName.trim() || defaultName));
            }

            if (savedLogo) {
              setLogoUrl(savedLogo);
            } else if (brandLogoUrl && (brandLogoUrl.startsWith('http://') || brandLogoUrl.startsWith('https://'))) {
              setLogoUrl(brandLogoUrl);
            }
          }
        }
      } catch {
        // Preserve existing state on transient polling error
      } finally {
        setLoadingStatus(false);
        setRefreshing(false);
      }
    },
    [token, brandName, brandLogoUrl]
  );

  // Initial load + reload when payment gateway settings (Brand Key / Base URL) change
  useEffect(() => {
    fetchApkStatus({ silent: true });
  }, [fetchApkStatus, paymentSettingsVersion]);

  // Keep default app name & package suffix synced with Site Branding before user edits
  useEffect(() => {
    if (!initializedFormRef.current) return;
    if (!suffixManuallyEdited && brandName.trim() && !statusData?.build?.package_suffix) {
      setPackageSuffix(toPackageSuffixSlug(brandName));
    }
  }, [brandName, suffixManuallyEdited, statusData?.build?.package_suffix]);

  // Auto-poll status every 8s while a build is queued or building
  const activeBuildStatus: ApkBuildStatus = statusData?.build?.status ?? 'idle';
  useEffect(() => {
    if (activeBuildStatus !== 'queued' && activeBuildStatus !== 'building') return;
    const timer = window.setInterval(() => {
      fetchApkStatus({ silent: true });
    }, 8000);
    return () => window.clearInterval(timer);
  }, [activeBuildStatus, fetchApkStatus]);

  function handleAppNameChange(nextVal: string) {
    setAppName(nextVal);
    if (!suffixManuallyEdited) {
      setPackageSuffix(toPackageSuffixSlug(nextVal || brandName));
    }
  }

  function handlePackageSuffixChange(nextVal: string) {
    setSuffixManuallyEdited(true);
    const sanitized = nextVal.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 32);
    setPackageSuffix(sanitized);
  }

  function handleLogoUrlChange(nextVal: string) {
    setLogoUrl(nextVal);
    setIconLoadFailed(false);
  }

  async function handleRequestBuild(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token || submitting) return;
    setFeedback(null);

    const trimmedName = appName.trim();
    const cleanedSuffix = packageSuffix.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const trimmedLogo = logoUrl.trim();

    if (trimmedName.length < 2) {
      const msg = 'Enter an app name (at least 2 characters).';
      setFeedback({ type: 'err', text: msg });
      showToast(msg, 'error');
      return;
    }

    if (!/^[a-z0-9]{2,32}$/.test(cleanedSuffix)) {
      const msg = 'Package suffix must be 2–32 lowercase letters and numbers.';
      setFeedback({ type: 'err', text: msg });
      showToast(msg, 'error');
      return;
    }

    if (trimmedLogo && !/^https?:\/\//i.test(trimmedLogo) && !trimmedLogo.startsWith('/api/public/media/')) {
      const msg = 'Logo URL must be a public https:// PNG image URL (or leave blank).';
      setFeedback({ type: 'err', text: msg });
      showToast(msg, 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/apk/request-build', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          app_name: trimmedName,
          logo_url: trimmedLogo,
          package_suffix: cleanedSuffix,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as Partial<ApkStatusResponse> & { error?: string };

      if (!res.ok || !json.ok) {
        if (json.build) {
          setStatusData((prev) =>
            prev
              ? {
                  ...prev,
                  configured: json.configured ?? prev.configured,
                  missing_env_vars: json.missing_env_vars ?? prev.missing_env_vars,
                  build: json.build!,
                }
              : {
                  ok: true,
                  configured: Boolean(json.configured),
                  missing_env_vars: json.missing_env_vars,
                  bridge_host: json.bridge_host,
                  base_url: json.base_url || fallbackBaseUrl,
                  brand_key_configured: Boolean(json.brand_key_configured),
                  brand_key_masked: json.brand_key_masked || '',
                  build: json.build!,
                }
          );
        }
        const msg = json.error || 'Could not start the branded APK build.';
        setFeedback({ type: 'err', text: msg });
        showToast(msg, 'error');
        return;
      }

      if (json.build) {
        setStatusData({
          ok: true,
          configured: Boolean(json.configured ?? true),
          missing_env_vars: json.missing_env_vars ?? statusData?.missing_env_vars ?? [],
          bridge_host: json.bridge_host ?? statusData?.bridge_host ?? '',
          base_url: json.base_url || statusData?.base_url || fallbackBaseUrl,
          brand_key_configured: Boolean(json.brand_key_configured ?? true),
          brand_key_masked: json.brand_key_masked || statusData?.brand_key_masked || '',
          build: json.build,
        });
      }

      const msg =
        json.build?.status === 'ready'
          ? 'Branded APK is ready to download.'
          : 'Branded APK build queued securely. Status will update automatically.';
      setFeedback({ type: 'ok', text: msg });
      showToast(msg, 'success');
    } catch {
      const msg = 'Network error requesting branded APK build.';
      setFeedback({ type: 'err', text: msg });
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  const resolvedBaseUrl = (statusData?.base_url || fallbackBaseUrl || '').trim().replace(/\/+$/, '');
  const brandKeyConfigured = Boolean(statusData?.brand_key_configured);
  const brandKeyMasked = statusData?.brand_key_masked || '';
  const bridgeConfigured = Boolean(statusData?.configured);
  const missingBridgeVars =
    statusData?.missing_env_vars && statusData.missing_env_vars.length > 0
      ? statusData.missing_env_vars
      : !bridgeConfigured
        ? ['ZXSTUDIO_API_URL', 'ZXSTUDIO_BRIDGE_SECRET']
        : [];
  const bridgeHost = statusData?.bridge_host || '';
  const build = statusData?.build;
  const statusMeta = STATUS_META[activeBuildStatus];
  const isActiveJob = activeBuildStatus === 'queued' || activeBuildStatus === 'building';
  const hasDownload =
    activeBuildStatus === 'ready' &&
    Boolean(build?.download_url) &&
    /^https?:\/\//i.test(build?.download_url || '');

  const previewLogoSrc =
    logoUrl.trim() && (/^https?:\/\//i.test(logoUrl.trim()) || logoUrl.trim().startsWith('/api/public/media/'))
      ? logoUrl.trim()
      : '';

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-sm shadow-[0_12px_36px_-18px_rgba(0,0,0,0.8)]">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/30">
              <Smartphone className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="font-display text-base font-bold text-white">
              Branded APK Builder
            </h2>
            {!loadingStatus ? (
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                  bridgeConfigured
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                }`}
              >
                {bridgeConfigured ? (
                  <Link2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                ) : (
                  <Link2Off className="h-3 w-3 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {bridgeConfigured
                    ? bridgeHost
                      ? `Bridge Connected · ${bridgeHost}`
                      : 'Bridge Connected'
                    : 'Bridge Missing Env Vars'}
                </span>
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            White-Label Android SMS Radar · Secure Remote Build
          </p>
        </div>

        <div className="flex items-center gap-2.5 text-xs font-medium">
          <span className={`inline-flex items-center gap-1.5 font-mono uppercase tracking-wide ${statusMeta.textClass}`}>
            {isActiveJob ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : activeBuildStatus === 'ready' ? (
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : activeBuildStatus === 'failed' ? (
              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Clock className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
            )}
            <span>{statusMeta.label}</span>
          </span>

          <button
            type="button"
            disabled={refreshing || loadingStatus}
            onClick={() => fetchApkStatus()}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-zinc-300 transition-colors hover:border-white/20 hover:bg-white/[0.08] hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Check Status</span>
          </button>
        </div>
      </div>

      {/* Missing Bridge Env Warning (Graceful Handling) */}
      {!loadingStatus && !bridgeConfigured ? (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-4">
          <div className="flex items-start gap-2.5 text-xs">
            <Link2Off className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold text-amber-200">
                APK Build Bridge Not Connected Yet
              </p>
              <p className="mt-1 leading-relaxed text-amber-100/80">
                Set the missing server environment {missingBridgeVars.length === 1 ? 'variable' : 'variables'}{' '}
                <span className="font-mono font-semibold text-white">
                  {missingBridgeVars.join(', ')}
                </span>{' '}
                in your Cloudflare Worker secrets or server environment, then click <span className="font-semibold text-white">Check Status</span>. Everything else in TakaPulse continues working normally.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {/* Details Card */}
      <div className="mt-4 rounded-xl border border-indigo-500/20 bg-indigo-500/[0.06] p-4">
        <div className="flex items-start gap-3">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-indigo-200">About Branded SMS Radar APK</p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-300">
              Generates a custom white-label Android SMS Radar APK for this brand so incoming bKash, Nagad, Rocket, and Upay payment SMS are automatically verified and synced to this TakaPulse storefront.
            </p>
            <p className="mt-2 text-[11px] text-zinc-400">
              bKash · Nagad · Rocket · Upay · Automated SMS Verification &amp; Storefront Sync
            </p>
          </div>
        </div>
      </div>

      {/* Read-Only Storefront Connection Preview */}
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-black/25 px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-zinc-400">Storefront Base URL (Read-Only)</p>
              <p className="mt-1 truncate font-mono text-xs font-medium text-white">
                {loadingStatus && !resolvedBaseUrl ? 'Loading...' : resolvedBaseUrl || 'Auto-detected on build'}
              </p>
            </div>
            {resolvedBaseUrl ? (
              <CopyButton
                value={resolvedBaseUrl}
                label="Copy"
                toastText="Base URL copied"
                className="min-h-[30px] px-2.5 text-[11px]"
              />
            ) : null}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/25 px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-zinc-400">Brand Key (Masked Read-Only Preview)</p>
              {loadingStatus ? (
                <p className="mt-1 font-mono text-xs text-zinc-500">Checking...</p>
              ) : brandKeyConfigured ? (
                <p className="mt-1 flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-300">
                  <KeyRound className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                  <span className="truncate">{brandKeyMasked || '••••••••••••'}</span>
                </p>
              ) : (
                <p className="mt-1 text-xs font-medium text-amber-300">
                  Not set — save Brand Key in Payment Gateways above
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Build Status Summary Strip */}
      <div className={`mt-4 rounded-xl border p-4 ${statusMeta.surfaceClass}`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={`font-semibold ${statusMeta.textClass}`}>
                Build Status: {statusMeta.label}
              </span>
              {build?.build_id ? (
                <>
                  <span className="text-zinc-600" aria-hidden="true">·</span>
                  <span className="font-mono text-zinc-400 tabular-nums">ID {build.build_id}</span>
                </>
              ) : null}
              {build?.updated_at ? (
                <>
                  <span className="text-zinc-600" aria-hidden="true">·</span>
                  <span className="text-zinc-400 tabular-nums">
                    Updated {formatRelativeTime(build.updated_at)}
                  </span>
                </>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-zinc-300">
              {activeBuildStatus === 'failed' && build?.error_message
                ? build.error_message
                : statusMeta.description}
            </p>
          </div>

          {hasDownload ? (
            <a
              href={build!.download_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 shadow-md shadow-emerald-500/20 transition-colors hover:bg-emerald-400 active:scale-[0.98] whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Download APK</span>
            </a>
          ) : null}
        </div>
      </div>

      {/* Inline Feedback */}
      {feedback ? (
        <div
          role="status"
          className={`mt-4 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      {/* Configuration Form */}
      <form onSubmit={handleRequestBuild} className="mt-5 space-y-4">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <label htmlFor="apk-app-name" className="block text-xs font-medium text-zinc-300">
              App Name
            </label>
            <input
              id="apk-app-name"
              type="text"
              required
              minLength={2}
              maxLength={50}
              value={appName}
              onChange={(e) => handleAppNameChange(e.target.value)}
              placeholder="Topup Buzz Pay"
              className="mt-1 block w-full min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
            />
            <p className="mt-1 text-[11px] text-zinc-500">
              Displayed as the Android app launcher title on your device.
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="apk-package-suffix" className="block text-xs font-medium text-zinc-300">
                Package Suffix
              </label>
              <span className="font-mono text-[11px] text-zinc-500 truncate">
                com.takapulse.sms.{packageSuffix || 'brand'}
              </span>
            </div>
            <input
              id="apk-package-suffix"
              type="text"
              required
              minLength={2}
              maxLength={32}
              pattern="[a-z0-9]{2,32}"
              value={packageSuffix}
              onChange={(e) => handlePackageSuffixChange(e.target.value)}
              placeholder="topupbuzz"
              className="mt-1 block w-full min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
            />
            <p className="mt-1 text-[11px] text-zinc-500">
              Lowercase letters and numbers only (auto-generated from brand name, editable).
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="apk-logo-url" className="block text-xs font-medium text-zinc-300">
            App Icon URL (Optional PNG)
          </label>
          <div className="mt-1 flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-white/[0.05] p-1">
              {previewLogoSrc && !iconLoadFailed ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewLogoSrc}
                  alt="APK launcher icon preview"
                  referrerPolicy="no-referrer"
                  onError={() => setIconLoadFailed(true)}
                  className="h-full w-full rounded-lg object-contain"
                />
              ) : (
                <Package className="h-4 w-4 text-zinc-500" aria-hidden="true" />
              )}
            </div>
            <input
              id="apk-logo-url"
              type="url"
              value={logoUrl}
              onChange={(e) => handleLogoUrlChange(e.target.value)}
              placeholder="https://yourdomain.com/icon-512.png"
              className="block w-full min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
            />
          </div>
          <p className="mt-1 text-[11px] text-zinc-500">
            Optional square PNG icon URL (512×512 recommended). Leave blank to use the default SMS Radar icon.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
          <p className="text-[11px] text-zinc-400">
            {!loadingStatus && !bridgeConfigured
              ? `Missing server env: ${missingBridgeVars.join(', ')}`
              : 'Build credentials stay strictly on the server and are never exposed in the browser.'}
          </p>

          <button
            type="submit"
            disabled={submitting || isActiveJob || (!loadingStatus && !bridgeConfigured)}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-5 text-xs font-semibold text-white shadow-md shadow-indigo-500/25 transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {submitting || isActiveJob ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Hammer className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {submitting
                ? 'Requesting Build...'
                : isActiveJob
                  ? activeBuildStatus === 'building'
                    ? 'Building APK...'
                    : 'Build Queued...'
                  : !loadingStatus && !bridgeConfigured
                    ? 'Configure Bridge Env First'
                    : 'Build My Branded APK'}
            </span>
          </button>
        </div>
      </form>
    </section>
  );
}
