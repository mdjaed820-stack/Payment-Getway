'use client';

import {
  Activity,
  ArrowUpCircle,
  Ban,
  Battery,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  Eye,
  EyeOff,
  Globe,
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Menu,
  MessageSquareText,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Save,
  Search,
  SearchX,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  Users,
  Wifi,
  WifiOff,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import AnimatedCounter from '@/components/AnimatedCounter';
import { BrandMark, useBranding } from '@/components/BrandingProvider';
import CopyButton from '@/components/CopyButton';
import HighlightText from '@/components/HighlightText';
import PageTransition from '@/components/PageTransition';
import ScrollReveal from '@/components/ScrollReveal';
import { useToast } from '@/components/ToastProvider';
import BrandedApkBuilderCard from '@/components/admin/BrandedApkBuilderCard';
import { formatUsdt, isValidBep20Address, USDT_BEP20_CONTRACT, USDT_BEP20_NETWORK } from '@/lib/bep20';
import { formatBdt, formatRelativeTime, PROVIDER_META } from '@/lib/sms-parser';
import type {
  AdminOverviewResponse,
  AdminPaymentSettingsPayload,
  AdminUpdateStatusResponse,
  BlacklistEntryType,
  DeviceStatus,
} from '@/lib/types';

type AdminTab = 'devices' | 'sms' | 'merchants' | 'fraud' | 'settings';

const ADMIN_CARD_CLASS =
  'rounded-2xl border border-white/10 bg-white/[0.03] backdrop-blur-sm shadow-[0_12px_36px_-18px_rgba(0,0,0,0.8)]';

const ADMIN_NAV: Array<{ id: AdminTab; label: string; shortLabel: string; icon: typeof Smartphone }> = [
  { id: 'devices', label: 'Android Devices', shortLabel: 'Devices', icon: Smartphone },
  { id: 'sms', label: 'Global SMS Queue', shortLabel: 'SMS', icon: MessageSquareText },
  { id: 'merchants', label: 'Merchants & API', shortLabel: 'Merchants', icon: Users },
  { id: 'fraud', label: 'Anti-Fraud & Blacklist', shortLabel: 'Fraud', icon: ShieldAlert },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

export default function AdminWorkspaceClient() {
  const prefersReduced = useReducedMotion();
  const { showToast } = useToast();
  const { branding, resolvedOrigin, refreshBranding } = useBranding();
  const [authStatusLoading, setAuthStatusLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [envConfigured, setEnvConfigured] = useState(false);
  const [token, setToken] = useState<string | null>(null);

  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('devices');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [selectedInvoiceBySms, setSelectedInvoiceBySms] = useState<Record<string, string>>({});
  const [onlyUnmatched, setOnlyUnmatched] = useState(true);
  const [smsQuery, setSmsQuery] = useState('');
  const [merchantQuery, setMerchantQuery] = useState('');
  const [busyRowId, setBusyRowId] = useState<string | null>(null);

  const [blType, setBlType] = useState<BlacklistEntryType>('sender');
  const [blValue, setBlValue] = useState('');
  const [blReason, setBlReason] = useState('');
  const [blBusy, setBlBusy] = useState(false);

  const [bep20Wallet, setBep20Wallet] = useState('');
  const [bep20ApiUrl, setBep20ApiUrl] = useState('');
  const [usdtBdtRate, setUsdtBdtRate] = useState('122');
  const [savingSettings, setSavingSettings] = useState(false);

  const [siteName, setSiteName] = useState('TakaPulse');
  const [siteTagline, setSiteTagline] = useState('Personal Payment Gateway & SMS Auto-Verifier');
  const [siteUrl, setSiteUrl] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [faviconUrl, setFaviconUrl] = useState('');
  const [uploadingAsset, setUploadingAsset] = useState<'logo' | 'favicon' | null>(null);
  const [savingBranding, setSavingBranding] = useState(false);

  const [googleAuthEnabled, setGoogleAuthEnabled] = useState(false);
  const [googleClientId, setGoogleClientId] = useState('');
  const [googleClientSecret, setGoogleClientSecret] = useState('');
  const [showGoogleSecret, setShowGoogleSecret] = useState(false);
  const [savingGoogleAuth, setSavingGoogleAuth] = useState(false);

  const [takapulseEnabled, setTakapulseEnabled] = useState(false);
  const [takapulseBaseUrl, setTakapulseBaseUrl] = useState('');
  const [takapulseBrandKey, setTakapulseBrandKey] = useState('');
  const [hasTakapulseBrandKey, setHasTakapulseBrandKey] = useState(false);
  const [showTakapulseBrandKey, setShowTakapulseBrandKey] = useState(false);
  const [manualBkashEnabled, setManualBkashEnabled] = useState(true);
  const [manualBkashNumber, setManualBkashNumber] = useState('');
  const [manualNagadEnabled, setManualNagadEnabled] = useState(true);
  const [manualNagadNumber, setManualNagadNumber] = useState('');
  const [manualRocketEnabled, setManualRocketEnabled] = useState(true);
  const [manualRocketNumber, setManualRocketNumber] = useState('');
  const [paymentSettingsUpdatedAt, setPaymentSettingsUpdatedAt] = useState('');
  const [savingPaymentGateways, setSavingPaymentGateways] = useState(false);
  const [paymentToast, setPaymentToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [updateInfo, setUpdateInfo] = useState<AdminUpdateStatusResponse | null>(null);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [updateState, setUpdateState] = useState<'idle' | 'updating' | 'started' | 'error'>('idle');
  const [updateFeedback, setUpdateFeedback] = useState('');

  const fetchAuthStatus = useCallback(async () => {
    setAuthStatusLoading(true);
    try {
      const res = await fetch('/api/admin/auth/status', { cache: 'no-store' });
      const json = await res.json();
      if (res.ok && json.ok) {
        setNeedsSetup(Boolean(json.needs_setup));
        setEnvConfigured(Boolean(json.env_configured));
      }
    } catch {
      setAuthError('Could not connect to admin authentication service.');
    } finally {
      setAuthStatusLoading(false);
    }
  }, []);

  const loadAdminOverview = useCallback(async (bearer: string) => {
    setLoadingData(true);
    try {
      const res = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${bearer}` },
        cache: 'no-store',
      });
      const json = await res.json();
      if (res.status === 401) {
        setToken(null);
        setAuthError('Session expired. Sign in again.');
        return;
      }
      if (res.ok && json.ok) {
        setData(json.data);
      }
    } catch {
      setActionMsg({ type: 'err', text: 'Failed to load admin overview.' });
    } finally {
      setLoadingData(false);
    }
  }, []);

  const checkForUpdates = useCallback(async (bearer: string) => {
    try {
      const res = await fetch('/api/admin/check-update', {
        headers: { Authorization: `Bearer ${bearer}` },
        cache: 'no-store',
      });
      if (!res.ok) return;
      const json = (await res.json()) as AdminUpdateStatusResponse;
      if (json.ok) {
        setUpdateInfo(json);
      }
    } catch {
      // Silently ignore transient version check issues inside the admin header.
    }
  }, []);

  const loadPaymentSettings = useCallback(async (bearer: string) => {
    try {
      const res = await fetch('/api/admin/payment-settings', {
        headers: { Authorization: `Bearer ${bearer}` },
        cache: 'no-store',
      });
      if (!res.ok) return;
      const json = (await res.json()) as { ok: boolean; settings?: AdminPaymentSettingsPayload };
      if (json.ok && json.settings) {
        const s = json.settings;
        setTakapulseEnabled(Boolean(s.takapulse_enabled));
        setTakapulseBaseUrl(s.takapulse_base_url || '');
        setHasTakapulseBrandKey(Boolean(s.has_brand_key));
        setManualBkashEnabled(Boolean(s.manual_bkash_enabled));
        setManualBkashNumber(s.manual_bkash_number || '');
        setManualNagadEnabled(Boolean(s.manual_nagad_enabled));
        setManualNagadNumber(s.manual_nagad_number || '');
        setManualRocketEnabled(Boolean(s.manual_rocket_enabled));
        setManualRocketNumber(s.manual_rocket_number || '');
        setPaymentSettingsUpdatedAt(s.updated_at || '');
      }
    } catch {
      // Non-fatal: overview remains functional
    }
  }, []);

  useEffect(() => {
    fetchAuthStatus();
  }, [fetchAuthStatus]);

  useEffect(() => {
    if (token) {
      loadAdminOverview(token);
      checkForUpdates(token);
      loadPaymentSettings(token);
    } else {
      setUpdateInfo(null);
      setUpdateBannerDismissed(false);
      setUpdateState('idle');
      setUpdateFeedback('');
    }
  }, [token, loadAdminOverview, checkForUpdates, loadPaymentSettings]);

  const settingsWallet = data?.settings?.bep20_wallet_address ?? '';
  const settingsApiUrl = data?.settings?.bep20_api_url ?? '';
  const settingsRate = data?.settings?.usdt_bdt_rate;
  const settingsSiteName = data?.settings?.site_name ?? '';
  const settingsSiteTagline = data?.settings?.site_tagline ?? '';
  const settingsSiteUrl = data?.settings?.site_url ?? '';
  const settingsLogoUrl = data?.settings?.logo_url ?? '';
  const settingsFaviconUrl = data?.settings?.favicon_url ?? '';
  const settingsGoogleEnabled = data?.settings?.google_auth_enabled ?? false;
  const settingsGoogleClientId = data?.settings?.google_client_id ?? '';

  useEffect(() => {
    if (settingsWallet) setBep20Wallet(settingsWallet);
    setBep20ApiUrl(settingsApiUrl);
    if (typeof settingsRate === 'number' && Number.isFinite(settingsRate)) {
      setUsdtBdtRate(String(settingsRate));
    }
    if (settingsSiteName) setSiteName(settingsSiteName);
    if (settingsSiteTagline) setSiteTagline(settingsSiteTagline);
    setSiteUrl(settingsSiteUrl);
    setLogoUrl(settingsLogoUrl);
    setFaviconUrl(settingsFaviconUrl);
    setGoogleAuthEnabled(settingsGoogleEnabled);
    setGoogleClientId(settingsGoogleClientId);
  }, [
    settingsWallet,
    settingsApiUrl,
    settingsRate,
    settingsSiteName,
    settingsSiteTagline,
    settingsSiteUrl,
    settingsLogoUrl,
    settingsFaviconUrl,
    settingsGoogleEnabled,
    settingsGoogleClientId,
  ]);

  useEffect(() => {
    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        setScrolled(window.scrollY > 12);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  async function handleAdminAuthSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAuthError('');

    if (passcode.length < 6) {
      setAuthError('Passcode must be at least 6 characters.');
      return;
    }
    if (needsSetup && passcode !== confirmPasscode) {
      setAuthError('Passcodes do not match.');
      return;
    }

    setAuthBusy(true);
    try {
      const endpoint = needsSetup ? '/api/admin/auth/setup' : '/api/admin/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setAuthError(json.error || 'Authentication failed.');
        return;
      }
      setPasscode('');
      setConfirmPasscode('');
      setNeedsSetup(false);
      setToken(json.token);
    } catch {
      setAuthError('Network error during admin sign-in.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleDeviceStatusChange(deviceId: string, status: DeviceStatus) {
    if (!token) return;
    setActionMsg(null);
    setBusyRowId(deviceId);
    try {
      const res = await fetch(`/api/admin/devices/${encodeURIComponent(deviceId)}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const msg = json.error || 'Could not update device status.';
        setActionMsg({ type: 'err', text: msg });
        showToast(msg, 'error');
        return;
      }
      const msg = `Device "${json.device.device_name}" marked ${status}.`;
      setActionMsg({ type: 'ok', text: msg });
      showToast(msg, 'success');
      await loadAdminOverview(token);
    } catch {
      const msg = 'Network error updating device.';
      setActionMsg({ type: 'err', text: msg });
      showToast(msg, 'error');
    } finally {
      setBusyRowId(null);
    }
  }

  async function handleManualApproveSms(smsId: string, trxId: string) {
    if (!token) return;
    setActionMsg(null);
    setBusyRowId(smsId);
    const chosenInvoiceId = selectedInvoiceBySms[smsId] || undefined;

    try {
      const res = await fetch(`/api/admin/sms/${encodeURIComponent(smsId)}/match`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ invoice_id: chosenInvoiceId }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const msg = json.error || 'Could not approve SMS entry.';
        setActionMsg({ type: 'err', text: msg });
        showToast(msg, 'error');
        return;
      }
      const msg = json.invoice
        ? `Matched TrxID ${trxId} to invoice ${json.invoice.track_id} and queued merchant webhook.`
        : `Approved TrxID ${trxId} manually.`;
      setActionMsg({ type: 'ok', text: msg });
      showToast(json.invoice ? `Matched ${trxId} to ${json.invoice.track_id}` : `Approved ${trxId}`, 'success');
      await loadAdminOverview(token);
    } catch {
      const msg = 'Network error during manual approval.';
      setActionMsg({ type: 'err', text: msg });
      showToast(msg, 'error');
    } finally {
      setBusyRowId(null);
    }
  }

  async function submitBlacklistEntry(entryType: BlacklistEntryType, value: string, reason: string) {
    if (!token) return;
    setActionMsg(null);
    const cleanVal = value.trim();
    if (cleanVal.length < 4) {
      setActionMsg({ type: 'err', text: 'Enter a valid sender phone number or TrxID (at least 4 characters).' });
      return;
    }
    setBlBusy(true);
    try {
      const res = await fetch('/api/admin/blacklist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          entry_type: entryType,
          value: cleanVal,
          reason: reason.trim() || 'Blocked by admin anti-fraud review',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const msg = json.error || 'Could not add blacklist entry.';
        setActionMsg({ type: 'err', text: msg });
        showToast(msg, 'error');
        return;
      }
      setBlValue('');
      setBlReason('');
      const msg = `Blocked ${entryType === 'sender' ? 'sender number' : 'TrxID'} "${json.entry.value}".`;
      setActionMsg({ type: 'ok', text: msg });
      showToast(msg, 'success');
      await loadAdminOverview(token);
    } catch {
      const msg = 'Network error while updating blacklist.';
      setActionMsg({ type: 'err', text: msg });
      showToast(msg, 'error');
    } finally {
      setBlBusy(false);
    }
  }

  async function handleAddBlacklist(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await submitBlacklistEntry(blType, blValue, blReason);
  }

  async function handleRemoveBlacklist(entryId: string, label: string) {
    if (!token) return;
    setActionMsg(null);
    setBusyRowId(entryId);
    try {
      const res = await fetch(`/api/admin/blacklist/${encodeURIComponent(entryId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const msg = json.error || 'Could not remove blacklist entry.';
        setActionMsg({ type: 'err', text: msg });
        showToast(msg, 'error');
        return;
      }
      const msg = `Removed "${label}" from the blacklist.`;
      setActionMsg({ type: 'ok', text: msg });
      showToast(msg, 'info');
      await loadAdminOverview(token);
    } catch {
      const msg = 'Network error while removing blacklist entry.';
      setActionMsg({ type: 'err', text: msg });
      showToast(msg, 'error');
    } finally {
      setBusyRowId(null);
    }
  }

  async function handleReviewSubscriptionPayment(
    paymentId: string,
    decision: 'approve' | 'reject',
    trxId: string
  ) {
    if (!token) return;
    setActionMsg(null);
    setBusyRowId(paymentId);
    try {
      const res = await fetch(`/api/admin/subscriptions/${encodeURIComponent(paymentId)}/${decision}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const msg = json.error || `Could not ${decision} subscription payment.`;
        setActionMsg({ type: 'err', text: msg });
        showToast(msg, 'error');
        return;
      }
      const msg =
        decision === 'approve'
          ? `Approved TrxID ${trxId} and added +30 days to merchant plan.`
          : `Rejected subscription payment TrxID ${trxId}.`;
      setActionMsg({ type: 'ok', text: msg });
      showToast(msg, decision === 'approve' ? 'success' : 'info');
      await loadAdminOverview(token);
    } catch {
      const msg = `Network error while trying to ${decision} subscription payment.`;
      setActionMsg({ type: 'err', text: msg });
      showToast(msg, 'error');
    } finally {
      setBusyRowId(null);
    }
  }

  async function handleExtendMerchantPlan(merchantId: string, businessName: string, days = 30) {
    if (!token) return;
    setActionMsg(null);
    setBusyRowId(`extend_${merchantId}`);
    try {
      const res = await fetch(`/api/admin/merchants/${encodeURIComponent(merchantId)}/extend-plan`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ days }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const msg = json.error || 'Could not extend merchant plan.';
        setActionMsg({ type: 'err', text: msg });
        showToast(msg, 'error');
        return;
      }
      const msg = `Extended ${businessName} by +${days} days.`;
      setActionMsg({ type: 'ok', text: msg });
      showToast(msg, 'success');
      await loadAdminOverview(token);
    } catch {
      const msg = 'Network error extending merchant plan.';
      setActionMsg({ type: 'err', text: msg });
      showToast(msg, 'error');
    } finally {
      setBusyRowId(null);
    }
  }

  async function handleExpireMerchantPlan(merchantId: string, businessName: string) {
    if (!token) return;
    setActionMsg(null);
    setBusyRowId(`expire_${merchantId}`);
    try {
      const res = await fetch(`/api/admin/merchants/${encodeURIComponent(merchantId)}/expire-plan`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const msg = json.error || 'Could not expire merchant plan.';
        setActionMsg({ type: 'err', text: msg });
        showToast(msg, 'error');
        return;
      }
      const msg = `Marked ${businessName} plan as expired. Live API & checkout paused.`;
      setActionMsg({ type: 'ok', text: msg });
      showToast(msg, 'info');
      await loadAdminOverview(token);
    } catch {
      const msg = 'Network error expiring merchant plan.';
      setActionMsg({ type: 'err', text: msg });
      showToast(msg, 'error');
    } finally {
      setBusyRowId(null);
    }
  }

  async function handleSaveSettings(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;
    setActionMsg(null);

    const trimmedWallet = bep20Wallet.trim();
    if (!isValidBep20Address(trimmedWallet)) {
      const msg = 'BEP20 wallet address must start with 0x followed by 40 hex characters.';
      setActionMsg({ type: 'err', text: msg });
      showToast(msg, 'error');
      return;
    }

    const parsedRate = Number.parseFloat(usdtBdtRate);
    if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
      const msg = 'Enter a valid USDT to BDT reference rate greater than 0.';
      setActionMsg({ type: 'err', text: msg });
      showToast(msg, 'error');
      return;
    }

    setSavingSettings(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          bep20_wallet_address: trimmedWallet,
          bep20_api_url: bep20ApiUrl.trim(),
          usdt_bdt_rate: parsedRate,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const msg = json.error || 'Could not save gateway settings.';
        setActionMsg({ type: 'err', text: msg });
        showToast(msg, 'error');
        return;
      }
      const msg = 'BEP20 gateway settings saved.';
      setActionMsg({ type: 'ok', text: msg });
      showToast(msg, 'success');
      await loadAdminOverview(token);
    } catch {
      const msg = 'Network error saving gateway settings.';
      setActionMsg({ type: 'err', text: msg });
      showToast(msg, 'error');
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleTriggerUpdate() {
    if (!token || updateState === 'updating' || updateState === 'started') return;
    setUpdateState('updating');
    setUpdateFeedback('Updating your site... Your data stays completely safe.');

    try {
      const res = await fetch('/api/admin/trigger-update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const msg = json.error || 'Could not start the update right now. Please try again.';
        setUpdateState('error');
        setUpdateFeedback(msg);
        showToast(msg, 'error');
        return;
      }
      const msg = json.message || 'Updating your site... Your data stays completely safe.';
      setUpdateState('started');
      setUpdateFeedback(msg);
      showToast(msg, 'success');
    } catch {
      const msg = 'Could not reach the update service right now. Please try again.';
      setUpdateState('error');
      setUpdateFeedback(msg);
      showToast(msg, 'error');
    }
  }

  async function handleSaveBranding(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;
    setActionMsg(null);
    if (!siteName.trim()) {
      const msg = 'Site name cannot be empty.';
      setActionMsg({ type: 'err', text: msg });
      showToast(msg, 'error');
      return;
    }

    setSavingBranding(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          site_name: siteName.trim(),
          site_tagline: siteTagline.trim(),
          site_url: siteUrl.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const msg = json.error || 'Could not save site branding.';
        setActionMsg({ type: 'err', text: msg });
        showToast(msg, 'error');
        return;
      }
      const msg = 'Site branding and domain settings saved.';
      setActionMsg({ type: 'ok', text: msg });
      showToast(msg, 'success');
      await Promise.all([loadAdminOverview(token), refreshBranding()]);
    } catch {
      const msg = 'Network error saving site branding.';
      setActionMsg({ type: 'err', text: msg });
      showToast(msg, 'error');
    } finally {
      setSavingBranding(false);
    }
  }

  async function handleUploadBrandAsset(kind: 'logo' | 'favicon', file: File | null) {
    if (!token || !file) return;
    setActionMsg(null);
    setUploadingAsset(kind);
    try {
      const formData = new FormData();
      formData.append('kind', kind);
      formData.append('file', file);

      const res = await fetch('/api/admin/branding/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const msg = json.error || `Could not upload ${kind}.`;
        setActionMsg({ type: 'err', text: msg });
        showToast(msg, 'error');
        return;
      }
      if (kind === 'logo') setLogoUrl(json.url);
      else setFaviconUrl(json.url);

      const msg = kind === 'logo' ? 'Site logo updated.' : 'Favicon updated.';
      setActionMsg({ type: 'ok', text: msg });
      showToast(msg, 'success');
      await Promise.all([loadAdminOverview(token), refreshBranding()]);
    } catch {
      const msg = `Network error uploading ${kind}.`;
      setActionMsg({ type: 'err', text: msg });
      showToast(msg, 'error');
    } finally {
      setUploadingAsset(null);
    }
  }

  async function handleRemoveBrandAsset(kind: 'logo' | 'favicon') {
    if (!token) return;
    setActionMsg(null);
    setUploadingAsset(kind);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(kind === 'logo' ? { logo_url: '' } : { favicon_url: '' }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const msg = json.error || `Could not remove ${kind}.`;
        setActionMsg({ type: 'err', text: msg });
        showToast(msg, 'error');
        return;
      }
      if (kind === 'logo') setLogoUrl('');
      else setFaviconUrl('');
      const msg = kind === 'logo' ? 'Site logo removed.' : 'Favicon reset to default.';
      setActionMsg({ type: 'ok', text: msg });
      showToast(msg, 'info');
      await Promise.all([loadAdminOverview(token), refreshBranding()]);
    } catch {
      const msg = `Network error removing ${kind}.`;
      setActionMsg({ type: 'err', text: msg });
      showToast(msg, 'error');
    } finally {
      setUploadingAsset(null);
    }
  }

  async function handleSaveGoogleAuth(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;
    setActionMsg(null);

    if (googleAuthEnabled && !googleClientId.trim()) {
      const msg = 'Enter your Google Client ID before enabling Google Login.';
      setActionMsg({ type: 'err', text: msg });
      showToast(msg, 'error');
      return;
    }

    setSavingGoogleAuth(true);
    try {
      const payload: Record<string, unknown> = {
        google_auth_enabled: googleAuthEnabled,
        google_client_id: googleClientId.trim(),
      };
      if (googleClientSecret.trim()) {
        payload.google_client_secret = googleClientSecret.trim();
      }

      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const msg = json.error || 'Could not save Google Login settings.';
        setActionMsg({ type: 'err', text: msg });
        showToast(msg, 'error');
        return;
      }
      setGoogleClientSecret('');
      const msg = 'Google Login settings saved and credentials encrypted.';
      setActionMsg({ type: 'ok', text: msg });
      showToast(msg, 'success');
      await Promise.all([loadAdminOverview(token), refreshBranding()]);
    } catch {
      const msg = 'Network error saving Google Login settings.';
      setActionMsg({ type: 'err', text: msg });
      showToast(msg, 'error');
    } finally {
      setSavingGoogleAuth(false);
    }
  }

  async function handleClearGoogleSecret() {
    if (!token) return;
    setSavingGoogleAuth(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ clear_google_client_secret: true }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setGoogleClientSecret('');
        showToast('Stored Google Client Secret cleared', 'info');
        await loadAdminOverview(token);
      }
    } finally {
      setSavingGoogleAuth(false);
    }
  }

  async function submitPaymentGatewaySettings(options?: {
    clearBrandKey?: boolean;
    successMessage?: string;
  }) {
    if (!token) return;
    setActionMsg(null);
    setPaymentToast(null);

    const normalizedUrl = takapulseBaseUrl.trim().replace(/\/+$/, '');
    const trimmedKey = takapulseBrandKey.trim();
    const clearKey = Boolean(options?.clearBrandKey);
    const effectiveEnabled = clearKey ? false : takapulseEnabled;

    if (effectiveEnabled && !normalizedUrl) {
      const msg = 'Enter your TakaPulse App Base URL before enabling TakaPulse.';
      setPaymentToast({ type: 'err', text: msg });
      showToast(msg, 'error');
      return;
    }

    if (effectiveEnabled && !trimmedKey && !hasTakapulseBrandKey) {
      const msg = 'Enter your Brand Key before enabling TakaPulse.';
      setPaymentToast({ type: 'err', text: msg });
      showToast(msg, 'error');
      return;
    }

    setSavingPaymentGateways(true);
    try {
      const payload: Record<string, unknown> = {
        takapulse_enabled: effectiveEnabled,
        takapulse_base_url: normalizedUrl,
        manual_bkash_enabled: manualBkashEnabled,
        manual_bkash_number: manualBkashNumber.trim(),
        manual_nagad_enabled: manualNagadEnabled,
        manual_nagad_number: manualNagadNumber.trim(),
        manual_rocket_enabled: manualRocketEnabled,
        manual_rocket_number: manualRocketNumber.trim(),
      };
      if (clearKey) {
        payload.clear_takapulse_brand_key = true;
      } else if (trimmedKey) {
        payload.takapulse_brand_key = trimmedKey;
      }

      const res = await fetch('/api/admin/payment-settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok: boolean;
        error?: string;
        settings?: AdminPaymentSettingsPayload;
      };

      if (!res.ok || !json.ok || !json.settings) {
        const msg = json.error || 'Could not save payment gateway settings.';
        setPaymentToast({ type: 'err', text: msg });
        showToast(msg, 'error');
        return;
      }

      const saved = json.settings;
      setTakapulseEnabled(Boolean(saved.takapulse_enabled));
      setTakapulseBaseUrl(saved.takapulse_base_url || '');
      setTakapulseBrandKey('');
      setHasTakapulseBrandKey(Boolean(saved.has_brand_key));
      setManualBkashEnabled(Boolean(saved.manual_bkash_enabled));
      setManualBkashNumber(saved.manual_bkash_number || '');
      setManualNagadEnabled(Boolean(saved.manual_nagad_enabled));
      setManualNagadNumber(saved.manual_nagad_number || '');
      setManualRocketEnabled(Boolean(saved.manual_rocket_enabled));
      setManualRocketNumber(saved.manual_rocket_number || '');
      setPaymentSettingsUpdatedAt(saved.updated_at || '');

      const msg = options?.successMessage || 'Payment gateway settings saved successfully.';
      setPaymentToast({ type: 'ok', text: msg });
      showToast(msg, 'success');
    } catch {
      const msg = 'Network error saving payment gateway settings.';
      setPaymentToast({ type: 'err', text: msg });
      showToast(msg, 'error');
    } finally {
      setSavingPaymentGateways(false);
    }
  }

  async function handleSaveTakaPulseGateway(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await submitPaymentGatewaySettings({
      successMessage: 'TakaPulse gateway settings saved.',
    });
  }

  async function handleSaveManualMethods(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await submitPaymentGatewaySettings({
      successMessage: 'Manual mobile banking fallback methods saved.',
    });
  }

  function handleSelectTab(tab: AdminTab) {
    setActiveTab(tab);
    setMobileDrawerOpen(false);
  }

  if (authStatusLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090b] px-4">
        <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#0f111a] p-6 shadow-2xl shadow-black/50">
          <div className="h-6 w-36 animate-pulse rounded-lg bg-white/[0.06]" />
          <div className="mt-4 h-11 w-full animate-pulse rounded-xl bg-white/[0.06]" />
          <div className="mt-3 h-11 w-full animate-pulse rounded-xl bg-white/[0.06]" />
        </div>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#09090b] bg-[radial-gradient(ellipse_at_top,_rgba(99,102,241,0.16),_transparent_55%)] px-4 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-4 flex items-center justify-between text-xs text-zinc-400">
            <Link href="/" className="inline-flex items-center">
              <BrandMark size="sm" showText />
            </Link>
            <Link href="/dashboard" className="font-medium transition-colors hover:text-white">
              Merchant Dashboard
            </Link>
          </div>

          <PageTransition>
            <div className="rounded-2xl border border-white/10 bg-[#0f111a]/90 p-6 shadow-2xl shadow-black/60 backdrop-blur-md">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/25">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </div>

              <h1 className="mt-4 font-display text-lg font-bold text-white">
                {needsSetup ? 'Claim Admin Control Workspace' : 'Admin Control Sign-In'}
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                {needsSetup
                  ? 'Set a one-time admin passcode for this workspace to unlock global devices, SMS queue, and merchant controls.'
                  : envConfigured
                    ? 'Enter your configured admin passcode to manage devices, SMS queues, and merchants.'
                    : 'Enter your claimed admin passcode to access global devices, SMS queue, and merchant usage.'}
              </p>

              <form onSubmit={handleAdminAuthSubmit} className="mt-5 space-y-3">
                <div>
                  <label htmlFor="admin-passcode" className="block text-xs font-medium text-zinc-300">
                    {needsSetup ? 'Create Admin Passcode' : 'Admin Passcode'}
                  </label>
                  <input
                    id="admin-passcode"
                    type="password"
                    required
                    minLength={6}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="mt-1 block w-full min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                  />
                </div>

                {needsSetup ? (
                  <div>
                    <label htmlFor="admin-passcode-confirm" className="block text-xs font-medium text-zinc-300">
                      Confirm Passcode
                    </label>
                    <input
                      id="admin-passcode-confirm"
                      type="password"
                      required
                      minLength={6}
                      value={confirmPasscode}
                      onChange={(e) => setConfirmPasscode(e.target.value)}
                      placeholder="Re-enter passcode"
                      className="mt-1 block w-full min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                    />
                  </div>
                ) : null}

                {authError ? (
                  <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300">
                    {authError}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="flex w-full min-h-[46px] items-center justify-center rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition-all hover:from-indigo-400 hover:to-violet-500 active:scale-[0.98] disabled:opacity-60"
                >
                  {authBusy
                    ? 'Verifying...'
                    : needsSetup
                      ? 'Set Passcode & Open Admin'
                      : 'Sign In to Admin Workspace'}
                </button>
              </form>
            </div>
          </PageTransition>
        </div>
      </div>
    );
  }

  const smsQ = smsQuery.trim().toLowerCase();
  const visibleSms = (data?.sms_queue ?? []).filter((row) => {
    if (onlyUnmatched && row.status !== 'unused') return false;
    if (!smsQ) return true;
    return (
      row.trx_id.toLowerCase().includes(smsQ) ||
      row.merchant_name.toLowerCase().includes(smsQ) ||
      row.sender_number.toLowerCase().includes(smsQ) ||
      row.raw_body.toLowerCase().includes(smsQ) ||
      PROVIDER_META[row.provider].shortLabel.toLowerCase().includes(smsQ)
    );
  });

  const merchQ = merchantQuery.trim().toLowerCase();
  const visibleMerchants = (data?.merchants ?? []).filter((m) => {
    if (!merchQ) return true;
    return (
      m.business_name.toLowerCase().includes(merchQ) ||
      m.name.toLowerCase().includes(merchQ) ||
      m.email.toLowerCase().includes(merchQ)
    );
  });

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 pb-20 md:pb-0">
      <div className="mx-auto flex min-h-screen max-w-[1440px]">
        {/* Desktop Collapsible Admin Sidebar */}
        <aside
          className={`hidden md:flex md:shrink-0 md:flex-col border-r border-white/10 bg-[#0c0e16] transition-[width] duration-200 ease-out ${
            sidebarCollapsed ? 'md:w-[72px]' : 'md:w-[248px]'
          }`}
        >
          <div className="flex h-14 items-center justify-between border-b border-white/10 px-3.5">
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
                aria-label="Collapse admin sidebar"
                title="Collapse sidebar"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-white transition-colors"
              >
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {sidebarCollapsed ? (
            <div className="flex justify-center border-b border-white/[0.06] py-2">
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                aria-label="Expand admin sidebar"
                title="Expand sidebar"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-white transition-colors"
              >
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          <nav aria-label="Admin sections" className="flex-1 space-y-1 p-2.5">
            {ADMIN_NAV.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const flagged = data?.totals.flagged_attempts ?? 0;
              const pendingPlans = data?.totals.pending_plan_payments ?? 0;
              const showFraudBadge = item.id === 'fraud' && flagged > 0;
              const showPlanBadge = item.id === 'merchants' && pendingPlans > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  title={item.label}
                  aria-label={item.label}
                  className={`flex w-full min-h-[42px] items-center rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-3'
                  } ${
                    active
                      ? 'bg-indigo-500/15 text-indigo-300 ring-1 ring-inset ring-indigo-500/25 font-semibold'
                      : 'text-zinc-400 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {!sidebarCollapsed ? <span className="truncate">{item.label}</span> : null}
                  </span>
                  {!sidebarCollapsed && showFraudBadge ? (
                    <span className="rounded-full bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-300 ring-1 ring-rose-500/30 tabular-nums">
                      {flagged}
                    </span>
                  ) : !sidebarCollapsed && showPlanBadge ? (
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300 ring-1 ring-amber-500/30 tabular-nums">
                      {pendingPlans}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="border-t border-white/10 p-2.5 space-y-1">
            <Link
              href="/dashboard"
              title="Merchant Panel"
              className={`flex min-h-[40px] items-center rounded-xl text-xs font-medium text-zinc-400 transition-colors hover:bg-white/[0.05] hover:text-white ${
                sidebarCollapsed ? 'justify-center px-0' : 'gap-2 px-3'
              }`}
            >
              <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
              {!sidebarCollapsed ? <span>Merchant Panel</span> : null}
            </Link>
            <button
              type="button"
              onClick={() => setToken(null)}
              title="Sign Out"
              aria-label="Sign out of admin workspace"
              className={`flex w-full min-h-[40px] items-center rounded-xl text-xs font-semibold text-rose-400 transition-colors hover:bg-rose-500/10 hover:text-rose-300 ${
                sidebarCollapsed ? 'justify-center px-0' : 'gap-2 px-3'
              }`}
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              {!sidebarCollapsed ? <span>Sign Out</span> : null}
            </button>
          </div>
        </aside>

        {/* Mobile Slide-Out Drawer */}
        <AnimatePresence>
          {mobileDrawerOpen ? (
            <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Admin menu">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                onClick={() => setMobileDrawerOpen(false)}
                className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
              />
              <motion.aside
                initial={prefersReduced ? { opacity: 0 } : { x: '-100%' }}
                animate={prefersReduced ? { opacity: 1 } : { x: 0 }}
                exit={prefersReduced ? { opacity: 0 } : { x: '-100%' }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="fixed inset-y-0 left-0 flex w-[272px] max-w-[82vw] flex-col border-r border-white/10 bg-[#0f111a] shadow-2xl shadow-black/70"
              >
                <div className="flex h-14 items-center justify-between border-b border-white/10 px-4">
                  <Link href="/" className="flex items-center gap-2.5">
                    <BrandMark size="md" showText={false} />
                    <span className="font-display text-base font-bold text-white">
                      {branding.site_name} Admin
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setMobileDrawerOpen(false)}
                    aria-label="Close admin menu"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-white"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>

                <nav className="flex-1 space-y-1 p-3">
                  {ADMIN_NAV.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectTab(item.id)}
                        className={`flex w-full min-h-[44px] items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors ${
                          active
                            ? 'bg-indigo-500/15 text-indigo-300 ring-1 ring-inset ring-indigo-500/25 font-semibold'
                            : 'text-zinc-300 hover:bg-white/[0.05] hover:text-white'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>

                <div className="border-t border-white/10 p-3 space-y-1">
                  <Link
                    href="/dashboard"
                    onClick={() => setMobileDrawerOpen(false)}
                    className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-3.5 text-xs font-semibold text-zinc-300 hover:bg-white/[0.05] hover:text-white"
                  >
                    <LayoutDashboard className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                    <span>Switch to Merchant Panel</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileDrawerOpen(false);
                      setToken(null);
                    }}
                    className="flex w-full min-h-[44px] items-center gap-2.5 rounded-xl px-3.5 text-xs font-semibold text-rose-400 hover:bg-rose-500/10 hover:text-rose-300"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </motion.aside>
            </div>
          ) : null}
        </AnimatePresence>

        <div className="flex min-w-0 flex-1 flex-col">
          <header
            className={`sticky top-0 z-20 flex items-center justify-between gap-3 border-b px-3.5 transition-all duration-200 sm:px-6 ${
              scrolled
                ? 'h-12 border-white/10 bg-[#09090b]/88 shadow-lg shadow-black/40 backdrop-blur-md'
                : 'h-14 border-white/10 bg-[#09090b]/95 backdrop-blur-sm'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                aria-label="Open admin navigation drawer"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/[0.06] hover:text-white active:scale-[0.98] md:hidden shrink-0"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>
              <span className="hidden text-zinc-500 md:inline">Admin</span>
              <span className="hidden text-zinc-700 md:inline" aria-hidden="true">/</span>
              <h1 className="font-display font-bold text-white truncate">
                {activeTab === 'devices'
                  ? 'Android Device Heartbeats'
                  : activeTab === 'sms'
                    ? 'Global SMS Queue'
                    : activeTab === 'merchants'
                      ? 'Merchants & API Usage'
                      : activeTab === 'fraud'
                        ? 'Anti-Fraud Shield & Blacklist'
                        : 'Gateway & BEP20 Settings'}
              </h1>
              {data ? (
                <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300 shrink-0">
                  <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:hidden" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  </span>
                  <span>Live</span>
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  loadAdminOverview(token);
                  checkForUpdates(token);
                }}
                disabled={loadingData}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-semibold text-zinc-200 transition-all hover:border-white/20 hover:bg-white/[0.08] hover:text-white active:scale-[0.98] whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            </div>
          </header>

          <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
            <PageTransition>
              {data ? (
                <div className="space-y-6">
                  {/* Admin-Only Update Available Banner */}
                  <AnimatePresence initial={false}>
                    {updateInfo?.update_available && !updateBannerDismissed ? (
                      <motion.section
                        key="admin-update-banner"
                        role="status"
                        aria-live="polite"
                        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        className={`relative overflow-hidden rounded-2xl border p-4 sm:p-5 backdrop-blur-sm shadow-[0_12px_36px_-14px_rgba(99,102,241,0.3)] ${
                          updateState === 'started'
                            ? 'border-emerald-500/30 bg-gradient-to-r from-emerald-500/15 via-[#0f111a] to-teal-500/10'
                            : 'border-indigo-500/30 bg-gradient-to-r from-indigo-500/15 via-[#0f111a] to-violet-500/10'
                        }`}
                      >
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex items-start gap-3.5 min-w-0">
                            <div
                              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-lg ${
                                updateState === 'started'
                                  ? 'bg-gradient-to-br from-emerald-500 to-teal-600 shadow-emerald-500/25'
                                  : 'bg-gradient-to-br from-indigo-500 to-violet-600 shadow-indigo-500/25'
                              }`}
                            >
                              {updateState === 'updating' ? (
                                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                              ) : updateState === 'started' ? (
                                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                              ) : (
                                <ArrowUpCircle className="h-5 w-5" aria-hidden="true" />
                              )}
                            </div>

                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h2 className="font-display text-sm font-bold text-white">
                                  {updateState === 'started'
                                    ? 'Update in Progress'
                                    : updateState === 'updating'
                                      ? 'Starting Update'
                                      : 'Update Available'}
                                </h2>
                                <span
                                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ring-1 ${
                                    updateState === 'started'
                                      ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'
                                      : 'bg-indigo-500/15 text-indigo-300 ring-indigo-500/30'
                                  }`}
                                >
                                  v{updateInfo.current_version} → v{updateInfo.latest_version}
                                </span>
                              </div>

                              {updateState === 'updating' || updateState === 'started' ? (
                                <p
                                  className={`mt-1 text-xs font-medium ${
                                    updateState === 'started' ? 'text-emerald-300' : 'text-indigo-300'
                                  }`}
                                >
                                  {updateFeedback || 'Updating your site... Your data stays completely safe.'}
                                </p>
                              ) : (
                                <>
                                  <p className="mt-1 text-xs leading-relaxed text-zinc-400 line-clamp-2">
                                    {updateInfo.release_notes ||
                                      'A new release with performance and reliability improvements is ready to install. Your data stays completely safe.'}
                                  </p>
                                  {updateState === 'error' && updateFeedback ? (
                                    <p role="alert" className="mt-1 text-xs font-medium text-rose-400">
                                      {updateFeedback}
                                    </p>
                                  ) : null}
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 sm:pl-3">
                            {updateState === 'started' ? (
                              <span className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-500/20 border border-emerald-500/30 px-4 text-xs font-semibold text-emerald-300 whitespace-nowrap">
                                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                                <span>Update Started</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={handleTriggerUpdate}
                                disabled={updateState === 'updating'}
                                className="inline-flex min-h-[40px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 text-xs font-semibold text-white shadow-md shadow-indigo-500/25 transition-all hover:from-indigo-400 hover:to-violet-500 active:scale-[0.98] disabled:opacity-75 whitespace-nowrap"
                              >
                                {updateState === 'updating' ? (
                                  <>
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                    <span>Updating...</span>
                                  </>
                                ) : (
                                  <>
                                    <ArrowUpCircle className="h-4 w-4" aria-hidden="true" />
                                    <span>Update Now</span>
                                  </>
                                )}
                              </button>
                            )}

                            {updateState !== 'updating' ? (
                              <button
                                type="button"
                                onClick={() => setUpdateBannerDismissed(true)}
                                aria-label="Dismiss update banner"
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white"
                              >
                                <X className="h-4 w-4" aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                        </div>
                      </motion.section>
                    ) : null}
                  </AnimatePresence>

                  {/* Global Totals */}
                  <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                    <ScrollReveal delayMs={0}>
                      <div className={`${ADMIN_CARD_CLASS} h-full p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-white/20`}>
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-medium text-zinc-400">Global Verified Today</p>
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300 ring-1 ring-emerald-500/25">
                            Verified
                          </span>
                        </div>
                        <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                          <AnimatedCounter value={data.totals.global_verified_bdt} format="bdt" />
                        </p>
                        <p className="mt-0.5 text-xs text-zinc-500">All connected merchant sites</p>
                      </div>
                    </ScrollReveal>

                    <ScrollReveal delayMs={45}>
                      <div className={`${ADMIN_CARD_CLASS} h-full p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-white/20`}>
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-medium text-zinc-400">Android Heartbeats</p>
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300 ring-1 ring-emerald-500/25">
                            <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:hidden" />
                              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                            </span>
                            <span>Live</span>
                          </span>
                        </div>
                        <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                          <AnimatedCounter value={data.totals.online_devices} /> online
                        </p>
                        <p className="mt-0.5 text-xs text-rose-400 tabular-nums">
                          {data.totals.offline_devices} offline / revoked
                        </p>
                      </div>
                    </ScrollReveal>

                    <ScrollReveal delayMs={90}>
                      <div className={`${ADMIN_CARD_CLASS} h-full p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-white/20`}>
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-medium text-zinc-400">Unmatched SMS Queue</p>
                          <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-300 ring-1 ring-indigo-500/25">
                            Instant
                          </span>
                        </div>
                        <p className="mt-2 font-mono text-2xl font-bold text-amber-300 tabular-nums">
                          <AnimatedCounter value={data.totals.unmatched_sms} />
                        </p>
                        <p className="mt-0.5 text-xs text-zinc-500 tabular-nums">
                          {data.totals.total_api_requests} API calls · {data.totals.total_merchants} merchants
                        </p>
                      </div>
                    </ScrollReveal>

                    <ScrollReveal delayMs={135}>
                      <button
                        type="button"
                        onClick={() => handleSelectTab('fraud')}
                        className={`${ADMIN_CARD_CLASS} h-full w-full p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-rose-500/40 hover:bg-rose-500/[0.06] active:scale-[0.98]`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-medium text-zinc-400">Anti-Fraud &amp; Blacklist</p>
                          <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-300 ring-1 ring-rose-500/25">
                            Shield
                          </span>
                        </div>
                        <p className="mt-2 font-mono text-2xl font-bold text-rose-400 tabular-nums">
                          <AnimatedCounter value={data.totals.blacklist_count} /> blocked
                        </p>
                        <p className="mt-0.5 text-xs text-zinc-500 tabular-nums">
                          {data.totals.flagged_attempts} flagged attempts
                        </p>
                      </button>
                    </ScrollReveal>
                  </section>

                  {actionMsg ? (
                    <div
                      role="status"
                      className={`rounded-xl border px-4 py-3 text-xs font-medium ${
                        actionMsg.type === 'ok'
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                          : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                      }`}
                    >
                      {actionMsg.text}
                    </div>
                  ) : null}

                  {/* TAB 1: Connected Android Devices */}
                  {activeTab === 'devices' ? (
                    <ScrollReveal>
                      <section className={ADMIN_CARD_CLASS}>
                        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/10 p-5">
                          <div>
                            <h2 className="font-display text-base font-bold text-white">
                              Connected Android SMS Forwarders
                            </h2>
                            <p className="mt-0.5 text-xs text-zinc-400">
                              Monitor real-time device heartbeats, battery health, and revoke compromised forwarders.
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                            <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:hidden" />
                              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                            </span>
                            <span>{data.totals.online_devices} Live</span>
                          </span>
                        </div>

                        <div className="divide-y divide-white/[0.06]">
                          {data.devices.map((dev) => {
                            const isOnline = dev.status === 'online';
                            return (
                              <div
                                key={dev.id}
                                className="flex flex-col gap-3 p-4 transition-colors hover:bg-white/[0.03] sm:flex-row sm:items-center sm:justify-between"
                              >
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2 text-sm">
                                    <span className="font-semibold text-white">{dev.device_name}</span>
                                    <span aria-hidden="true" className="text-zinc-600">·</span>
                                    <span className="text-xs text-zinc-400">{dev.merchant_name}</span>
                                    <span aria-hidden="true" className="text-zinc-600">·</span>
                                    <span
                                      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${
                                        isOnline
                                          ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/25'
                                          : 'bg-rose-500/15 text-rose-300 ring-rose-500/25'
                                      }`}
                                    >
                                      {isOnline ? (
                                        <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:hidden" />
                                          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                                        </span>
                                      ) : (
                                        <WifiOff className="h-3 w-3" aria-hidden="true" />
                                      )}
                                      {isOnline ? <Wifi className="h-3 w-3" aria-hidden="true" /> : null}
                                      <span>
                                        {dev.status === 'online'
                                          ? 'Online'
                                          : dev.status === 'revoked'
                                            ? 'Revoked'
                                            : 'Offline'}
                                      </span>
                                    </span>
                                  </div>
                                  <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-xs text-zinc-400 tabular-nums">
                                    <span>{dev.sim_slot}</span>
                                    <span aria-hidden="true" className="text-zinc-600">·</span>
                                    <span className="inline-flex items-center gap-1">
                                      <Battery className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                                      {dev.battery_level}%
                                    </span>
                                    <span aria-hidden="true" className="text-zinc-600">·</span>
                                    <span>{dev.sms_received_count} SMS relayed</span>
                                    <span aria-hidden="true" className="text-zinc-600">·</span>
                                    <span className="inline-flex items-center gap-1">
                                      <Activity className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                                      Heartbeat {formatRelativeTime(dev.last_heartbeat_at)}
                                    </span>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  {dev.status !== 'online' ? (
                                    <button
                                      type="button"
                                      disabled={busyRowId === dev.id}
                                      onClick={() => handleDeviceStatusChange(dev.id, 'online')}
                                      className="min-h-[36px] rounded-xl border border-emerald-500/30 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-300 transition-all hover:bg-emerald-500/25 active:scale-[0.98] whitespace-nowrap"
                                    >
                                      Mark Online
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={busyRowId === dev.id}
                                      onClick={() => handleDeviceStatusChange(dev.id, 'offline')}
                                      className="min-h-[36px] rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-zinc-200 transition-all hover:bg-white/[0.08] hover:text-white active:scale-[0.98] whitespace-nowrap"
                                    >
                                      Set Offline
                                    </button>
                                  )}
                                  {dev.status !== 'revoked' ? (
                                    <button
                                      type="button"
                                      disabled={busyRowId === dev.id}
                                      onClick={() => handleDeviceStatusChange(dev.id, 'revoked')}
                                      className="min-h-[36px] rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 text-xs font-medium text-rose-300 transition-all hover:bg-rose-500/20 active:scale-[0.98] whitespace-nowrap"
                                    >
                                      Revoke
                                    </button>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    </ScrollReveal>
                  ) : null}

                  {/* TAB 2: Global SMS Queue + Manual Match */}
                  {activeTab === 'sms' ? (
                    <ScrollReveal>
                      <section className={ADMIN_CARD_CLASS}>
                        <div className="flex flex-col gap-3 border-b border-white/10 p-5">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h2 className="font-display text-base font-bold text-white">
                                  Global SMS Queue &amp; Manual Reconciliation
                                </h2>
                                <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-300 ring-1 ring-indigo-500/25">
                                  Instant
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-zinc-400">
                                Manually approve or match unmatched TrxIDs to pending merchant invoices instantly.
                              </p>
                            </div>

                            <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1 self-start sm:self-auto">
                              <button
                                type="button"
                                onClick={() => setOnlyUnmatched(true)}
                                className={`min-h-[34px] rounded-lg px-3 text-xs font-medium transition-all active:scale-[0.98] whitespace-nowrap ${
                                  onlyUnmatched
                                    ? 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-500/30 shadow-sm'
                                    : 'text-zinc-400 hover:text-white'
                                }`}
                              >
                                Unmatched ({data.totals.unmatched_sms})
                              </button>
                              <button
                                type="button"
                                onClick={() => setOnlyUnmatched(false)}
                                className={`min-h-[34px] rounded-lg px-3 text-xs font-medium transition-all active:scale-[0.98] whitespace-nowrap ${
                                  !onlyUnmatched
                                    ? 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-500/30 shadow-sm'
                                    : 'text-zinc-400 hover:text-white'
                                }`}
                              >
                                All SMS ({data.sms_queue.length})
                              </button>
                            </div>
                          </div>

                          {/* Quick Search Input */}
                          <div className="relative max-w-md">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
                            <input
                              type="text"
                              value={smsQuery}
                              onChange={(e) => setSmsQuery(e.target.value)}
                              placeholder="Search TrxID, merchant, sender, or wallet..."
                              aria-label="Filter global SMS queue"
                              className="block w-full min-h-[40px] rounded-xl border border-white/10 bg-white/[0.04] pl-9 pr-9 text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                            />
                            {smsQuery ? (
                              <button
                                type="button"
                                onClick={() => setSmsQuery('')}
                                aria-label="Clear SMS filter"
                                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-400 hover:bg-white/[0.08] hover:text-white"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                        </div>

                        {visibleSms.length === 0 ? (
                          <div className="p-10 text-center">
                            {smsQ ? (
                              <>
                                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-zinc-400">
                                  <SearchX className="h-6 w-6" aria-hidden="true" />
                                </div>
                                <p className="mt-3 text-sm font-semibold text-white">No matching SMS entries</p>
                                <p className="mt-1 text-xs text-zinc-400">
                                  Nothing matched &ldquo;{smsQuery}&rdquo; in this view.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSmsQuery('');
                                    setOnlyUnmatched(false);
                                  }}
                                  className="mt-4 inline-flex min-h-[36px] items-center rounded-xl border border-white/10 bg-white/[0.05] px-3.5 text-xs font-semibold text-zinc-200 transition-all hover:bg-white/[0.1] hover:text-white active:scale-[0.98]"
                                >
                                  Reset Filters
                                </button>
                              </>
                            ) : (
                              <>
                                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/15 text-emerald-300">
                                  <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                                </div>
                                <p className="mt-3 text-sm font-semibold text-white">All SMS entries are reconciled</p>
                                <p className="mt-1 text-xs text-zinc-400">No unmatched TrxIDs waiting in the queue.</p>
                              </>
                            )}
                          </div>
                        ) : (
                          <div className="divide-y divide-white/[0.06]">
                            {visibleSms.map((sms) => {
                              const matchingPendingInvoices = data.pending_invoices.filter(
                                (inv) => inv.user_id === sms.user_id
                              );
                              return (
                                <div
                                  key={sms.id}
                                  className="flex flex-col gap-3 p-4 transition-colors hover:bg-white/[0.03] lg:flex-row lg:items-center lg:justify-between"
                                >
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2 text-xs">
                                      <span className="font-mono text-sm font-semibold text-white">
                                        <HighlightText text={sms.trx_id} query={smsQuery} />
                                      </span>
                                      <CopyButton
                                        value={sms.trx_id}
                                        label=""
                                        ariaLabel={`Copy TrxID ${sms.trx_id}`}
                                        toastText={`Copied TrxID ${sms.trx_id}`}
                                        className="min-h-[26px] px-1.5 py-0.5 text-[10px]"
                                      />
                                      <span aria-hidden="true" className="text-zinc-600">·</span>
                                      <span className={`font-semibold ${PROVIDER_META[sms.provider].accentText}`}>
                                        <HighlightText text={PROVIDER_META[sms.provider].shortLabel} query={smsQuery} />
                                      </span>
                                      <span aria-hidden="true" className="text-zinc-600">·</span>
                                      <span className="font-mono font-semibold text-white tabular-nums">
                                        {formatBdt(sms.amount_bdt)}
                                      </span>
                                      <span aria-hidden="true" className="text-zinc-600">·</span>
                                      <span className="text-zinc-300">
                                        <HighlightText text={sms.merchant_name} query={smsQuery} />
                                      </span>
                                      <span aria-hidden="true" className="text-zinc-600">·</span>
                                      <span
                                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${
                                          sms.status === 'unused'
                                            ? 'bg-amber-500/15 text-amber-300 ring-amber-500/25'
                                            : 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/25'
                                        }`}
                                      >
                                        {sms.status === 'unused'
                                          ? 'Unmatched'
                                          : sms.status === 'manual'
                                            ? 'Manual Match'
                                            : 'Matched'}
                                      </span>
                                    </div>
                                    <p className="mt-1.5 text-xs text-zinc-400">
                                      <HighlightText text={sms.raw_body} query={smsQuery} />
                                    </p>
                                    <p className="mt-1 font-mono text-[11px] text-zinc-500 tabular-nums">
                                      Sender <HighlightText text={sms.sender_number} query={smsQuery} /> · {formatRelativeTime(sms.received_at)}
                                    </p>
                                  </div>

                                  {sms.status === 'unused' ? (
                                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center shrink-0">
                                      <select
                                        aria-label={`Select invoice for TrxID ${sms.trx_id}`}
                                        value={selectedInvoiceBySms[sms.id] ?? ''}
                                        onChange={(e) =>
                                          setSelectedInvoiceBySms((prev) => ({
                                            ...prev,
                                            [sms.id]: e.target.value,
                                          }))
                                        }
                                        className="min-h-[38px] rounded-xl border border-white/10 bg-[#0f111a] px-2.5 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                                      >
                                        <option value="">Approve without invoice</option>
                                        {matchingPendingInvoices.map((inv) => (
                                          <option key={inv.id} value={inv.id}>
                                            {inv.track_id} · {formatBdt(inv.amount_bdt)} ({inv.customer_name || 'Customer'})
                                          </option>
                                        ))}
                                      </select>
                                      <button
                                        type="button"
                                        disabled={busyRowId === sms.id}
                                        onClick={() => handleManualApproveSms(sms.id, sms.trx_id)}
                                        className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-3.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 transition-all hover:from-indigo-400 hover:to-violet-500 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
                                      >
                                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>Approve &amp; Match</span>
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/25 shrink-0">
                                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>{sms.matched_invoice_id ? `Invoice ${sms.matched_invoice_id}` : 'Approved'}</span>
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    </ScrollReveal>
                  ) : null}

                  {/* TAB 3: Merchants, 30-Day Subscriptions & API Usage */}
                  {activeTab === 'merchants' ? (
                    <div className="space-y-6">
                      {/* Pending & Recent 30-Day Plan Renewal Payments */}
                      <ScrollReveal>
                        <section className={`${ADMIN_CARD_CLASS} overflow-hidden`}>
                          <div className="flex flex-col gap-2 border-b border-white/10 p-5 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h2 className="font-display text-base font-bold text-white">
                                  30-Day Plan Renewal Approvals
                                </h2>
                                {(data.totals.pending_plan_payments ?? 0) > 0 ? (
                                  <span className="font-mono text-xs font-semibold text-amber-300 tabular-nums">
                                    · {data.totals.pending_plan_payments} pending review
                                  </span>
                                ) : (
                                  <span className="font-mono text-xs font-medium text-emerald-400 tabular-nums">
                                    · {data.totals.active_subscriptions ?? 0} active plans
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 text-xs text-zinc-400">
                                Verify merchant monthly subscription TrxIDs to grant +30 days immediately, or extend any merchant below.
                              </p>
                            </div>
                          </div>

                          {(data.subscription_payments ?? []).length === 0 ? (
                            <div className="p-6 text-center text-xs text-zinc-400">
                              No monthly plan payment submissions yet.
                            </div>
                          ) : (
                            <div className="divide-y divide-white/[0.06]">
                              {(data.subscription_payments ?? []).map((payment) => {
                                const isPending = payment.status === 'pending';
                                const isApproved = payment.status === 'approved';
                                const isBusy = busyRowId === payment.id;
                                return (
                                  <div
                                    key={payment.id}
                                    className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
                                  >
                                    <div className="min-w-0 space-y-1">
                                      <div className="flex flex-wrap items-center gap-2 text-xs">
                                        <span className="font-semibold text-white">
                                          {payment.business_name}
                                        </span>
                                        <span className="text-zinc-600" aria-hidden="true">·</span>
                                        <span className="font-mono font-bold text-indigo-300">
                                          {payment.trx_id}
                                        </span>
                                        <span className="text-zinc-600" aria-hidden="true">·</span>
                                        <span className={`font-semibold ${PROVIDER_META[payment.provider].accentText}`}>
                                          {PROVIDER_META[payment.provider].shortLabel}
                                        </span>
                                        <span className="text-zinc-600" aria-hidden="true">·</span>
                                        <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                                          {formatBdt(payment.amount_bdt)}
                                        </span>
                                      </div>
                                      <p className="font-mono text-[11px] text-zinc-400">
                                        {payment.merchant_email}
                                        {payment.sender_number ? ` · Sender ${payment.sender_number}` : ''}
                                        {' · '}
                                        {formatRelativeTime(payment.created_at)}
                                      </p>
                                    </div>

                                    {isPending ? (
                                      <div className="flex items-center gap-2 shrink-0">
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() =>
                                            handleReviewSubscriptionPayment(payment.id, 'approve', payment.trx_id)
                                          }
                                          className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
                                        >
                                          {isBusy ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                          ) : (
                                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                          )}
                                          <span>Approve (+30 Days)</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() =>
                                            handleReviewSubscriptionPayment(payment.id, 'reject', payment.trx_id)
                                          }
                                          className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/20 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
                                        >
                                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                          <span>Reject</span>
                                        </button>
                                      </div>
                                    ) : (
                                      <span
                                        className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${
                                          isApproved ? 'text-emerald-400' : 'text-rose-400'
                                        }`}
                                      >
                                        {isApproved ? (
                                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                        ) : (
                                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                        )}
                                        <span>{isApproved ? 'Approved (+30d)' : 'Rejected'}</span>
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </section>
                      </ScrollReveal>

                      {/* Merchants Table with Subscription Status & +30 Days Manual Extension */}
                      <ScrollReveal delayMs={40}>
                        <section className={`${ADMIN_CARD_CLASS} overflow-hidden`}>
                          <div className="flex flex-col gap-3 border-b border-white/10 p-5 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <h2 className="font-display text-base font-bold text-white">
                                Merchants, Plans &amp; Daily API Usage
                              </h2>
                              <p className="mt-0.5 text-xs text-zinc-400">
                                Manage 30-day merchant subscriptions, verify BDT throughput, and monitor device health.
                              </p>
                            </div>

                            <div className="relative w-full sm:w-64">
                              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
                              <input
                                type="text"
                                value={merchantQuery}
                                onChange={(e) => setMerchantQuery(e.target.value)}
                                placeholder="Search merchant or email..."
                                aria-label="Filter merchants"
                                className="block w-full min-h-[38px] rounded-xl border border-white/10 bg-white/[0.04] pl-9 pr-8 text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                              />
                              {merchantQuery ? (
                                <button
                                  type="button"
                                  onClick={() => setMerchantQuery('')}
                                  aria-label="Clear merchant search"
                                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-400 hover:bg-white/[0.08] hover:text-white"
                                >
                                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              ) : null}
                            </div>
                          </div>

                          {visibleMerchants.length === 0 ? (
                            <div className="p-10 text-center">
                              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-zinc-400">
                                <SearchX className="h-6 w-6" aria-hidden="true" />
                              </div>
                              <p className="mt-3 text-sm font-semibold text-white">No merchants matched</p>
                              <p className="mt-1 text-xs text-zinc-400">
                                No business matched &ldquo;{merchantQuery}&rdquo;.
                              </p>
                              <button
                                type="button"
                                onClick={() => setMerchantQuery('')}
                                className="mt-4 inline-flex min-h-[36px] items-center rounded-xl border border-white/10 bg-white/[0.05] px-3.5 text-xs font-semibold text-zinc-200 transition-all hover:bg-white/[0.1] hover:text-white active:scale-[0.98]"
                              >
                                Clear Search
                              </button>
                            </div>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs">
                                <thead className="border-b border-white/10 bg-white/[0.04] text-zinc-400">
                                  <tr>
                                    <th className="px-5 py-3 font-semibold">Merchant</th>
                                    <th className="px-5 py-3 font-semibold">30-Day Plan</th>
                                    <th className="px-5 py-3 font-semibold text-right">Daily Verified</th>
                                    <th className="px-5 py-3 font-semibold text-right">API / Keys</th>
                                    <th className="px-5 py-3 font-semibold text-right">Devices</th>
                                    <th className="px-5 py-3 font-semibold text-right">Plan Controls</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-white/[0.06]">
                                  {visibleMerchants.map((m) => {
                                    const planActive = m.effective_plan_status === 'active';
                                    const planPending = m.effective_plan_status === 'pending';
                                    const isExtending = busyRowId === `extend_${m.id}`;
                                    const isExpiring = busyRowId === `expire_${m.id}`;
                                    const expiryLabel = m.plan_expires_at
                                      ? new Date(m.plan_expires_at).toLocaleDateString('en-GB', {
                                          day: '2-digit',
                                          month: 'short',
                                          year: 'numeric',
                                        })
                                      : 'No expiry set';
                                    return (
                                      <tr key={m.id} className="transition-colors hover:bg-white/[0.03]">
                                        <td className="px-5 py-3.5">
                                          <div className="font-semibold text-white">
                                            <HighlightText text={m.business_name} query={merchantQuery} />
                                          </div>
                                          <div className="mt-0.5 text-[11px] text-zinc-400">
                                            <HighlightText text={m.name} query={merchantQuery} /> · <HighlightText text={m.email} query={merchantQuery} />
                                          </div>
                                        </td>
                                        <td className="px-5 py-3.5 whitespace-nowrap">
                                          <div className="flex items-center gap-1.5 font-semibold">
                                            {planActive ? (
                                              <span className="text-emerald-400">
                                                Active · {m.days_remaining}d left
                                              </span>
                                            ) : planPending ? (
                                              <span className="inline-flex items-center gap-1 text-amber-300">
                                                <Clock className="h-3 w-3" aria-hidden="true" />
                                                <span>Pending</span>
                                              </span>
                                            ) : (
                                              <span className="text-rose-400">Expired</span>
                                            )}
                                          </div>
                                          <div className="mt-0.5 font-mono text-[11px] text-zinc-500 tabular-nums">
                                            {expiryLabel}
                                          </div>
                                        </td>
                                        <td className="px-5 py-3.5 text-right font-mono font-semibold text-emerald-400 tabular-nums">
                                          {formatBdt(m.daily_verified_bdt)}
                                        </td>
                                        <td className="px-5 py-3.5 text-right font-mono text-zinc-200 tabular-nums whitespace-nowrap">
                                          {m.api_requests_today} calls · {m.active_keys} keys
                                        </td>
                                        <td className="px-5 py-3.5 text-right font-mono text-zinc-300 tabular-nums">
                                          <span className="inline-flex items-center justify-end gap-1.5">
                                            {m.online_devices > 0 ? (
                                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                                            ) : null}
                                            <span>{m.online_devices}/{m.total_devices}</span>
                                          </span>
                                        </td>
                                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                                          <div className="inline-flex items-center gap-1.5">
                                            <button
                                              type="button"
                                              disabled={isExtending || isExpiring}
                                              onClick={() => handleExtendMerchantPlan(m.id, m.business_name, 30)}
                                              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-indigo-500/35 bg-indigo-500/15 px-2.5 text-[11px] font-semibold text-indigo-200 transition-colors hover:bg-indigo-500/25 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
                                            >
                                              {isExtending ? (
                                                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                                              ) : (
                                                <CalendarPlus className="h-3 w-3" aria-hidden="true" />
                                              )}
                                              <span>+30 Days</span>
                                            </button>
                                            {planActive ? (
                                              <button
                                                type="button"
                                                disabled={isExtending || isExpiring}
                                                onClick={() => handleExpireMerchantPlan(m.id, m.business_name)}
                                                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 text-[11px] font-semibold text-rose-300 transition-colors hover:bg-rose-500/20 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
                                              >
                                                {isExpiring ? (
                                                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                                                ) : (
                                                  <Ban className="h-3 w-3" aria-hidden="true" />
                                                )}
                                                <span>Expire</span>
                                              </button>
                                            ) : null}
                                          </div>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </section>
                      </ScrollReveal>
                    </div>
                  ) : null}

                  {/* TAB 4: Anti-Fraud Shield & Admin Blacklist */}
                  {activeTab === 'fraud' ? (
                    <div className="space-y-6">
                      {/* Admin Blacklist Manager */}
                      <ScrollReveal>
                        <section className={`${ADMIN_CARD_CLASS} p-5`}>
                          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <h2 className="font-display text-base font-bold text-white">
                                Admin Blacklist (Blocked Senders &amp; Flagged TrxIDs)
                              </h2>
                              <p className="mt-0.5 text-xs text-zinc-400">
                                Blocked sender numbers and TrxIDs are rejected automatically across all hosted checkout verifications and incoming SMS feeds.
                              </p>
                            </div>
                          </div>

                        <form
                          onSubmit={handleAddBlacklist}
                          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12"
                        >
                          <div className="lg:col-span-3">
                            <label htmlFor="bl-type" className="block text-xs font-medium text-zinc-300">
                              Block Type
                            </label>
                            <select
                              id="bl-type"
                              value={blType}
                              onChange={(e) => setBlType(e.target.value as BlacklistEntryType)}
                              className="mt-1 block w-full min-h-[42px] rounded-xl border border-white/10 bg-[#0f111a] px-3 text-sm text-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                            >
                              <option value="sender">Sender Phone Number</option>
                              <option value="trx_id">Flagged TrxID</option>
                            </select>
                          </div>

                          <div className="lg:col-span-3">
                            <label htmlFor="bl-value" className="block text-xs font-medium text-zinc-300">
                              {blType === 'sender' ? 'Sender Number' : 'Transaction ID'}
                            </label>
                            <input
                              id="bl-value"
                              type="text"
                              required
                              value={blValue}
                              onChange={(e) => setBlValue(e.target.value)}
                              placeholder={blType === 'sender' ? '017XXXXXXXX' : 'e.g. FAKE998877'}
                              className="mt-1 block w-full min-h-[42px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                            />
                          </div>

                          <div className="lg:col-span-4">
                            <label htmlFor="bl-reason" className="block text-xs font-medium text-zinc-300">
                              Reason
                            </label>
                            <input
                              id="bl-reason"
                              type="text"
                              value={blReason}
                              onChange={(e) => setBlReason(e.target.value)}
                              placeholder="Repeated fake SMS or chargeback abuse"
                              className="mt-1 block w-full min-h-[42px] rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                            />
                          </div>

                          <div className="flex items-end lg:col-span-2">
                            <button
                              type="submit"
                              disabled={blBusy}
                              className="inline-flex w-full min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white shadow-md shadow-rose-600/20 transition-all hover:bg-rose-500 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
                            >
                              <Plus className="h-4 w-4" aria-hidden="true" />
                              <span>{blBusy ? 'Blocking...' : 'Block Entry'}</span>
                            </button>
                          </div>
                        </form>

                        <div className="mt-5 divide-y divide-white/[0.06] border-t border-white/10">
                          {(data.blacklist ?? []).length === 0 ? (
                            <div className="py-6 text-center text-xs text-zinc-500">
                              No blacklisted senders or TrxIDs currently active.
                            </div>
                          ) : (
                            (data.blacklist ?? []).map((entry) => (
                              <div
                                key={entry.id}
                                className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                              >
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2 text-xs">
                                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 font-semibold text-rose-300 ring-1 ring-rose-500/25">
                                      <Ban className="h-3 w-3" aria-hidden="true" />
                                      <span>{entry.entry_type === 'sender' ? 'Sender Number' : 'Flagged TrxID'}</span>
                                    </span>
                                    <span className="font-mono text-sm font-bold text-white">
                                      {entry.value}
                                    </span>
                                    <span aria-hidden="true" className="text-zinc-600">·</span>
                                    <span className="font-mono text-zinc-500 tabular-nums">
                                      {formatRelativeTime(entry.created_at)}
                                    </span>
                                  </div>
                                  <p className="mt-1 text-xs text-zinc-400">{entry.reason}</p>
                                </div>

                                <button
                                  type="button"
                                  disabled={busyRowId === entry.id}
                                  onClick={() => handleRemoveBlacklist(entry.id, entry.value)}
                                  className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-semibold text-zinc-200 transition-all hover:border-rose-500/30 hover:bg-rose-500/15 hover:text-rose-300 active:scale-[0.98] whitespace-nowrap shrink-0 self-start sm:self-auto"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Remove</span>
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                        </section>
                      </ScrollReveal>

                      {/* Suspicious & Repeated Failed Attempts */}
                      <ScrollReveal delayMs={60}>
                        <section className={ADMIN_CARD_CLASS}>
                          <div className="border-b border-white/10 p-5">
                            <h2 className="font-display text-base font-bold text-white">
                              Suspicious &amp; Auto-Flagged Verification Attempts
                            </h2>
                            <p className="mt-0.5 text-xs text-zinc-400">
                              Repeated failed TrxID submissions from the same IP or invoice trigger automatic temporary cooldown throttling.
                            </p>
                          </div>

                          {(data.fraud_alerts ?? []).length === 0 ? (
                            <div className="p-8 text-center">
                              <ShieldCheck className="mx-auto h-7 w-7 text-emerald-400" aria-hidden="true" />
                              <p className="mt-2 text-sm font-medium text-white">No suspicious attempts detected</p>
                              <p className="mt-1 text-xs text-zinc-400">
                                Failed verification throttling logs will appear here automatically.
                              </p>
                            </div>
                          ) : (
                            <div className="divide-y divide-white/[0.06]">
                              {(data.fraud_alerts ?? []).map((alert) => {
                                const alreadyBlocked = (data.blacklist ?? []).some(
                                  (b) => b.entry_type === 'trx_id' && b.value.toUpperCase() === alert.trx_id.toUpperCase()
                                );
                                return (
                                  <div
                                    key={alert.id}
                                    className="flex flex-col gap-3 p-4 transition-colors hover:bg-white/[0.03] sm:flex-row sm:items-center sm:justify-between"
                                  >
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-2 text-xs">
                                        <span className="font-mono text-sm font-bold text-white">
                                          {alert.trx_id}
                                        </span>
                                        <CopyButton
                                          value={alert.trx_id}
                                          label=""
                                          ariaLabel={`Copy flagged TrxID ${alert.trx_id}`}
                                          toastText={`Copied ${alert.trx_id}`}
                                          className="min-h-[26px] px-1.5 py-0.5 text-[10px]"
                                        />
                                        <span aria-hidden="true" className="text-zinc-600">·</span>
                                        <span className={`font-semibold ${PROVIDER_META[alert.provider].accentText}`}>
                                          {PROVIDER_META[alert.provider].shortLabel}
                                        </span>
                                        <span aria-hidden="true" className="text-zinc-600">·</span>
                                        <span
                                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${
                                            alert.flagged
                                              ? 'bg-rose-500/15 text-rose-300 ring-rose-500/25'
                                              : 'bg-amber-500/15 text-amber-300 ring-amber-500/25'
                                          }`}
                                        >
                                          {alert.flagged ? 'Auto-Flagged · Cooldown Triggered' : 'Failed Attempt'}
                                        </span>
                                      </div>
                                      <p className="mt-1.5 text-xs text-zinc-400">{alert.reason}</p>
                                      <p className="mt-1 font-mono text-[11px] text-zinc-500 tabular-nums">
                                        IP {alert.ip_address} · Invoice {alert.invoice_id} · {formatRelativeTime(alert.created_at)}
                                      </p>
                                    </div>

                                    <div className="shrink-0">
                                      {alreadyBlocked ? (
                                        <span className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-white/[0.06] px-3 text-xs font-semibold text-zinc-400 ring-1 ring-white/10">
                                          <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                                          <span>Blacklisted</span>
                                        </span>
                                      ) : (
                                        <button
                                          type="button"
                                          disabled={blBusy}
                                          onClick={() =>
                                            submitBlacklistEntry(
                                              'trx_id',
                                              alert.trx_id,
                                              `Flagged repeated attempt from IP ${alert.ip_address}`
                                            )
                                          }
                                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 text-xs font-semibold text-rose-300 transition-all hover:bg-rose-500/25 active:scale-[0.98] whitespace-nowrap"
                                        >
                                          <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                                          <span>Block TrxID</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </section>
                      </ScrollReveal>
                    </div>
                  ) : null}

                  {/* TAB 5: Payment Gateways, Site Branding, Google Login & USDT BEP20 Settings */}
                  {activeTab === 'settings' ? (
                    <div className="space-y-6">
                      {/* 0. Payment Gateways: TakaPulse Auto Gateway & Manual Mobile Banking Fallback */}
                      <ScrollReveal>
                        <section className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <CreditCard className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                                <h2 className="font-display text-base font-bold text-white">
                                  Payment Gateways
                                </h2>
                                <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-300 ring-1 ring-indigo-500/25">
                                  Dynamic Checkout
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-zinc-400">
                                Configure automated TakaPulse checkout and optional manual bKash, Nagad, or Rocket fallback numbers.
                              </p>
                            </div>
                            {paymentSettingsUpdatedAt ? (
                              <span className="text-[11px] text-zinc-500">
                                Updated {formatRelativeTime(paymentSettingsUpdatedAt)}
                              </span>
                            ) : null}
                          </div>

                          {paymentToast ? (
                            <div
                              role="status"
                              className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                                paymentToast.type === 'ok'
                                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                                  : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                              }`}
                            >
                              <span className="flex items-center gap-2">
                                {paymentToast.type === 'ok' ? (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                                ) : (
                                  <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                                )}
                                <span>{paymentToast.text}</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => setPaymentToast(null)}
                                aria-label="Dismiss notification"
                                className="rounded p-0.5 opacity-75 hover:opacity-100"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          ) : null}

                          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                            {/* TakaPulse Auto Gateway Card */}
                            <div className={`${ADMIN_CARD_CLASS} p-5`}>
                              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/30">
                                      <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                                    </span>
                                    <h3 className="font-display text-sm font-bold text-white">
                                      TakaPulse Auto Gateway
                                    </h3>
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ${
                                        takapulseEnabled
                                          ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/25'
                                          : 'bg-white/[0.06] text-zinc-400 ring-white/10'
                                      }`}
                                    >
                                      {takapulseEnabled ? 'Enabled' : 'Disabled'}
                                    </span>
                                  </div>
                                  <p className="mt-1 text-xs text-zinc-400">
                                    Connect your self-hosted TakaPulse payment gateway URL and Brand Key for instant automated verification.
                                  </p>
                                </div>

                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={takapulseEnabled}
                                  aria-label="Enable or disable TakaPulse Auto Gateway"
                                  onClick={() => setTakapulseEnabled((prev) => !prev)}
                                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 focus:ring-offset-[#09090b] ${
                                    takapulseEnabled ? 'bg-indigo-500' : 'bg-white/15'
                                  }`}
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                                      takapulseEnabled ? 'translate-x-5' : 'translate-x-0.5'
                                    }`}
                                  />
                                </button>
                              </div>

                              <form onSubmit={handleSaveTakaPulseGateway} className="mt-4 space-y-4">
                                <div>
                                  <label htmlFor="takapulse-base-url" className="block text-xs font-medium text-zinc-300">
                                    App Base URL
                                  </label>
                                  <input
                                    id="takapulse-base-url"
                                    type="url"
                                    value={takapulseBaseUrl}
                                    onChange={(e) => setTakapulseBaseUrl(e.target.value)}
                                    onBlur={() => setTakapulseBaseUrl((v) => v.trim().replace(/\/+$/, ''))}
                                    placeholder="https://pay.yourdomain.com"
                                    className="mt-1 block w-full min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                                  />
                                  <p className="mt-1 text-[11px] text-zinc-500">
                                    Normalized automatically with no trailing slash.
                                  </p>
                                </div>

                                <div>
                                  <div className="flex items-center justify-between gap-2">
                                    <label htmlFor="takapulse-brand-key" className="block text-xs font-medium text-zinc-300">
                                      Brand Key
                                    </label>
                                    {hasTakapulseBrandKey ? (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-500/25">
                                        <KeyRound className="h-2.5 w-2.5" aria-hidden="true" />
                                        <span>Encrypted &amp; Saved</span>
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="relative mt-1">
                                    <input
                                      id="takapulse-brand-key"
                                      type={showTakapulseBrandKey ? 'text' : 'password'}
                                      value={takapulseBrandKey}
                                      onChange={(e) => setTakapulseBrandKey(e.target.value)}
                                      placeholder={
                                        hasTakapulseBrandKey
                                          ? '•••••••••••••••• (enter new key to replace)'
                                          : 'Enter your TakaPulse Brand Key'
                                      }
                                      className="block w-full min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] pl-3 pr-10 font-mono text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setShowTakapulseBrandKey((v) => !v)}
                                      aria-label={showTakapulseBrandKey ? 'Hide Brand Key' : 'Show Brand Key'}
                                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-400 hover:bg-white/[0.08] hover:text-white"
                                    >
                                      {showTakapulseBrandKey ? (
                                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                                      ) : (
                                        <Eye className="h-4 w-4" aria-hidden="true" />
                                      )}
                                    </button>
                                  </div>
                                  {hasTakapulseBrandKey ? (
                                    <div className="mt-1.5 flex items-center justify-between text-[11px]">
                                      <span className="text-zinc-500">
                                        Saved key is protected and never shown again.
                                      </span>
                                      <button
                                        type="button"
                                        disabled={savingPaymentGateways}
                                        onClick={() =>
                                          submitPaymentGatewaySettings({
                                            clearBrandKey: true,
                                            successMessage: 'Saved TakaPulse Brand Key cleared.',
                                          })
                                        }
                                        className="font-semibold text-rose-400 hover:text-rose-300 hover:underline"
                                      >
                                        Clear Key
                                      </button>
                                    </div>
                                  ) : null}
                                </div>

                                {/* Auto-detected TakaPulse Webhook URL */}
                                <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-3.5">
                                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="min-w-0">
                                      <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-300">
                                        Webhook URL (Auto-Detected)
                                      </p>
                                      <p className="mt-0.5 break-all font-mono text-xs font-medium text-white">
                                        {`${(siteUrl.trim().replace(/\/+$/, '') || resolvedOrigin)}/api/webhooks/takapulse`}
                                      </p>
                                    </div>
                                    <CopyButton
                                      value={`${(siteUrl.trim().replace(/\/+$/, '') || resolvedOrigin)}/api/webhooks/takapulse`}
                                      label="Copy URL"
                                      toastText="TakaPulse Webhook URL copied"
                                    />
                                  </div>
                                </div>

                                <div className="flex justify-end pt-1">
                                  <button
                                    type="submit"
                                    disabled={savingPaymentGateways}
                                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-5 text-xs font-semibold text-white shadow-md shadow-indigo-500/25 transition-all hover:from-indigo-400 hover:to-violet-500 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
                                  >
                                    <Save className="h-4 w-4" aria-hidden="true" />
                                    <span>{savingPaymentGateways ? 'Saving...' : 'Save Settings'}</span>
                                  </button>
                                </div>
                              </form>
                            </div>

                            {/* Manual Payment Methods (Optional Fallback) Card */}
                            <div className={`${ADMIN_CARD_CLASS} p-5`}>
                              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/10 pb-4">
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="font-display text-sm font-bold text-white">
                                      Manual Payment Methods
                                    </h3>
                                    <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-300 ring-1 ring-white/10">
                                      Optional Fallback
                                    </span>
                                  </div>
                                  <p className="mt-1 text-xs text-zinc-400">
                                    Manage your bKash, Nagad, and Rocket personal or merchant receiving numbers for direct transfers.
                                  </p>
                                </div>
                              </div>

                              <form onSubmit={handleSaveManualMethods} className="mt-4 space-y-3.5">
                                {/* bKash */}
                                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                                  <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-2">
                                      <span
                                        className="h-2.5 w-2.5 rounded-full"
                                        style={{ backgroundColor: PROVIDER_META.bkash.brandHex }}
                                        aria-hidden="true"
                                      />
                                      <label htmlFor="manual-bkash-number" className="text-xs font-semibold text-white">
                                        bKash Number
                                      </label>
                                    </div>
                                    <button
                                      type="button"
                                      role="switch"
                                      aria-checked={manualBkashEnabled}
                                      aria-label="Enable or disable manual bKash"
                                      onClick={() => setManualBkashEnabled((prev) => !prev)}
                                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                                        manualBkashEnabled ? 'bg-indigo-500' : 'bg-white/15'
                                      }`}
                                    >
                                      <span
                                        aria-hidden="true"
                                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                                          manualBkashEnabled ? 'translate-x-5' : 'translate-x-0.5'
                                        }`}
                                      />
                                    </button>
                                  </div>
                                  <input
                                    id="manual-bkash-number"
                                    type="tel"
                                    inputMode="numeric"
                                    value={manualBkashNumber}
                                    onChange={(e) => setManualBkashNumber(e.target.value)}
                                    placeholder="017XXXXXXXX"
                                    className="mt-2.5 block w-full min-h-[42px] rounded-xl border border-white/10 bg-black/30 px-3 font-mono text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                                  />
                                </div>

                                {/* Nagad */}
                                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                                  <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-2">
                                      <span
                                        className="h-2.5 w-2.5 rounded-full"
                                        style={{ backgroundColor: PROVIDER_META.nagad.brandHex }}
                                        aria-hidden="true"
                                      />
                                      <label htmlFor="manual-nagad-number" className="text-xs font-semibold text-white">
                                        Nagad Number
                                      </label>
                                    </div>
                                    <button
                                      type="button"
                                      role="switch"
                                      aria-checked={manualNagadEnabled}
                                      aria-label="Enable or disable manual Nagad"
                                      onClick={() => setManualNagadEnabled((prev) => !prev)}
                                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                                        manualNagadEnabled ? 'bg-indigo-500' : 'bg-white/15'
                                      }`}
                                    >
                                      <span
                                        aria-hidden="true"
                                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                                          manualNagadEnabled ? 'translate-x-5' : 'translate-x-0.5'
                                        }`}
                                      />
                                    </button>
                                  </div>
                                  <input
                                    id="manual-nagad-number"
                                    type="tel"
                                    inputMode="numeric"
                                    value={manualNagadNumber}
                                    onChange={(e) => setManualNagadNumber(e.target.value)}
                                    placeholder="018XXXXXXXX"
                                    className="mt-2.5 block w-full min-h-[42px] rounded-xl border border-white/10 bg-black/30 px-3 font-mono text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                                  />
                                </div>

                                {/* Rocket */}
                                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                                  <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-2">
                                      <span
                                        className="h-2.5 w-2.5 rounded-full"
                                        style={{ backgroundColor: PROVIDER_META.rocket.brandHex }}
                                        aria-hidden="true"
                                      />
                                      <label htmlFor="manual-rocket-number" className="text-xs font-semibold text-white">
                                        Rocket Number
                                      </label>
                                    </div>
                                    <button
                                      type="button"
                                      role="switch"
                                      aria-checked={manualRocketEnabled}
                                      aria-label="Enable or disable manual Rocket"
                                      onClick={() => setManualRocketEnabled((prev) => !prev)}
                                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                                        manualRocketEnabled ? 'bg-indigo-500' : 'bg-white/15'
                                      }`}
                                    >
                                      <span
                                        aria-hidden="true"
                                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                                          manualRocketEnabled ? 'translate-x-5' : 'translate-x-0.5'
                                        }`}
                                      />
                                    </button>
                                  </div>
                                  <input
                                    id="manual-rocket-number"
                                    type="tel"
                                    inputMode="numeric"
                                    value={manualRocketNumber}
                                    onChange={(e) => setManualRocketNumber(e.target.value)}
                                    placeholder="019XXXXXXXXX"
                                    className="mt-2.5 block w-full min-h-[42px] rounded-xl border border-white/10 bg-black/30 px-3 font-mono text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                                  />
                                </div>

                                <div className="flex justify-end pt-1">
                                  <button
                                    type="submit"
                                    disabled={savingPaymentGateways}
                                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-5 text-xs font-semibold text-white shadow-md shadow-indigo-500/25 transition-all hover:from-indigo-400 hover:to-violet-500 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
                                  >
                                    <Save className="h-4 w-4" aria-hidden="true" />
                                    <span>{savingPaymentGateways ? 'Saving...' : 'Save Settings'}</span>
                                  </button>
                                </div>
                              </form>
                            </div>
                          </div>
                        </section>
                      </ScrollReveal>

                      {/* 1. Site Branding: Logo, Favicon, Name, Tagline & Optional Domain Override */}
                      <ScrollReveal delayMs={20}>
                        <section className={`${ADMIN_CARD_CLASS} p-5`}>
                          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/10 pb-4">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h2 className="font-display text-base font-bold text-white">
                                  Site Branding
                                </h2>
                                <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-300 ring-1 ring-indigo-500/25">
                                  White-Label
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-zinc-400">
                                Customize your site name, tagline, logo, and browser favicon across headers, sidebars, checkout pages, and footers.
                              </p>
                            </div>
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-300">
                              <Globe className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
                              <span className="truncate max-w-[200px] font-mono">
                                {(siteUrl.trim().replace(/\/+$/, '') || resolvedOrigin || 'Auto-detected')}
                              </span>
                            </span>
                          </div>

                          <form onSubmit={handleSaveBranding} className="mt-5 space-y-5">
                            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                              <div>
                                <label htmlFor="brand-site-name" className="block text-xs font-medium text-zinc-300">
                                  Site Name
                                </label>
                                <input
                                  id="brand-site-name"
                                  type="text"
                                  required
                                  maxLength={80}
                                  value={siteName}
                                  onChange={(e) => setSiteName(e.target.value)}
                                  placeholder="TakaPulse"
                                  className="mt-1 block w-full min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                                />
                              </div>

                              <div>
                                <label htmlFor="brand-site-tagline" className="block text-xs font-medium text-zinc-300">
                                  Tagline
                                </label>
                                <input
                                  id="brand-site-tagline"
                                  type="text"
                                  maxLength={160}
                                  value={siteTagline}
                                  onChange={(e) => setSiteTagline(e.target.value)}
                                  placeholder="Personal Payment Gateway & SMS Auto-Verifier"
                                  className="mt-1 block w-full min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                                />
                              </div>
                            </div>

                            <div>
                              <label htmlFor="brand-site-url" className="block text-xs font-medium text-zinc-300">
                                Custom Domain Override (Optional)
                              </label>
                              <input
                                id="brand-site-url"
                                type="url"
                                value={siteUrl}
                                onChange={(e) => setSiteUrl(e.target.value)}
                                placeholder="Leave blank to auto-detect live domain"
                                className="mt-1 block w-full min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                              />
                              <p className="mt-1 text-[11px] text-zinc-500">
                                Leave empty to detect your active site domain automatically for API docs, webhooks, and Google callback links.
                              </p>
                            </div>

                            {/* Logo & Favicon Upload Grid */}
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                              {/* Site Logo Upload */}
                              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold text-white">Site Logo</p>
                                    <p className="mt-0.5 text-[11px] text-zinc-400">
                                      PNG, JPG, SVG, or WebP (max 1.5 MB). Shown in Header, Sidebar, Checkout &amp; Footer.
                                    </p>
                                  </div>
                                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-white/[0.06] p-1">
                                    {logoUrl ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img
                                        src={logoUrl}
                                        alt="Site logo preview"
                                        referrerPolicy="no-referrer"
                                        className="h-full w-full object-contain"
                                      />
                                    ) : (
                                      <ImageIcon className="h-5 w-5 text-zinc-500" aria-hidden="true" />
                                    )}
                                  </div>
                                </div>

                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                  <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/15 px-3 text-xs font-semibold text-indigo-300 transition-colors hover:bg-indigo-500/25 active:scale-[0.98]">
                                    {uploadingAsset === 'logo' ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                    ) : (
                                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                                    )}
                                    <span>{uploadingAsset === 'logo' ? 'Uploading...' : 'Upload Logo'}</span>
                                    <input
                                      type="file"
                                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                                      disabled={uploadingAsset !== null}
                                      onChange={(e) => {
                                        const f = e.target.files?.[0] ?? null;
                                        handleUploadBrandAsset('logo', f);
                                        e.target.value = '';
                                      }}
                                      className="sr-only"
                                    />
                                  </label>

                                  {logoUrl ? (
                                    <button
                                      type="button"
                                      disabled={uploadingAsset !== null}
                                      onClick={() => handleRemoveBrandAsset('logo')}
                                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-rose-300 hover:border-rose-500/30 hover:bg-rose-500/15 active:scale-[0.98]"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>Remove</span>
                                    </button>
                                  ) : null}
                                </div>
                              </div>

                              {/* Favicon Upload */}
                              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold text-white">Browser Favicon</p>
                                    <p className="mt-0.5 text-[11px] text-zinc-400">
                                      PNG, ICO, or SVG (max 512 KB). Automatically applied to browser tabs.
                                    </p>
                                  </div>
                                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-white/[0.06] p-2">
                                    {faviconUrl ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img
                                        src={faviconUrl}
                                        alt="Favicon preview"
                                        referrerPolicy="no-referrer"
                                        className="h-7 w-7 object-contain"
                                      />
                                    ) : (
                                      <Globe className="h-5 w-5 text-zinc-500" aria-hidden="true" />
                                    )}
                                  </div>
                                </div>

                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                  <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/15 px-3 text-xs font-semibold text-indigo-300 transition-colors hover:bg-indigo-500/25 active:scale-[0.98]">
                                    {uploadingAsset === 'favicon' ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                    ) : (
                                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                                    )}
                                    <span>{uploadingAsset === 'favicon' ? 'Uploading...' : 'Upload Favicon'}</span>
                                    <input
                                      type="file"
                                      accept="image/png,image/x-icon,image/vnd.microsoft.icon,image/svg+xml,.ico"
                                      disabled={uploadingAsset !== null}
                                      onChange={(e) => {
                                        const f = e.target.files?.[0] ?? null;
                                        handleUploadBrandAsset('favicon', f);
                                        e.target.value = '';
                                      }}
                                      className="sr-only"
                                    />
                                  </label>

                                  {faviconUrl ? (
                                    <button
                                      type="button"
                                      disabled={uploadingAsset !== null}
                                      onClick={() => handleRemoveBrandAsset('favicon')}
                                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-rose-300 hover:border-rose-500/30 hover:bg-rose-500/15 active:scale-[0.98]"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>Remove</span>
                                    </button>
                                  ) : null}
                                </div>
                              </div>
                            </div>

                            <div className="flex justify-end pt-1">
                              <button
                                type="submit"
                                disabled={savingBranding}
                                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-5 text-xs font-semibold text-white shadow-md shadow-indigo-500/25 transition-all hover:from-indigo-400 hover:to-violet-500 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
                              >
                                <Save className="h-4 w-4" aria-hidden="true" />
                                <span>{savingBranding ? 'Saving...' : 'Save Site Branding'}</span>
                              </button>
                            </div>
                          </form>
                        </section>
                      </ScrollReveal>

                      {/* 1b. Branded SMS Radar APK Builder */}
                      <ScrollReveal delayMs={30}>
                        <BrandedApkBuilderCard
                          token={token}
                          brandName={siteName}
                          fallbackBaseUrl={
                            takapulseBaseUrl.trim().replace(/\/+$/, '') ||
                            siteUrl.trim().replace(/\/+$/, '') ||
                            resolvedOrigin
                          }
                          brandLogoUrl={logoUrl}
                          paymentSettingsVersion={`${paymentSettingsUpdatedAt}:${hasTakapulseBrandKey ? '1' : '0'}:${takapulseBaseUrl}`}
                        />
                      </ScrollReveal>

                      {/* 2. Google Login (OAuth 2.0) Settings */}
                      <ScrollReveal delayMs={40}>
                        <section className={`${ADMIN_CARD_CLASS} p-5`}>
                          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h2 className="font-display text-base font-bold text-white">
                                  Google Login
                                </h2>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ${
                                    googleAuthEnabled
                                      ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/25'
                                      : 'bg-white/[0.06] text-zinc-400 ring-white/10'
                                  }`}
                                >
                                  {googleAuthEnabled ? 'Enabled' : 'Disabled'}
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-zinc-400">
                                Let merchants sign in or create accounts with 1 click using Google. Credentials are encrypted at rest.
                              </p>
                            </div>

                            <button
                              type="button"
                              role="switch"
                              aria-checked={googleAuthEnabled}
                              aria-label="Enable or disable Google Login"
                              onClick={() => setGoogleAuthEnabled((prev) => !prev)}
                              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 focus:ring-offset-[#09090b] ${
                                googleAuthEnabled ? 'bg-indigo-500' : 'bg-white/15'
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                                  googleAuthEnabled ? 'translate-x-5' : 'translate-x-0.5'
                                }`}
                              />
                            </button>
                          </div>

                          <form onSubmit={handleSaveGoogleAuth} className="mt-5 space-y-4">
                            {/* Auto-detected Authorized Redirect URI */}
                            <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-3.5">
                              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                <div className="min-w-0">
                                  <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-300">
                                    Authorized Redirect URI (Auto-Detected)
                                  </p>
                                  <p className="mt-0.5 break-all font-mono text-xs font-medium text-white">
                                    {`${(siteUrl.trim().replace(/\/+$/, '') || resolvedOrigin)}/api/auth/google/callback`}
                                  </p>
                                </div>
                                <CopyButton
                                  value={`${(siteUrl.trim().replace(/\/+$/, '') || resolvedOrigin)}/api/auth/google/callback`}
                                  label="Copy URI"
                                  toastText="Google Redirect URI copied"
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                              <div>
                                <label htmlFor="google-client-id" className="block text-xs font-medium text-zinc-300">
                                  Google Client ID
                                </label>
                                <input
                                  id="google-client-id"
                                  type="text"
                                  value={googleClientId}
                                  onChange={(e) => setGoogleClientId(e.target.value)}
                                  placeholder="1234567890-xxxx.apps.googleusercontent.com"
                                  className="mt-1 block w-full min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                                />
                              </div>

                              <div>
                                <div className="flex items-center justify-between gap-2">
                                  <label htmlFor="google-client-secret" className="block text-xs font-medium text-zinc-300">
                                    Google Client Secret
                                  </label>
                                  {data.settings?.google_client_secret_configured ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-500/25">
                                      <KeyRound className="h-2.5 w-2.5" aria-hidden="true" />
                                      <span>Encrypted &amp; Saved</span>
                                    </span>
                                  ) : null}
                                </div>
                                <div className="relative mt-1">
                                  <input
                                    id="google-client-secret"
                                    type={showGoogleSecret ? 'text' : 'password'}
                                    value={googleClientSecret}
                                    onChange={(e) => setGoogleClientSecret(e.target.value)}
                                    placeholder={
                                      data.settings?.google_client_secret_configured
                                        ? '•••••••••••••••• (enter new secret to replace)'
                                        : 'GOCSPX-...'
                                    }
                                    className="block w-full min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] pl-3 pr-10 font-mono text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowGoogleSecret((v) => !v)}
                                    aria-label={showGoogleSecret ? 'Hide secret' : 'Show secret'}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-400 hover:bg-white/[0.08] hover:text-white"
                                  >
                                    {showGoogleSecret ? (
                                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                                    ) : (
                                      <Eye className="h-4 w-4" aria-hidden="true" />
                                    )}
                                  </button>
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                              <div className="flex items-center gap-3">
                                <p className="text-[11px] text-zinc-500">
                                  The saved secret is never shown again after saving.
                                </p>
                                {data.settings?.google_client_secret_configured ? (
                                  <button
                                    type="button"
                                    disabled={savingGoogleAuth}
                                    onClick={handleClearGoogleSecret}
                                    className="text-[11px] font-semibold text-rose-400 hover:text-rose-300 hover:underline"
                                  >
                                    Clear Secret
                                  </button>
                                ) : null}
                              </div>

                              <button
                                type="submit"
                                disabled={savingGoogleAuth}
                                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-5 text-xs font-semibold text-white shadow-md shadow-indigo-500/25 transition-all hover:from-indigo-400 hover:to-violet-500 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
                              >
                                <Save className="h-4 w-4" aria-hidden="true" />
                                <span>{savingGoogleAuth ? 'Saving...' : 'Save Google Login'}</span>
                              </button>
                            </div>
                          </form>
                        </section>
                      </ScrollReveal>

                      {/* 3. USDT BEP20 Settings */}
                      <ScrollReveal delayMs={80}>
                        <section className={`${ADMIN_CARD_CLASS} p-5`}>
                          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/10 pb-4">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h2 className="font-display text-base font-bold text-white">
                                  USDT ({USDT_BEP20_NETWORK}) Settings
                                </h2>
                                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300 ring-1 ring-emerald-500/25">
                                  No API Key Required
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-zinc-400">
                                Configure your receiving BEP20 wallet address and optional public lookup URL for automatic USDT transfer verification.
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {updateInfo?.current_version ? (
                                <span className="inline-flex items-center rounded-full border border-indigo-500/25 bg-indigo-500/15 px-2.5 py-1 font-mono text-[11px] font-semibold text-indigo-300 tabular-nums">
                                  v{updateInfo.current_version}
                                </span>
                              ) : null}
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] font-semibold text-zinc-200 tabular-nums">
                                <Coins className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                                <span>{data.totals.used_bep20_count} Verified</span>
                              </span>
                            </div>
                          </div>

                          <form onSubmit={handleSaveSettings} className="mt-5 space-y-4">
                            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                              <div className="lg:col-span-8">
                                <label htmlFor="bep20-wallet" className="block text-xs font-medium text-zinc-300">
                                  BEP20 Receiving Wallet Address
                                </label>
                                <input
                                  id="bep20-wallet"
                                  type="text"
                                  required
                                  value={bep20Wallet}
                                  onChange={(e) => setBep20Wallet(e.target.value)}
                                  placeholder="0x..."
                                  className="mt-1 block w-full min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-sm text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/25"
                                />
                                <p className="mt-1 text-[11px] text-zinc-500">
                                  Every USDT BEP20 invoice verifies incoming transfers match this exact receiver address on BSC.
                                </p>
                              </div>

                              <div className="lg:col-span-4">
                                <label htmlFor="usdt-bdt-rate" className="block text-xs font-medium text-zinc-300">
                                  USDT → BDT Reference Rate
                                </label>
                                <input
                                  id="usdt-bdt-rate"
                                  type="number"
                                  step="0.01"
                                  min="1"
                                  required
                                  value={usdtBdtRate}
                                  onChange={(e) => setUsdtBdtRate(e.target.value)}
                                  className="mt-1 block w-full min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-sm text-white tabular-nums focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/25"
                                />
                                <p className="mt-1 text-[11px] text-zinc-500">
                                  Used to display BDT equivalents alongside USDT totals.
                                </p>
                              </div>
                            </div>

                            <div>
                              <label htmlFor="bep20-api-url" className="block text-xs font-medium text-zinc-300">
                                Custom BSC Verification URL (Optional)
                              </label>
                              <input
                                id="bep20-api-url"
                                type="url"
                                value={bep20ApiUrl}
                                onChange={(e) => setBep20ApiUrl(e.target.value)}
                                placeholder="Leave blank to use automatic public lookup"
                                className="mt-1 block w-full min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/25"
                              />
                              <p className="mt-1 text-[11px] text-zinc-500">
                                Supports public BSC explorer lookup or compatible node URLs. Leave empty for built-in zero-key fallback.
                              </p>
                            </div>

                            <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5 sm:flex-row sm:items-center sm:justify-between">
                              <div className="min-w-0">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                                  Official USDT BEP20 Contract
                                </p>
                                <p className="mt-0.5 truncate font-mono text-xs text-zinc-200">
                                  {USDT_BEP20_CONTRACT}
                                </p>
                              </div>
                              <CopyButton
                                value={USDT_BEP20_CONTRACT}
                                label="Copy Contract"
                                toastText="USDT BEP20 contract copied"
                              />
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                              <p className="text-[11px] text-zinc-500">
                                {data.settings?.updated_at
                                  ? `Last updated ${formatRelativeTime(data.settings.updated_at)}`
                                  : 'Default settings active'}
                              </p>
                              <button
                                type="submit"
                                disabled={savingSettings}
                                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 px-5 text-xs font-semibold text-white shadow-md shadow-emerald-500/25 transition-all hover:from-emerald-400 hover:to-teal-500 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
                              >
                                <Save className="h-4 w-4" aria-hidden="true" />
                                <span>{savingSettings ? 'Saving...' : 'Save Settings'}</span>
                              </button>
                            </div>
                          </form>
                        </section>
                      </ScrollReveal>

                      <ScrollReveal delayMs={60}>
                        <section className={`${ADMIN_CARD_CLASS} overflow-hidden`}>
                          <div className="border-b border-white/10 p-5">
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="font-display text-base font-bold text-white">
                                Verified BEP20 Transaction Registry
                              </h2>
                              <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-300 ring-1 ring-indigo-500/25">
                                Duplicate Lock
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-zinc-400">
                              Every confirmed transaction hash is permanently recorded here so it can never be reused across invoices.
                            </p>
                          </div>

                          {(data.used_bep20_txs ?? []).length === 0 ? (
                            <div className="p-8 text-center">
                              <Coins className="mx-auto h-7 w-7 text-emerald-400" aria-hidden="true" />
                              <p className="mt-2 text-sm font-medium text-white">
                                No verified BEP20 transactions yet
                              </p>
                              <p className="mt-1 text-xs text-zinc-400">
                                Confirmed USDT transaction hashes will appear here automatically after verification.
                              </p>
                            </div>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs">
                                <thead className="border-b border-white/10 bg-white/[0.04] text-zinc-400">
                                  <tr>
                                    <th className="px-5 py-3 font-semibold">Transaction Hash</th>
                                    <th className="px-5 py-3 font-semibold">Invoice</th>
                                    <th className="px-5 py-3 font-semibold text-right">Amount</th>
                                    <th className="px-5 py-3 font-semibold">Sender</th>
                                    <th className="px-5 py-3 font-semibold text-right">Verified</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-white/[0.06]">
                                  {(data.used_bep20_txs ?? []).map((tx) => (
                                    <tr key={tx.tx_hash} className="transition-colors hover:bg-white/[0.03]">
                                      <td className="px-5 py-3.5">
                                        <div className="flex items-center gap-2">
                                          <span className="font-mono font-semibold text-white">
                                            {tx.tx_hash.slice(0, 12)}...{tx.tx_hash.slice(-8)}
                                          </span>
                                          <CopyButton
                                            value={tx.tx_hash}
                                            label=""
                                            ariaLabel={`Copy tx hash ${tx.tx_hash}`}
                                            toastText="Transaction hash copied"
                                            className="min-h-[26px] px-1.5 py-0.5 text-[10px]"
                                          />
                                        </div>
                                      </td>
                                      <td className="px-5 py-3.5 font-mono text-zinc-300">
                                        {tx.invoice_id}
                                      </td>
                                      <td className="px-5 py-3.5 text-right font-mono font-semibold text-emerald-400 tabular-nums">
                                        {formatUsdt(tx.amount_usdt)}
                                      </td>
                                      <td className="px-5 py-3.5 font-mono text-zinc-400">
                                        {tx.sender ? `${tx.sender.slice(0, 8)}...${tx.sender.slice(-6)}` : '—'}
                                      </td>
                                      <td className="px-5 py-3.5 text-right font-mono text-zinc-400 tabular-nums">
                                        {formatRelativeTime(tx.verified_at)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </section>
                      </ScrollReveal>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="h-24 animate-pulse rounded-2xl border border-white/10 bg-white/[0.04]" />
                  <div className="h-64 animate-pulse rounded-2xl border border-white/10 bg-white/[0.04]" />
                </div>
              )}
            </PageTransition>
          </main>
        </div>
      </div>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Mobile admin navigation"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-white/10 bg-[#0c0e16]/95 backdrop-blur-md md:hidden"
      >
        <div className="grid h-14 grid-cols-5 items-center">
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`flex h-full flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                  active ? 'text-indigo-400 font-semibold' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
