'use client';

import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  Coins,
  Copy,
  Download,
  ExternalLink,
  Languages,
  Loader2,
  Lock,
  Printer,
  QrCode,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import QRCode from 'qrcode';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatUsdt } from '@/lib/bep20';
import { BrandMark, useBranding } from '@/components/BrandingProvider';
import PageTransition from '@/components/PageTransition';
import { useToast } from '@/components/ToastProvider';
import { formatBdt, PROVIDER_META } from '@/lib/sms-parser';
import type { PaymentProvider, PublicInvoicePayload } from '@/lib/types';

interface HostedCheckoutClientProps {
  invoiceId: string;
}

type CheckoutLang = 'en' | 'bn';

const PROVIDERS: PaymentProvider[] = ['bkash', 'nagad', 'rocket'];

const PROVIDER_INSTRUCTIONS_BN: Record<PaymentProvider, [string, string]> = {
  bkash: [
    '১. bKash অ্যাপ বা *247# থেকে Send Money করুন।',
    '২. উপরের নম্বরে সঠিক টাকা পাঠিয়ে TrxID নিচে পেস্ট করুন।',
  ],
  nagad: [
    '১. Nagad অ্যাপ বা *167# থেকে Send Money করুন।',
    '২. উপরের নম্বরে সঠিক টাকা পাঠিয়ে TxnID নিচে পেস্ট করুন।',
  ],
  rocket: [
    '১. Rocket অ্যাপ বা *322# থেকে Send Money করুন।',
    '২. ১২-সংখ্যার নম্বরে সঠিক টাকা পাঠিয়ে TrxID নিচে দিন।',
  ],
};

const COPY_TEXT: Record<
  CheckoutLang,
  {
    dashboard: string;
    expires: string;
    paid: string;
    expired: string;
    sendMoney: string;
    dial: string;
    copyNumber: string;
    copyAmount: string;
    copied: string;
    copiedNumberToast: string;
    copiedAmountToast: string;
    qrShow: string;
    qrHide: string;
    qrCaption: string;
    enterTrx: (provider: string) => string;
    exact: string;
    paste: string;
    verifyBtn: string;
    verifyingBtn: string;
    trustFooter: string;
    verifiedTitle: string;
    verifiedSubtitle: (provider: string) => string;
    receiptLabel: string;
    trxIdLabel: string;
    invoiceLabel: string;
    walletLabel: string;
    verifiedAmountLabel: string;
    verifiedAtLabel: string;
    downloadReceipt: string;
    printReceipt: string;
    continueTo: (name: string) => string;
    returnDashboard: string;
    notFoundTitle: string;
    notFoundDesc: string;
    expiredTitle: string;
    expiredDesc: (name: string) => string;
    createNew: string;
    cooldownNotice: (secs: number) => string;
    emptyClipboard: string;
    manualPasteHint: string;
    shortTrxError: string;
  }
> = {
  en: {
    dashboard: 'Dashboard',
    expires: 'Expires',
    paid: 'Paid',
    expired: 'Expired',
    sendMoney: 'Send Money',
    dial: 'Dial',
    copyNumber: 'Copy Number',
    copyAmount: 'Copy Amount',
    copied: 'Copied!',
    copiedNumberToast: 'Copied! Wallet number ready to paste',
    copiedAmountToast: 'Copied! Exact BDT amount copied',
    qrShow: 'QR Code',
    qrHide: 'Hide QR',
    qrCaption: 'Scan with another phone to quickly read wallet number & exact amount',
    enterTrx: (p) => `Enter ${p} TrxID`,
    exact: 'Exact',
    paste: 'Paste',
    verifyBtn: 'Verify Payment Instantly',
    verifyingBtn: 'Verifying Payment...',
    trustFooter: 'Instant Auto-Verification · Single-Use TrxID Protected',
    verifiedTitle: 'Payment Verified Instantly',
    verifiedSubtitle: (p) => `Confirmed against your live ${p} SMS receipt.`,
    receiptLabel: 'Official Payment Receipt',
    trxIdLabel: 'Transaction ID',
    invoiceLabel: 'Invoice Track ID',
    walletLabel: 'Wallet',
    verifiedAmountLabel: 'Verified Amount',
    verifiedAtLabel: 'Verified At',
    downloadReceipt: 'Download Receipt',
    printReceipt: 'Print',
    continueTo: (name) => `Continue to ${name}`,
    returnDashboard: 'Return to Dashboard',
    notFoundTitle: 'Invoice Not Found',
    notFoundDesc: 'This checkout link is invalid or removed.',
    expiredTitle: 'Payment Window Expired',
    expiredDesc: (name) => `Request a fresh checkout link from ${name} to continue.`,
    createNew: 'Create New Invoice',
    cooldownNotice: (secs) => `Verification temporarily paused for ${secs}s due to repeated failed attempts.`,
    emptyClipboard: 'Clipboard is empty. Copy the TrxID from your SMS first.',
    manualPasteHint: 'Tap inside the field and hold to paste manually.',
    shortTrxError: 'Enter the full TrxID from your confirmation SMS (at least 6 characters).',
  },
  bn: {
    dashboard: 'ড্যাশবোর্ড',
    expires: 'মেয়াদ',
    paid: 'পরিশোধিত',
    expired: 'মেয়াদোত্তীর্ণ',
    sendMoney: 'সেন্ড মানি',
    dial: 'ডায়াল',
    copyNumber: 'নম্বর কপি',
    copyAmount: 'টাকা কপি',
    copied: 'কপি হয়েছে!',
    copiedNumberToast: 'কপি হয়েছে! নম্বরটি পেস্ট করতে প্রস্তুত',
    copiedAmountToast: 'কপি হয়েছে! সঠিক টাকার পরিমাণ কপি হয়েছে',
    qrShow: 'QR কোড',
    qrHide: 'QR লুকান',
    qrCaption: 'ওয়ালেট নম্বর ও সঠিক টাকার পরিমাণ দেখতে অন্য ফোনে স্ক্যান করুন',
    enterTrx: (p) => `${p} TrxID লিখুন`,
    exact: 'সঠিক পরিমাণ',
    paste: 'পেস্ট',
    verifyBtn: 'পেমেন্ট তাৎক্ষণিক যাচাই করুন',
    verifyingBtn: 'পেমেন্ট যাচাই হচ্ছে...',
    trustFooter: 'তাৎক্ষণিক অটো-ভেরিফিকেশন · একবার ব্যবহারযোগ্য TrxID সুরক্ষিত',
    verifiedTitle: 'পেমেন্ট সফলভাবে যাচাই হয়েছে',
    verifiedSubtitle: (p) => `আপনার ${p} এসএমএস রসিদের সাথে সাথেই মিলিয়ে নেওয়া হয়েছে।`,
    receiptLabel: 'অফিশিয়াল পেমেন্ট রসিদ',
    trxIdLabel: 'ট্রানজ্যাকশন আইডি',
    invoiceLabel: 'ইনভয়েস আইডি',
    walletLabel: 'ওয়ালেট',
    verifiedAmountLabel: 'পরিশোধিত টাকা',
    verifiedAtLabel: 'যাচাইয়ের সময়',
    downloadReceipt: 'রসিদ ডাউনলোড',
    printReceipt: 'প্রিন্ট',
    continueTo: (name) => `${name}-এ ফিরে যান`,
    returnDashboard: 'ড্যাশবোর্ডে ফিরে যান',
    notFoundTitle: 'ইনভয়েস পাওয়া যায়নি',
    notFoundDesc: 'এই পেমেন্ট লিংকটি সঠিক নয় অথবা মুছে ফেলা হয়েছে।',
    expiredTitle: 'পেমেন্টের সময় শেষ',
    expiredDesc: (name) => `পেমেন্ট সম্পন্ন করতে ${name} থেকে নতুন লিংক নিন।`,
    createNew: 'নতুন ইনভয়েস তৈরি করুন',
    cooldownNotice: (secs) => `একাধিক ভুল চেষ্টার কারণে ${secs} সেকেন্ড অপেক্ষা করুন।`,
    emptyClipboard: 'ক্লিপবোর্ড খালি। প্রথমে এসএমএস থেকে TrxID কপি করুন।',
    manualPasteHint: 'ঘরে ট্যাপ করে ধরে রেখে ম্যানুয়ালি পেস্ট করুন।',
    shortTrxError: 'আপনার কনফার্মেশন এসএমএস থেকে সম্পূর্ণ TrxID লিখুন (কমপক্ষে ৬ অক্ষর)।',
  },
};

function formatCountdown(expiresAtIso: string, nowMs: number): string {
  const diff = Math.max(0, Math.floor((new Date(expiresAtIso).getTime() - nowMs) / 1000));
  const mins = Math.floor(diff / 60);
  const secs = diff % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getMerchantInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'TP';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function formatReceiptDate(iso: string | null): string {
  const date = iso ? new Date(iso) : new Date();
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function HostedCheckoutClient({ invoiceId }: HostedCheckoutClientProps) {
  const pathname = usePathname();
  const effectiveInvoiceId = useMemo(() => {
    if (pathname && pathname.startsWith('/pay/')) {
      const segment = pathname.slice('/pay/'.length).split('/')[0];
      if (segment) {
        try {
          return decodeURIComponent(segment);
        } catch {
          return segment;
        }
      }
    }
    return invoiceId;
  }, [pathname, invoiceId]);
  const prefersReduced = useReducedMotion();
  const { showToast } = useToast();
  const { branding } = useBranding();
  const [lang, setLang] = useState<CheckoutLang>('en');
  const [invoice, setInvoice] = useState<PublicInvoicePayload | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<PaymentProvider>('bkash');
  const [trxId, setTrxId] = useState('');
  const [txHash, setTxHash] = useState('');
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [clipboardHint, setClipboardHint] = useState('');
  const [copiedType, setCopiedType] = useState<'number' | 'amount' | 'wallet' | 'usdt' | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [cooldownUntilMs, setCooldownUntilMs] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bep20QrCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const t = COPY_TEXT[lang];
  const isBep20 = invoice?.method === 'USDT_BEP20';
  const bep20Wallet = invoice?.bep20?.wallet_address ?? '';
  const bep20Amount = invoice?.amount_usdt ?? 0;

  const fetchInvoice = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/public/invoices/${encodeURIComponent(effectiveInvoiceId)}`, {
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error || 'Invoice not found.');
        setInvoice(null);
        return;
      }
      setInvoice(json.invoice);
      setSelectedProvider(json.invoice.provider);
      if (json.invoice.method === 'USDT_BEP20') {
        setShowQr(true);
      }
    } catch {
      setError('Could not reach payment service. Check your connection.');
    } finally {
      setLoading(false);
    }
  }, [effectiveInvoiceId]);

  useEffect(() => {
    fetchInvoice();
  }, [fetchInvoice]);

  useEffect(() => {
    if (!invoice || (invoice.status !== 'pending' && cooldownUntilMs <= Date.now())) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [invoice, cooldownUntilMs]);

  const activeMeta = PROVIDER_META[selectedProvider];
  const activeNumber = invoice ? invoice.payment_numbers[selectedProvider] : '';
  const cooldownRemaining = Math.max(0, Math.ceil((cooldownUntilMs - nowMs) / 1000));

  useEffect(() => {
    if (!showQr || !qrCanvasRef.current || !invoice || isBep20 || !activeNumber) return;
    const qrPayload = [
      `${branding.site_name} Pay`,
      `Wallet: ${activeMeta.shortLabel} Personal Send Money`,
      `Number: ${activeNumber}`,
      `Amount: BDT ${invoice.amount_bdt}`,
      `Ref: ${invoice.track_id}`,
    ].join('\n');

    QRCode.toCanvas(qrCanvasRef.current, qrPayload, {
      width: 148,
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    }).catch(() => {
      // Ignore canvas render errors
    });
  }, [showQr, invoice, isBep20, activeNumber, activeMeta.shortLabel, branding.site_name]);

  useEffect(() => {
    if (!showQr || !bep20QrCanvasRef.current || !invoice || !isBep20 || !bep20Wallet) return;
    QRCode.toCanvas(bep20QrCanvasRef.current, bep20Wallet, {
      width: 138,
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    }).catch(() => {
      // Ignore canvas render errors
    });
  }, [showQr, invoice, isBep20, bep20Wallet]);

  async function copyText(val: string, kind: 'number' | 'amount' | 'wallet' | 'usdt') {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedType(kind);
    const toastMsg =
      kind === 'wallet'
        ? lang === 'bn'
          ? 'কপি হয়েছে! BEP20 ওয়ালেট ঠিকানা পেস্ট করুন'
          : 'Copied! BEP20 wallet address ready'
        : kind === 'usdt'
          ? lang === 'bn'
            ? 'কপি হয়েছে! সঠিক USDT পরিমাণ কপি হয়েছে'
            : 'Copied! Exact USDT amount copied'
          : kind === 'number'
            ? t.copiedNumberToast
            : t.copiedAmountToast;
    showToast(toastMsg, 'success');
    window.setTimeout(() => setCopiedType(null), 1800);
  }

  async function handlePasteTrxId() {
    setClipboardHint('');
    try {
      const text = await navigator.clipboard.readText();
      const cleaned = text.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!cleaned) {
        setClipboardHint(t.emptyClipboard);
        return;
      }
      setTrxId(cleaned);
      showToast(lang === 'bn' ? 'TrxID পেস্ট হয়েছে' : 'TrxID pasted from clipboard', 'info');
    } catch {
      setClipboardHint(t.manualPasteHint);
    }
  }

  async function handlePasteTxHash() {
    setClipboardHint('');
    try {
      const text = await navigator.clipboard.readText();
      const cleaned = text.trim().toLowerCase().replace(/[^a-fx0-9]/g, '');
      if (!cleaned) {
        setClipboardHint(
          lang === 'bn'
            ? 'ক্লিপবোর্ড খালি। প্রথমে আপনার ট্রানজ্যাকশন হ্যাশ কপি করুন।'
            : 'Clipboard is empty. Copy your BSC transaction hash first.'
        );
        return;
      }
      setTxHash(cleaned);
      showToast(lang === 'bn' ? 'Tx Hash পেস্ট হয়েছে' : 'Transaction hash pasted', 'info');
    } catch {
      setClipboardHint(t.manualPasteHint);
    }
  }

  async function handleVerify(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!invoice || cooldownRemaining > 0) return;
    setError('');
    setClipboardHint('');

    const cleanTrx = trxId.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleanTrx.length < 6) {
      setError(t.shortTrxError);
      return;
    }

    setVerifying(true);
    try {
      const res = await fetch('/api/v1/payment/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoice_id: invoice.id,
          provider: selectedProvider,
          amount_bdt: invoice.amount_bdt,
          trx_id: cleanTrx,
        }),
      });
      const json = await res.json();
      if (res.status === 429 && typeof json.cooldown_seconds === 'number') {
        const until = Date.now() + json.cooldown_seconds * 1000;
        setCooldownUntilMs(until);
        setNowMs(Date.now());
        setError(json.error || t.cooldownNotice(json.cooldown_seconds));
        return;
      }
      if (!res.ok || !json.ok) {
        setError(json.error || 'Verification failed. Double-check your TrxID and provider.');
        return;
      }
      await fetchInvoice();
    } catch {
      setError('Network error while verifying TrxID. Please try again.');
    } finally {
      setVerifying(false);
    }
  }

  async function handleVerifyBep20(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!invoice || cooldownRemaining > 0) return;
    setError('');
    setClipboardHint('');

    const cleanHash = txHash.trim().toLowerCase();
    if (!/^0x[a-f0-9]{64}$/.test(cleanHash)) {
      setError(
        lang === 'bn'
          ? 'সঠিক BSC ট্রানজ্যাকশন হ্যাশ দিন (0x এবং ৬৪টি অক্ষর/সংখ্যা)।'
          : 'Enter a valid BSC transaction hash (0x followed by 64 hex characters).'
      );
      return;
    }

    setVerifying(true);
    try {
      const res = await fetch('/api/v2/payment/verify/bep20', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoice_id: invoice.id,
          tx_hash: cleanHash,
        }),
      });
      const json = await res.json();
      if (res.status === 429 && typeof json.cooldown_seconds === 'number') {
        const until = Date.now() + json.cooldown_seconds * 1000;
        setCooldownUntilMs(until);
        setNowMs(Date.now());
        setError(json.error || t.cooldownNotice(json.cooldown_seconds));
        return;
      }
      if (!res.ok || !json.ok) {
        setError(json.error || 'Could not verify BEP20 transfer. Wait a moment and retry.');
        return;
      }
      showToast(lang === 'bn' ? 'USDT BEP20 পেমেন্ট সফল হয়েছে!' : 'USDT BEP20 payment verified!', 'success');
      await fetchInvoice();
    } catch {
      setError('Network error while verifying BEP20 transaction. Please try again.');
    } finally {
      setVerifying(false);
    }
  }

  function handleDownloadReceipt() {
    if (!invoice) return;
    const canvas = document.createElement('canvas');
    const width = 840;
    const height = 1020;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Background
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, width, height);

    // Card surface
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(44, 44, width - 88, height - 88, 28);
    ctx.fill();
    ctx.stroke();

    // Indigo-Violet Header Strip
    const grad = ctx.createLinearGradient(44, 44, width - 44, 200);
    grad.addColorStop(0, '#4f46e5');
    grad.addColorStop(1, '#7c3aed');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(44, 44, width - 88, 176, [28, 28, 0, 0]);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 32px system-ui, -apple-system, sans-serif';
    ctx.fillText(branding.site_name, 88, 110);

    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '500 20px system-ui, -apple-system, sans-serif';
    ctx.fillText('Official Verified Payment Receipt', 88, 146);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 22px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(invoice.merchant_name, width - 88, 112);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '500 18px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(invoice.source_site || 'Verified Merchant', width - 88, 144);
    ctx.textAlign = 'left';

    // Verified Amount Banner
    ctx.fillStyle = '#ecfdf5';
    ctx.beginPath();
    ctx.roundRect(88, 260, width - 176, 130, 18);
    ctx.fill();

    ctx.fillStyle = '#047857';
    ctx.font = '700 18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAYMENT VERIFIED INSTANTLY', width / 2, 304);

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 46px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(
      invoice.method === 'USDT_BEP20' && invoice.amount_usdt
        ? formatUsdt(invoice.amount_usdt)
        : formatBdt(invoice.amount_bdt),
      width / 2,
      364
    );
    ctx.textAlign = 'left';

    // Rows
    const rows: Array<[string, string]> = [
      [
        invoice.method === 'USDT_BEP20' ? 'Transaction Hash (Tx)' : 'Transaction ID (TrxID)',
        invoice.matched_trx_id
          ? invoice.matched_trx_id.length > 26
            ? `${invoice.matched_trx_id.slice(0, 12)}…${invoice.matched_trx_id.slice(-10)}`
            : invoice.matched_trx_id
          : '—',
      ],
      ['Invoice Track ID', invoice.track_id],
      [
        'Payment Method',
        invoice.method === 'USDT_BEP20' ? 'USDT (BSC / BEP20)' : PROVIDER_META[invoice.provider].label,
      ],
      ['Customer', invoice.customer_name || 'Verified Customer'],
      ['Website / Source', invoice.source_site || invoice.merchant_name],
      ['Verified Date & Time', formatReceiptDate(invoice.verified_at)],
    ];

    let y = 456;
    rows.forEach(([label, val], idx) => {
      ctx.fillStyle = '#64748b';
      ctx.font = '500 20px system-ui, -apple-system, sans-serif';
      ctx.fillText(label, 92, y);

      ctx.fillStyle = '#0f172a';
      ctx.font = idx < 2 ? '700 22px ui-monospace, SFMono-Regular, monospace' : '600 21px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(val, width - 92, y);
      ctx.textAlign = 'left';

      if (idx < rows.length - 1) {
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(92, y + 26);
        ctx.lineTo(width - 92, y + 26);
        ctx.stroke();
      }
      y += 72;
    });

    // Footer
    ctx.fillStyle = '#64748b';
    ctx.font = '500 17px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Instant Auto-Verification · Single-Use TrxID Protected', width / 2, height - 92);

    const safeBrandFile = branding.site_name.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'Payment';
    const link = document.createElement('a');
    link.download = `${safeBrandFile}-Receipt-${invoice.track_id}.png`;
    link.href = canvas.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast(lang === 'bn' ? 'রসিদ ডাউনলোড হয়েছে' : 'Payment receipt downloaded', 'success');
  }

  function handlePrintReceipt() {
    if (typeof window !== 'undefined') {
      window.print();
    }
  }

  const isExpired =
    invoice?.status === 'expired' ||
    (invoice?.status === 'pending' && new Date(invoice.expires_at).getTime() <= nowMs);

  const instructions =
    lang === 'bn' ? PROVIDER_INSTRUCTIONS_BN[selectedProvider] : activeMeta.shortInstructions;

  return (
    <div className="relative min-h-screen bg-[#09090b] bg-[radial-gradient(ellipse_at_top,_rgba(99,102,241,0.16),_transparent_58%)] px-3.5 py-4 text-zinc-100 sm:px-4 sm:py-8 print:bg-white print:p-0 print:text-slate-900">
      <div className="mx-auto max-w-[432px]">
        {/* Minimal Top Nav with Bangla/English Toggle */}
        <div className="mb-3 flex items-center justify-between text-xs text-zinc-400 print:hidden">
          <Link
            href="/dashboard"
            className="inline-flex min-h-[34px] items-center gap-1 font-medium text-zinc-400 transition-all hover:text-white active:scale-[0.98]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.dashboard}</span>
          </Link>

          <div className="flex items-center gap-2.5">
            <BrandMark
              size="sm"
              showText
              textClassName="font-display font-bold tracking-tight text-white truncate max-w-[140px]"
            />
            <div
              role="group"
              aria-label="Language switcher"
              className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.04] p-0.5"
            >
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`inline-flex min-h-[26px] items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition-all active:scale-[0.97] ${
                  lang === 'en' ? 'bg-indigo-500 text-white shadow-sm' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Languages className="h-3 w-3" aria-hidden="true" />
                <span>EN</span>
              </button>
              <button
                type="button"
                onClick={() => setLang('bn')}
                className={`inline-flex min-h-[26px] items-center rounded-md px-2 text-[11px] font-semibold transition-all active:scale-[0.97] ${
                  lang === 'bn' ? 'bg-indigo-500 text-white shadow-sm' : 'text-zinc-400 hover:text-white'
                }`}
              >
                বাং
              </button>
            </div>
          </div>
        </div>

        <PageTransition>
          {loading ? (
            <div className="space-y-3.5 rounded-2xl border border-white/10 bg-[#0f111a] p-5 shadow-2xl shadow-black/70">
              <div className="flex items-center justify-between">
                <div className="h-9 w-36 animate-pulse rounded-lg bg-white/[0.06]" />
                <div className="h-9 w-28 animate-pulse rounded-lg bg-white/[0.06]" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-10 animate-pulse rounded-full bg-white/[0.06]" />
                ))}
              </div>
              <div className="h-28 animate-pulse rounded-xl bg-white/[0.06]" />
              <div className="h-12 animate-pulse rounded-xl bg-white/[0.06]" />
              <div className="h-12 animate-pulse rounded-xl bg-white/[0.06]" />
            </div>
          ) : !invoice ? (
            <div className="rounded-2xl border border-white/10 bg-[#0f111a] p-6 text-center shadow-2xl shadow-black/70">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-rose-500/15 text-rose-400 ring-1 ring-rose-500/30">
                <AlertCircle className="h-6 w-6" aria-hidden="true" />
              </div>
              <h1 className="mt-3 font-display text-lg font-bold text-white">{t.notFoundTitle}</h1>
              <p className="mt-1 text-xs text-zinc-400">{error || t.notFoundDesc}</p>
              <Link
                href="/dashboard"
                className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-indigo-500 px-5 text-sm font-semibold text-white hover:bg-indigo-600"
              >
                {t.returnDashboard}
              </Link>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0f111a]/95 backdrop-blur-md shadow-[0_24px_60px_-20px_rgba(0,0,0,0.95)] print:bg-white print:text-slate-900 print:shadow-none print:border-slate-300">
              {/* HEADER STRIP */}
              <div className="border-b border-white/10 bg-gradient-to-r from-white/[0.03] via-transparent to-indigo-500/10 px-4 py-3.5 print:border-slate-200 print:bg-slate-50">
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {branding.logo_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={branding.logo_url}
                        alt={branding.site_name}
                        referrerPolicy="no-referrer"
                        className="h-9 w-9 shrink-0 rounded-xl bg-white/[0.06] object-contain p-1 ring-1 ring-white/10"
                      />
                    ) : (
                      <div
                        aria-hidden="true"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 font-display text-xs font-bold text-white shadow-sm shadow-indigo-500/30"
                      >
                        {getMerchantInitials(invoice.merchant_name)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-bold text-white leading-tight print:text-slate-900">
                        {invoice.merchant_name}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-zinc-400 print:text-slate-500">
                        {invoice.track_id}
                      </p>
                    </div>
                  </div>

                  {/* Side-by-side countdown pill + bold amount badge */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {invoice.status === 'pending' && !isExpired ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-1 font-mono text-[11px] font-semibold text-amber-300 tabular-nums whitespace-nowrap">
                        <Clock className="h-3 w-3 text-amber-400" aria-hidden="true" />
                        <span>
                          {t.expires} {formatCountdown(invoice.expires_at, nowMs)}
                        </span>
                      </span>
                    ) : invoice.status === 'verified' ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 whitespace-nowrap">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        <span>{t.paid}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full border border-rose-500/30 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-300 whitespace-nowrap">
                        {t.expired}
                      </span>
                    )}

                    <span
                      className={`inline-flex items-center rounded-xl border px-2.5 py-1 font-mono text-sm font-bold tabular-nums whitespace-nowrap sm:text-base ${
                        isBep20
                          ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-200'
                          : 'border-indigo-500/30 bg-indigo-500/15 text-indigo-200'
                      }`}
                    >
                      {isBep20 && bep20Amount > 0 ? formatUsdt(bep20Amount) : formatBdt(invoice.amount_bdt)}
                    </span>
                  </div>
                </div>
              </div>

              <AnimatePresence mode="wait">
                {invoice.status === 'verified' ? (
                  <motion.div
                    key="verified-state"
                    initial={prefersReduced ? { opacity: 1 } : { opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="p-5 text-center"
                  >
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
                      <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
                    </div>
                    <p className="mt-2.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                      {t.receiptLabel}
                    </p>
                    <h1 className="mt-0.5 font-display text-lg font-bold text-white print:text-slate-900">
                      {t.verifiedTitle}
                    </h1>
                    <p className="mt-1 text-xs text-zinc-400 print:text-slate-600">
                      {isBep20
                        ? lang === 'bn'
                          ? 'BSC / BEP20 নেটওয়ার্কে আপনার USDT ট্রান্সফার যাচাই হয়েছে।'
                          : 'Confirmed on BSC / BEP20 network with single-use hash lock.'
                        : t.verifiedSubtitle(PROVIDER_META[invoice.provider].shortLabel)}
                    </p>

                    <dl className="mt-4 divide-y divide-white/[0.07] rounded-xl border border-white/10 bg-white/[0.03] text-left text-xs print:divide-slate-200 print:border-slate-200 print:bg-slate-50">
                      <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                        <dt className="text-zinc-400 shrink-0 print:text-slate-500">{isBep20 ? 'Tx Hash' : t.trxIdLabel}</dt>
                        <dd className="truncate font-mono font-bold text-white print:text-slate-900" title={invoice.matched_trx_id ?? ''}>
                          {invoice.matched_trx_id && invoice.matched_trx_id.length > 22
                            ? `${invoice.matched_trx_id.slice(0, 10)}…${invoice.matched_trx_id.slice(-8)}`
                            : invoice.matched_trx_id}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between px-3.5 py-2.5">
                        <dt className="text-zinc-400 print:text-slate-500">{t.invoiceLabel}</dt>
                        <dd className="font-mono font-semibold text-zinc-200 print:text-slate-800">{invoice.track_id}</dd>
                      </div>
                      <div className="flex items-center justify-between px-3.5 py-2.5">
                        <dt className="text-zinc-400 print:text-slate-500">{t.walletLabel}</dt>
                        <dd className="font-semibold text-white print:text-slate-900">
                          {isBep20 ? 'USDT (BSC / BEP20)' : PROVIDER_META[invoice.provider].label}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between px-3.5 py-2.5">
                        <dt className="text-zinc-400 print:text-slate-500">{t.verifiedAmountLabel}</dt>
                        <dd className="font-mono font-bold text-emerald-400 tabular-nums print:text-emerald-700">
                          {isBep20 && bep20Amount > 0 ? formatUsdt(bep20Amount) : formatBdt(invoice.amount_bdt)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between px-3.5 py-2.5">
                        <dt className="text-zinc-400 print:text-slate-500">{t.verifiedAtLabel}</dt>
                        <dd className="font-mono text-zinc-300 tabular-nums print:text-slate-700">
                          {formatReceiptDate(invoice.verified_at)}
                        </dd>
                      </div>
                    </dl>

                    {/* Downloadable & Printable Receipt Actions */}
                    <div className="mt-4 grid grid-cols-2 gap-2 print:hidden">
                      <button
                        type="button"
                        onClick={handleDownloadReceipt}
                        className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-semibold text-zinc-200 transition-all hover:border-indigo-400/40 hover:bg-indigo-500/10 hover:text-indigo-200 active:scale-[0.98] whitespace-nowrap"
                      >
                        <Download className="h-4 w-4" aria-hidden="true" />
                        <span>{t.downloadReceipt}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handlePrintReceipt}
                        className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-semibold text-zinc-200 transition-all hover:border-indigo-400/40 hover:bg-indigo-500/10 hover:text-indigo-200 active:scale-[0.98] whitespace-nowrap"
                      >
                        <Printer className="h-4 w-4" aria-hidden="true" />
                        <span>{t.printReceipt}</span>
                      </button>
                    </div>

                    <div className="mt-3 print:hidden">
                      {invoice.redirect_url && /^https?:\/\//i.test(invoice.redirect_url) ? (
                        <a
                          href={invoice.redirect_url}
                          rel="noopener noreferrer"
                          className="inline-flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition-all hover:brightness-110 active:scale-[0.98]"
                        >
                          <span>{t.continueTo(invoice.merchant_name)}</span>
                          <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        </a>
                      ) : (
                        <Link
                          href="/dashboard"
                          className="inline-flex w-full min-h-[46px] items-center justify-center rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition-all hover:brightness-110 active:scale-[0.98]"
                        >
                          {t.returnDashboard}
                        </Link>
                      )}
                    </div>
                  </motion.div>
                ) : isExpired ? (
                  <motion.div
                    key="expired-state"
                    initial={prefersReduced ? { opacity: 1 } : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="p-5 text-center"
                  >
                    <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400 ring-1 ring-rose-500/30">
                      <AlertCircle className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <h1 className="mt-3 font-display text-base font-bold text-white">
                      {t.expiredTitle}
                    </h1>
                    <p className="mt-1 text-xs text-zinc-400">
                      {t.expiredDesc(invoice.merchant_name)}
                    </p>
                    <Link
                      href="/"
                      className="mt-4 inline-flex w-full min-h-[44px] items-center justify-center rounded-xl bg-indigo-500 px-4 text-sm font-semibold text-white hover:bg-indigo-600"
                    >
                      {t.createNew}
                    </Link>
                  </motion.div>
                ) : isBep20 ? (
                  <motion.div
                    key="bep20-pending-state"
                    initial={prefersReduced ? { opacity: 1 } : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="p-4 space-y-3.5"
                  >
                    {/* Network Warning Banner */}
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-200">
                      <span className="inline-flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
                        <span>BSC / BEP20 ONLY</span>
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-300 ring-1 ring-emerald-500/30">
                        <Coins className="h-3 w-3" aria-hidden="true" />
                        <span>USDT</span>
                      </span>
                    </div>

                    {/* Crypto Send Card */}
                    <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/15 via-[#111520] to-[#0f111a] p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                            {lang === 'bn' ? 'সঠিক পরিমাণ পাঠান' : 'Send Exact Amount'}
                          </p>
                          <p className="font-mono text-2xl font-bold text-white tabular-nums">
                            {formatUsdt(bep20Amount)}
                          </p>
                          <p className="text-[11px] text-zinc-400 tabular-nums">
                            ≈ {formatBdt(invoice.amount_bdt)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(String(bep20Amount), 'usdt')}
                          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-all active:scale-[0.97] whitespace-nowrap shrink-0 ${
                            copiedType === 'usdt'
                              ? 'border-emerald-500/50 bg-emerald-500 text-white'
                              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
                          }`}
                        >
                          {copiedType === 'usdt' ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{copiedType === 'usdt' ? t.copied : 'Copy'}</span>
                        </button>
                      </div>

                      {/* Receiving Wallet Address */}
                      <div className="mt-3">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-zinc-300">
                            {lang === 'bn' ? 'BEP20 ওয়ালেট ঠিকানা' : 'BEP20 Wallet Address'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowQr((prev) => !prev)}
                            className="inline-flex items-center gap-1 font-semibold text-emerald-300 hover:text-emerald-200"
                          >
                            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{showQr ? t.qrHide : t.qrShow}</span>
                          </button>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl bg-black/50 px-3 py-2 ring-1 ring-white/10">
                          <span
                            className="truncate font-mono text-xs font-bold text-white select-all"
                            title={bep20Wallet}
                          >
                            {bep20Wallet || 'Not configured'}
                          </span>
                          {bep20Wallet ? (
                            <button
                              type="button"
                              onClick={() => copyText(bep20Wallet, 'wallet')}
                              aria-label="Copy BEP20 wallet address"
                              className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-all active:scale-[0.97] whitespace-nowrap shrink-0 ${
                                copiedType === 'wallet'
                                  ? 'bg-emerald-500 text-white'
                                  : 'bg-indigo-500 text-white hover:bg-indigo-400'
                              }`}
                            >
                              {copiedType === 'wallet' ? (
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              <span>{copiedType === 'wallet' ? t.copied : 'Copy'}</span>
                            </button>
                          ) : null}
                        </div>
                      </div>

                      {/* Scannable QR Code (High-contrast white frame for reliable scanning) */}
                      <AnimatePresence>
                        {showQr && bep20Wallet ? (
                          <motion.div
                            key="bep20-qr-drawer"
                            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                            transition={{ duration: 0.18 }}
                            className="overflow-hidden"
                          >
                            <div className="mt-2.5 flex items-center gap-3 rounded-xl border border-white/10 bg-black/40 p-2.5">
                              <div className="shrink-0 rounded-lg bg-white p-1.5 shadow-sm">
                                <canvas
                                  ref={bep20QrCanvasRef}
                                  aria-label={`QR code for BEP20 wallet ${bep20Wallet}`}
                                  className="h-[138px] w-[138px] block rounded"
                                />
                              </div>
                              <div className="min-w-0 space-y-1 text-[11px] leading-snug text-zinc-400">
                                <p className="font-semibold text-white">
                                  {lang === 'bn' ? 'যেকোনো BSC ওয়ালেট দিয়ে স্ক্যান করুন' : 'Scan with any BEP20 wallet'}
                                </p>
                                <p>
                                  {lang === 'bn'
                                    ? 'Binance, Trust Wallet বা MetaMask (BNB Smart Chain) থেকে USDT পাঠান।'
                                    : 'Send from Binance, Trust Wallet, or MetaMask using BNB Smart Chain (BEP20).'}
                                </p>
                                <p className="font-mono text-[10px] text-amber-300">
                                  {lang === 'bn' ? 'TRC20/ERC20 পাঠাবেন না।' : 'Do not send TRC20 or ERC20.'}
                                </p>
                              </div>
                            </div>
                          </motion.div>
                        ) : null}
                      </AnimatePresence>
                    </div>

                    {/* Transaction Hash Form */}
                    <form onSubmit={handleVerifyBep20} className="space-y-3">
                      <div>
                        <div className="flex items-center justify-between">
                          <label htmlFor="checkout-txhash" className="text-xs font-semibold text-zinc-200">
                            {lang === 'bn' ? 'Transaction Hash (tx_hash)' : 'Transaction Hash (tx_hash)'}
                          </label>
                          <span className="font-mono text-[10px] font-semibold text-emerald-400">
                            BSC / BEP20
                          </span>
                        </div>

                        <div className="relative mt-1.5">
                          <input
                            id="checkout-txhash"
                            type="text"
                            autoComplete="off"
                            required
                            value={txHash}
                            onChange={(e) => {
                              setTxHash(e.target.value.trim());
                              if (error) setError('');
                            }}
                            placeholder="0x..."
                            className="block w-full min-h-[48px] rounded-xl border border-white/10 bg-white/[0.04] pl-3.5 pr-[86px] font-mono text-xs font-semibold text-white placeholder:font-normal placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/25"
                          />
                          <button
                            type="button"
                            onClick={handlePasteTxHash}
                            aria-label="Paste transaction hash from clipboard"
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-white/[0.08] px-2.5 text-xs font-semibold text-zinc-200 transition-all hover:bg-emerald-500/20 hover:text-emerald-200 active:scale-[0.97]"
                          >
                            <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t.paste}</span>
                          </button>
                        </div>

                        {clipboardHint ? (
                          <p className="mt-1 text-[11px] text-zinc-400">{clipboardHint}</p>
                        ) : null}
                      </div>

                      <AnimatePresence>
                        {cooldownRemaining > 0 ? (
                          <motion.div
                            key="bep20-cooldown-alert"
                            role="alert"
                            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0 }}
                            className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs font-medium text-amber-200"
                          >
                            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                            <span className="tabular-nums">{t.cooldownNotice(cooldownRemaining)}</span>
                          </motion.div>
                        ) : error ? (
                          <motion.div
                            key="bep20-verify-error"
                            role="alert"
                            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.15 }}
                            className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs font-medium text-rose-300"
                          >
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                            <span>{error}</span>
                          </motion.div>
                        ) : null}
                      </AnimatePresence>

                      <button
                        type="submit"
                        disabled={verifying || cooldownRemaining > 0}
                        className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 px-4 text-sm font-semibold text-white shadow-lg shadow-emerald-500/20 transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0f111a]"
                      >
                        {verifying ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span>
                          {verifying
                            ? lang === 'bn'
                              ? 'ব্লকচেইনে যাচাই হচ্ছে...'
                              : 'Verifying on BSC...'
                            : cooldownRemaining > 0
                              ? `${cooldownRemaining}s`
                              : lang === 'bn'
                                ? 'BEP20 পেমেন্ট যাচাই করুন'
                                : 'Verify BEP20 Payment'}
                        </span>
                      </button>
                    </form>
                  </motion.div>
                ) : (
                  <motion.div
                    key="pending-state"
                    initial={prefersReduced ? { opacity: 1 } : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="p-4 space-y-3.5"
                  >
                    {/* PROVIDER SELECTOR */}
                    <div role="radiogroup" aria-label="Select mobile wallet provider" className="grid grid-cols-3 gap-2">
                      {PROVIDERS.map((p) => {
                        const meta = PROVIDER_META[p];
                        const active = selectedProvider === p;
                        return (
                          <button
                            key={p}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => {
                              setSelectedProvider(p);
                              setError('');
                            }}
                            className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                              active
                                ? `${meta.ringClass} shadow-sm`
                                : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/20 hover:text-white'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: meta.brandHex }}
                            />
                            <span>{meta.shortLabel}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* SEND MONEY CARD + INSTANT QR / QUICK COPY BAR */}
                    <div
                      className={`rounded-2xl border bg-gradient-to-br p-3.5 transition-colors ${activeMeta.cardGradient}`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className={`font-semibold ${activeMeta.accentText}`}>
                          {activeMeta.label} · {t.sendMoney}
                        </span>
                        <span className="font-mono font-medium text-zinc-400">
                          {t.dial} {activeMeta.ussd}
                        </span>
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-black/50 px-3 py-2 ring-1 ring-white/10">
                        <span className="font-mono text-xl font-bold tracking-tight text-white tabular-nums sm:text-2xl">
                          {activeNumber || 'Not configured'}
                        </span>
                        {activeNumber ? (
                          <button
                            type="button"
                            onClick={() => copyText(activeNumber, 'number')}
                            aria-label={`Copy ${activeMeta.shortLabel} number ${activeNumber}`}
                            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-all active:scale-[0.97] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                              copiedType === 'number'
                                ? 'bg-emerald-500 text-white'
                                : 'bg-indigo-500 text-white hover:bg-indigo-400'
                            }`}
                          >
                            {copiedType === 'number' ? (
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>{copiedType === 'number' ? t.copied : t.copyNumber}</span>
                          </button>
                        ) : null}
                      </div>

                      {/* Instant QR & Quick Copy Bar */}
                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => copyText(String(invoice.amount_bdt), 'amount')}
                          className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-all active:scale-[0.98] whitespace-nowrap ${
                            copiedType === 'amount'
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              : 'border-white/10 bg-white/[0.04] text-zinc-200 hover:bg-white/[0.08] hover:text-white'
                          }`}
                        >
                          {copiedType === 'amount' ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {copiedType === 'amount' ? t.copied : `${t.copyAmount} (${formatBdt(invoice.amount_bdt)})`}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setShowQr((prev) => !prev)}
                          aria-expanded={showQr}
                          className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-all active:scale-[0.98] whitespace-nowrap ${
                            showQr
                              ? 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200'
                              : 'border-white/10 bg-white/[0.04] text-zinc-200 hover:bg-white/[0.08] hover:text-white'
                          }`}
                        >
                          <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{showQr ? t.qrHide : t.qrShow}</span>
                        </button>
                      </div>

                      {/* Expandable Scannable QR Drawer (white frame keeps scanner readability high) */}
                      <AnimatePresence>
                        {showQr && activeNumber ? (
                          <motion.div
                            key="qr-drawer"
                            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                            transition={{ duration: 0.18 }}
                            className="overflow-hidden"
                          >
                            <div className="mt-2.5 flex flex-col items-center rounded-xl border border-white/10 bg-black/40 p-3 text-center">
                              <div className="rounded-lg bg-white p-1.5 shadow-sm">
                                <canvas
                                  ref={qrCanvasRef}
                                  aria-label={`QR code for ${activeMeta.shortLabel} number ${activeNumber} and amount ${formatBdt(invoice.amount_bdt)}`}
                                  className="h-[148px] w-[148px] block rounded"
                                />
                              </div>
                              <p className="mt-2 text-[11px] leading-snug text-zinc-400">
                                {t.qrCaption}
                              </p>
                            </div>
                          </motion.div>
                        ) : null}
                      </AnimatePresence>

                      <div className="mt-2.5 space-y-0.5 text-[11px] leading-snug text-zinc-400">
                        <p>{instructions[0]}</p>
                        <p>{instructions[1]}</p>
                      </div>
                    </div>

                    {/* TRXID INPUT & VERIFY BUTTON */}
                    <form onSubmit={handleVerify} className="space-y-3">
                      <div>
                        <div className="flex items-center justify-between">
                          <label htmlFor="checkout-trxid" className="text-xs font-semibold text-zinc-200">
                            {t.enterTrx(activeMeta.shortLabel)}
                          </label>
                          <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                            {t.exact} {formatBdt(invoice.amount_bdt)}
                          </span>
                        </div>

                        <div className="relative mt-1.5">
                          <input
                            id="checkout-trxid"
                            type="text"
                            autoComplete="off"
                            autoCapitalize="characters"
                            required
                            value={trxId}
                            onChange={(e) => {
                              setTrxId(e.target.value.toUpperCase());
                              if (error) setError('');
                            }}
                            placeholder="e.g. BKA9X2M7Q1"
                            className="block w-full min-h-[48px] rounded-xl border border-white/10 bg-white/[0.04] pl-3.5 pr-[90px] font-mono text-base font-semibold uppercase tracking-wider text-white placeholder:font-normal placeholder:tracking-normal placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                          />
                          <button
                            type="button"
                            onClick={handlePasteTrxId}
                            aria-label="Paste TrxID from clipboard"
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-white/[0.08] px-2.5 text-xs font-semibold text-zinc-200 transition-all hover:bg-indigo-500/20 hover:text-indigo-200 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                          >
                            <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t.paste}</span>
                          </button>
                        </div>

                        {clipboardHint ? (
                          <p className="mt-1 text-[11px] text-zinc-400">{clipboardHint}</p>
                        ) : null}
                      </div>

                      <AnimatePresence>
                        {cooldownRemaining > 0 ? (
                          <motion.div
                            key="cooldown-alert"
                            role="alert"
                            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0 }}
                            className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs font-medium text-amber-200"
                          >
                            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                            <span className="tabular-nums">{t.cooldownNotice(cooldownRemaining)}</span>
                          </motion.div>
                        ) : error ? (
                          <motion.div
                            key="verify-error"
                            role="alert"
                            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.15 }}
                            className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs font-medium text-rose-300"
                          >
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                            <span>{error}</span>
                          </motion.div>
                        ) : null}
                      </AnimatePresence>

                      <button
                        type="submit"
                        disabled={verifying || cooldownRemaining > 0}
                        className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0f111a]"
                      >
                        {verifying ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span>
                          {verifying
                            ? t.verifyingBtn
                            : cooldownRemaining > 0
                              ? `${cooldownRemaining}s`
                              : t.verifyBtn}
                        </span>
                      </button>
                    </form>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* TRUST FOOTER */}
              <div className="flex items-center justify-center gap-1.5 border-t border-white/10 bg-white/[0.02] px-4 py-2.5 text-[11px] font-medium text-zinc-400 print:border-slate-200 print:bg-slate-50 print:text-slate-600">
                {invoice.status === 'pending' && !isExpired ? (
                  <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:hidden" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                  </span>
                ) : (
                  <Lock className="h-3 w-3 text-emerald-400 shrink-0" aria-hidden="true" />
                )}
                <span>{t.trustFooter}</span>
              </div>
            </div>
          )}
        </PageTransition>
      </div>
    </div>
  );
}
