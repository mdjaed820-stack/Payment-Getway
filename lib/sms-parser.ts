import type { PaymentProvider } from './types';
import { normalizeTrxId } from './security';

export interface ParsedPaymentSms {
  provider: PaymentProvider;
  trx_id: string;
  amount_bdt: number;
  sender_number: string;
}

function parseAmount(raw: string): number {
  const cleaned = raw.replace(/,/g, '').trim();
  const value = Number.parseFloat(cleaned);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 100) / 100;
}

export function detectProviderFromSms(senderAddress: string, body: string): PaymentProvider | null {
  const combined = `${senderAddress} ${body}`.toLowerCase();
  if (combined.includes('bkash') || combined.includes('b-kash')) return 'bkash';
  if (combined.includes('nagad')) return 'nagad';
  if (combined.includes('rocket') || combined.includes('dbbl') || combined.includes('16216')) return 'rocket';
  return null;
}

export function parseBangladeshMfsSms(
  rawBody: string,
  senderAddress = '',
  explicitProvider?: PaymentProvider
): ParsedPaymentSms | null {
  const body = rawBody.trim();
  if (!body) return null;

  const provider = explicitProvider ?? detectProviderFromSms(senderAddress, body);
  if (!provider) return null;

  // Match TrxID / TxnID / TxnId across bKash, Nagad, and Rocket SMS templates
  const trxMatch = /(?:TrxID|TxnID|TxnId|Trx\s*ID|Transaction\s*ID)\s*[:#-]?\s*([A-Za-z0-9]{6,20})/i.exec(body);
  if (!trxMatch) return null;
  const trx_id = normalizeTrxId(trxMatch[1]);
  if (trx_id.length < 6) return null;

  // Match received BDT amount (ignores Fee / Balance amounts)
  const amountPatterns: RegExp[] = [
    /(?:received|cash\s*in|send\s*money|amount)\s*[:\-]?\s*(?:Tk|BDT|৳)\.?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
    /^(?:Tk|BDT|৳)\.?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s+received/i,
    /(?:Tk|BDT|৳)\.?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
  ];

  let amount_bdt = 0;
  for (const pattern of amountPatterns) {
    const m = pattern.exec(body);
    if (m && m[1]) {
      amount_bdt = parseAmount(m[1]);
      if (amount_bdt > 0) break;
    }
  }
  if (amount_bdt <= 0) return null;

  const senderMatch =
    /(?:from|sender|A\/C)\s*[:\-]?\s*(?:\+?88)?(01[3-9]\d{8,9})/i.exec(body) ??
    /(?:\+?88)?(01[3-9]\d{8,9})/.exec(body);
  const sender_number = senderMatch ? senderMatch[1] : 'Unknown';

  return {
    provider,
    trx_id,
    amount_bdt,
    sender_number,
  };
}

export function buildSampleSmsBody(
  provider: PaymentProvider,
  amountBdt: number,
  trxId: string,
  senderNumber = '01712889944'
): { sender_address: string; raw_body: string } {
  const formatted = amountBdt.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const now = new Date();
  const stamp = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  if (provider === 'bkash') {
    return {
      sender_address: 'bKash',
      raw_body: `You have received Tk ${formatted} from ${senderNumber}. Fee Tk 0.00. Balance Tk 24,810.00. TrxID ${trxId} at ${stamp}`,
    };
  }
  if (provider === 'nagad') {
    return {
      sender_address: 'NAGAD',
      raw_body: `Money Received. Amount: Tk ${formatted} Sender: ${senderNumber} Ref: order TxnID: ${trxId} Balance: Tk 11,240.00 at ${stamp}`,
    };
  }
  return {
    sender_address: '16216',
    raw_body: `Tk ${formatted} received from A/C:${senderNumber}4. Fee:Tk0.00. Your A/C Balance:Tk 19,450.00. TxnId:${trxId} Date:${stamp}`,
  };
}

export function formatBdt(amount: number): string {
  return `৳${amount.toLocaleString('en-BD', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  if (!Number.isFinite(diffMs)) return 'Just now';
  const seconds = Math.max(0, Math.floor(diffMs / 1000));
  if (seconds < 45) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export const PROVIDER_META: Record<
  PaymentProvider,
  {
    label: string;
    shortLabel: string;
    ussd: string;
    brandHex: string;
    accentText: string;
    accentBg: string;
    accentBorder: string;
    ringClass: string;
    cardGradient: string;
    shortInstructions: [string, string];
  }
> = {
  bkash: {
    label: 'bKash Personal',
    shortLabel: 'bKash',
    ussd: '*247#',
    brandHex: '#E2136E',
    accentText: 'text-[#C8105E]',
    accentBg: 'bg-[#E2136E]/[0.07]',
    accentBorder: 'border-[#E2136E]/25',
    ringClass: 'ring-2 ring-[#E2136E] bg-[#E2136E]/[0.08] text-[#B80D57] border-transparent',
    cardGradient: 'from-[#E2136E]/[0.09] via-white to-white border-[#E2136E]/25',
    shortInstructions: [
      'Open bKash app or dial *247# → Send Money to this Personal number.',
      'Send the exact BDT amount, then paste your TrxID from SMS below.',
    ],
  },
  nagad: {
    label: 'Nagad Personal',
    shortLabel: 'Nagad',
    ussd: '*167#',
    brandHex: '#F7941D',
    accentText: 'text-[#C26707]',
    accentBg: 'bg-[#F7941D]/[0.09]',
    accentBorder: 'border-[#F7941D]/30',
    ringClass: 'ring-2 ring-[#F7941D] bg-[#F7941D]/[0.10] text-[#B45D06] border-transparent',
    cardGradient: 'from-[#F7941D]/[0.11] via-white to-white border-[#F7941D]/30',
    shortInstructions: [
      'Open Nagad app or dial *167# → Send Money to this Personal number.',
      'Send the exact BDT amount, then paste your TxnID from SMS below.',
    ],
  },
  rocket: {
    label: 'Rocket Personal',
    shortLabel: 'Rocket',
    ussd: '*322#',
    brandHex: '#8C3494',
    accentText: 'text-[#77277E]',
    accentBg: 'bg-[#8C3494]/[0.08]',
    accentBorder: 'border-[#8C3494]/25',
    ringClass: 'ring-2 ring-[#8C3494] bg-[#8C3494]/[0.09] text-[#6F2276] border-transparent',
    cardGradient: 'from-[#8C3494]/[0.09] via-white to-white border-[#8C3494]/25',
    shortInstructions: [
      'Open Rocket app or dial *322# → Send Money to this 12-digit number.',
      'Send the exact BDT amount, then paste your TxnId from 16216 SMS.',
    ],
  },
};
