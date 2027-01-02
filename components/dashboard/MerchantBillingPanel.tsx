'use client';

import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import CopyButton from '@/components/CopyButton';
import ScrollReveal from '@/components/ScrollReveal';
import { useToast } from '@/components/ToastProvider';
import { formatClientFetchError, readApiJson } from '@/lib/http-client';
import { formatBdt, formatRelativeTime, PROVIDER_META } from '@/lib/sms-parser';
import type { MerchantSubscriptionSummary, PaymentProvider } from '@/lib/types';

interface MerchantBillingPanelProps {
  subscription: MerchantSubscriptionSummary;
  onRefresh: () => Promise<void>;
}

function formatExpiryDate(iso: string | null): string {
  if (!iso) return 'Not active yet';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Not active yet';
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function MerchantBillingPanel({
  subscription,
  onRefresh,
}: MerchantBillingPanelProps) {
  const { showToast } = useToast();
  const [provider, setProvider] = useState<PaymentProvider>('bkash');
  const [trxId, setTrxId] = useState('');
  const [senderNumber, setSenderNumber] = useState('');
  const [amountBdt, setAmountBdt] = useState(String(subscription.monthly_price_bdt || 500));
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const isActive = subscription.is_active;
  const effectiveStatus = subscription.effective_status;
  const hasPendingPayment = subscription.recent_payments.some((p) => p.status === 'pending');

  const paymentOptions: Array<{
    key: PaymentProvider;
    label: string;
    number: string;
    accent: string;
  }> = [
    {
      key: 'bkash' as PaymentProvider,
      label: 'bKash Personal',
      number: subscription.payment_numbers.bkash,
      accent: 'text-pink-400',
    },
    {
      key: 'nagad' as PaymentProvider,
      label: 'Nagad Personal',
      number: subscription.payment_numbers.nagad,
      accent: 'text-orange-400',
    },
    {
      key: 'rocket' as PaymentProvider,
      label: 'Rocket Personal',
      number: subscription.payment_numbers.rocket,
      accent: 'text-violet-400',
    },
  ].filter((item) => Boolean(item.number && item.number.trim()));

  async function handleSubmitRenewal(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);

    const cleanedTrx = trxId.trim().toUpperCase().replace(/\s+/g, '');
    if (cleanedTrx.length < 5) {
      setFeedback({ type: 'err', text: 'Enter the exact payment TrxID (at least 5 characters).' });
      return;
    }

    const parsedAmount = Number.parseFloat(amountBdt);
    if (!Number.isFinite(parsedAmount) || parsedAmount < (subscription.monthly_price_bdt || 500)) {
      setFeedback({
        type: 'err',
        text: `Minimum renewal amount is ${formatBdt(subscription.monthly_price_bdt || 500)} for 30 days.`,
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/merchant/billing/renew', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          trx_id: cleanedTrx,
          sender_number: senderNumber.trim(),
          amount_bdt: parsedAmount,
        }),
      });
      const { data: json, errorText } = await readApiJson<{ ok?: boolean; error?: string }>(res);
      if (!res.ok || !json?.ok) {
        const msg = errorText || `Could not submit your renewal TrxID (HTTP ${res.status}).`;
        setFeedback({ type: 'err', text: msg });
        showToast(msg, 'error');
        return;
      }

      setTrxId('');
      setSenderNumber('');
      const msg =
        'Renewal TrxID submitted. Once verified by Admin, 30 days will be added to your merchant plan.';
      setFeedback({ type: 'ok', text: msg });
      showToast('Renewal TrxID submitted for approval', 'success');
      await onRefresh();
    } catch (err) {
      const msg = formatClientFetchError(err, 'submitting renewal payment');
      setFeedback({ type: 'err', text: msg });
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Subscription Plan Status Card */}
      <ScrollReveal>
        <section
          className={`rounded-2xl border p-5 backdrop-blur-sm ${
            isActive
              ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
              : effectiveStatus === 'pending'
                ? 'border-amber-500/30 bg-amber-500/[0.06]'
                : 'border-rose-500/30 bg-rose-500/[0.07]'
          }`}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/[0.06] text-indigo-300 ring-1 ring-white/10">
                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                </span>
                <h2 className="font-display text-base font-bold text-white">
                  {subscription.plan_name}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold ${
                    isActive
                      ? 'text-emerald-300'
                      : effectiveStatus === 'pending'
                        ? 'text-amber-300'
                        : 'text-rose-300'
                  }`}
                >
                  {isActive ? (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : effectiveStatus === 'pending' ? (
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {isActive
                      ? 'Active'
                      : effectiveStatus === 'pending'
                        ? 'Pending Activation'
                        : 'Expired'}
                  </span>
                </span>
              </div>
              <p className="text-xs leading-relaxed text-zinc-300">
                {isActive
                  ? 'Your live API keys, Android SMS forwarder sync, and hosted checkout pages are active.'
                  : 'An active 30-day plan is required to accept hosted checkout payments, run live API calls, and sync SMS forwarder devices.'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:min-w-[260px]">
              <div className="rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-zinc-400">Days Left</p>
                <p className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
                  {isActive ? `${subscription.days_remaining}d` : '0d'}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-zinc-400">Valid Until</p>
                <p className="mt-1 font-mono text-xs font-semibold text-zinc-200 tabular-nums">
                  {formatExpiryDate(subscription.plan_expires_at)}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-white/10 pt-3.5 text-xs text-zinc-300">
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
              <CalendarClock className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
              <span>Monthly Fee: {formatBdt(subscription.monthly_price_bdt || 500)} / 30 days</span>
            </span>
            <span className="text-zinc-600" aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>Includes unlimited sites, 1-click webhook replay &amp; hosted checkout</span>
            </span>
          </div>
        </section>
      </ScrollReveal>

      {/* Renew 30-Day Plan Section */}
      <div className="grid gap-6 lg:grid-cols-12">
        <ScrollReveal delayMs={40} className="lg:col-span-5">
          <section className="h-full rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-sm">
            <h3 className="font-display text-sm font-bold text-white">
              Step 1 · Send {formatBdt(subscription.monthly_price_bdt || 500)} (Send Money)
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Send your monthly subscription fee to one of the official platform wallets below, then submit the TrxID on the right.
            </p>

            <div className="mt-4 space-y-2.5">
              {paymentOptions.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 text-xs text-zinc-400">
                  Platform billing wallet numbers have not been set yet. Contact the site administrator for renewal details.
                </div>
              ) : (
                paymentOptions.map((wallet) => (
                  <div
                    key={wallet.key}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/35 px-3.5 py-3"
                  >
                    <div className="min-w-0">
                      <p className={`text-xs font-semibold ${wallet.accent}`}>{wallet.label}</p>
                      <p className="mt-0.5 font-mono text-sm font-bold text-white tabular-nums">
                        {wallet.number}
                      </p>
                    </div>
                    <CopyButton
                      value={wallet.number}
                      label="Copy"
                      toastText={`${wallet.label} number copied`}
                    />
                  </div>
                ))
              )}
            </div>

            {hasPendingPayment ? (
              <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                You already have a renewal payment awaiting admin verification. Once approved, 30 days will be added automatically.
              </div>
            ) : null}
          </section>
        </ScrollReveal>

        <ScrollReveal delayMs={80} className="lg:col-span-7">
          <section className="h-full rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-sm">
            <h3 className="font-display text-sm font-bold text-white">
              Step 2 · Submit 30-Day Plan Renewal TrxID
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              Submitting a renewal before expiry adds 30 days on top of your existing expiration date.
            </p>

            <form onSubmit={handleSubmitRenewal} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="sub-provider" className="block text-xs font-medium text-zinc-300">
                  Payment Method
                </label>
                <select
                  id="sub-provider"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as PaymentProvider)}
                  className="mt-1 block w-full min-h-[42px] rounded-xl border border-white/10 bg-[#0f111a] px-3 text-sm text-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                >
                  <option value="bkash">bKash</option>
                  <option value="nagad">Nagad</option>
                  <option value="rocket">Rocket</option>
                </select>
              </div>

              <div>
                <label htmlFor="sub-amount" className="block text-xs font-medium text-zinc-300">
                  Amount Sent (BDT)
                </label>
                <input
                  id="sub-amount"
                  type="number"
                  min={subscription.monthly_price_bdt || 500}
                  step="1"
                  required
                  value={amountBdt}
                  onChange={(e) => setAmountBdt(e.target.value)}
                  className="mt-1 block w-full min-h-[42px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-sm text-white tabular-nums focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
              </div>

              <div>
                <label htmlFor="sub-trx" className="block text-xs font-medium text-zinc-300">
                  Transaction ID (TrxID)
                </label>
                <input
                  id="sub-trx"
                  type="text"
                  required
                  minLength={5}
                  maxLength={40}
                  value={trxId}
                  onChange={(e) => setTrxId(e.target.value.toUpperCase())}
                  placeholder="e.g. BK9X4T2M1A"
                  className="mt-1 block w-full min-h-[42px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-sm uppercase text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
              </div>

              <div>
                <label htmlFor="sub-sender" className="block text-xs font-medium text-zinc-300">
                  Sender Mobile Number
                </label>
                <input
                  id="sub-sender"
                  type="tel"
                  value={senderNumber}
                  onChange={(e) => setSenderNumber(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="mt-1 block w-full min-h-[42px] rounded-xl border border-white/10 bg-white/[0.04] px-3 font-mono text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{submitting ? 'Submitting Renewal...' : 'Submit 30-Day Renewal Payment'}</span>
                </button>
              </div>
            </form>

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
          </section>
        </ScrollReveal>
      </div>

      {/* Subscription Payment History */}
      <ScrollReveal delayMs={100}>
        <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] backdrop-blur-sm">
          <div className="border-b border-white/10 px-5 py-4">
            <h3 className="font-display text-sm font-bold text-white">
              Subscription Renewal History
            </h3>
            <p className="mt-0.5 text-xs text-zinc-400">
              Recent monthly plan TrxID submissions and approval status.
            </p>
          </div>

          {subscription.recent_payments.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-400">
              No subscription renewal payments submitted yet.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {subscription.recent_payments.map((payment) => {
                const isApproved = payment.status === 'approved';
                const isRejected = payment.status === 'rejected';
                return (
                  <div
                    key={payment.id}
                    className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-white">{payment.trx_id}</span>
                        <span aria-hidden="true" className="text-zinc-700">·</span>
                        <span className={`font-semibold ${(PROVIDER_META[payment.provider] ?? PROVIDER_META.bkash).accentText}`}>
                          {(PROVIDER_META[payment.provider] ?? PROVIDER_META.bkash).shortLabel}
                        </span>
                        <span aria-hidden="true" className="text-zinc-700">·</span>
                        <span className="font-mono font-semibold text-zinc-200 tabular-nums">
                          {formatBdt(payment.amount_bdt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-400 font-mono">
                        {payment.sender_number ? `From ${payment.sender_number} · ` : ''}
                        Submitted {formatRelativeTime(payment.created_at)}
                        {payment.admin_note ? ` · ${payment.admin_note}` : ''}
                      </p>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${
                        isApproved
                          ? 'text-emerald-400'
                          : isRejected
                            ? 'text-rose-400'
                            : 'text-amber-300'
                      }`}
                    >
                      {isApproved ? (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : isRejected ? (
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {isApproved
                          ? 'Approved (+30d)'
                          : isRejected
                            ? 'Rejected'
                            : 'Pending Review'}
                      </span>
                    </span>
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
