import { validateSafeExternalUrl } from './security';

/** Official BSC / BEP20 USDT token contract address (18 decimals). */
export const USDT_BEP20_CONTRACT = '0x55d398326f99059ff775485246999027b3197955';
export const USDT_BEP20_DECIMALS = 18;
export const USDT_BEP20_NETWORK = 'BSC / BEP20';

/** Standard ERC20 / BEP20 Transfer(address,address,uint256) event signature topic. */
const TRANSFER_EVENT_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

/** Default zero-API-key public BSC endpoints (tried in order when verifying). */
export const DEFAULT_BSC_ENDPOINTS = [
  'https://bsc-dataseed.binance.org',
  'https://bsc-rpc.publicnode.com',
];

export const DEFAULT_BEP20_WALLET_ADDRESS = '0x71C7656EC7ab88b098defB751B7401B5f6d8976F';

const TX_HASH_REGEX = /^0x[a-f0-9]{64}$/;
const WALLET_ADDRESS_REGEX = /^0x[a-f0-9]{40}$/;

export function normalizeTxHash(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidTxHash(raw: string): boolean {
  return TX_HASH_REGEX.test(normalizeTxHash(raw));
}

export function normalizeWalletAddress(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidBep20Address(raw: string): boolean {
  return WALLET_ADDRESS_REGEX.test(normalizeWalletAddress(raw));
}

/**
 * Convert a decimal USDT number or string (up to 18 decimals) to exact base units (1e18).
 */
export function parseUsdtToWei(amount: number | string): bigint | null {
  const raw = typeof amount === 'number' ? amount.toFixed(6) : amount.trim();
  const match = /^(\d+)(?:\.(\d+))?$/.exec(raw);
  if (!match) return null;
  const whole = match[1];
  const frac = (match[2] ?? '').slice(0, USDT_BEP20_DECIMALS).padEnd(USDT_BEP20_DECIMALS, '0');
  try {
    const val = BigInt(whole) * BigInt('1000000000000000000') + BigInt(frac);
    return val > BigInt(0) ? val : null;
  } catch {
    return null;
  }
}

export function formatWeiToUsdt(wei: bigint): string {
  const scale = BigInt('1000000000000000000');
  const whole = wei / scale;
  const rem = wei % scale;
  if (rem === BigInt(0)) return whole.toString();
  const fracStr = rem.toString().padStart(USDT_BEP20_DECIMALS, '0').replace(/0+$/, '');
  return `${whole.toString()}.${fracStr.slice(0, 6)}`;
}

export function formatUsdt(amount: number): string {
  return `${amount.toLocaleString('en-US', {
    minimumFractionDigits: amount % 1 === 0 ? 2 : 2,
    maximumFractionDigits: 6,
  })} USDT`;
}

function extractAddressFromTopic(topic: string | undefined): string {
  if (!topic || !topic.startsWith('0x') || topic.length < 42) return '';
  return `0x${topic.slice(-40).toLowerCase()}`;
}

export interface Bep20VerifyLookupResult {
  ok: boolean;
  code: number;
  error?: string;
  sender?: string;
  receiver?: string;
  amount_usdt?: number;
  amount_wei?: string;
  confirmations?: number;
  source?: string;
}

interface RpcReceiptLog {
  address?: string;
  topics?: string[];
  data?: string;
}

interface RpcReceiptResponse {
  result?: {
    status?: string;
    from?: string;
    to?: string;
    blockNumber?: string;
    logs?: RpcReceiptLog[];
  } | null;
}

interface ApiV2TransferItem {
  tx_hash?: string;
  transaction_hash?: string;
  from?: { hash?: string } | string;
  to?: { hash?: string } | string;
  token?: { address?: string; address_hash?: string; decimals?: string | number };
  total?: { value?: string; decimals?: string | number };
  status?: string;
  result?: string;
}

interface ApiV2TxResponse {
  status?: string;
  result?: string;
  confirmations?: number;
  from?: { hash?: string } | string;
  to?: { hash?: string } | string;
  token_transfers?: ApiV2TransferItem[];
  data?: {
    status?: string;
    token_transfers?: ApiV2TransferItem[];
  };
}

function resolveAddressHash(val: { hash?: string } | string | undefined): string {
  if (!val) return '';
  if (typeof val === 'string') return val.trim().toLowerCase();
  return (val.hash ?? '').trim().toLowerCase();
}

function verifyTransferFromRpcReceipt(
  receipt: NonNullable<RpcReceiptResponse['result']>,
  expectedReceiver: string,
  expectedWei: bigint
): { ok: true; sender: string; receiver: string; amountWei: bigint } | { ok: false; code: number; error: string } {
  if (receipt.status !== '0x1') {
    return {
      ok: false,
      code: 422,
      error: 'Transaction failed or has not been confirmed on BSC yet.',
    };
  }

  const logs = Array.isArray(receipt.logs) ? receipt.logs : [];
  let sawUsdtTransfer = false;
  let sawMatchingReceiver = false;

  for (const log of logs) {
    const contractAddr = (log.address ?? '').toLowerCase();
    if (contractAddr !== USDT_BEP20_CONTRACT) continue;

    const topics = Array.isArray(log.topics) ? log.topics : [];
    if ((topics[0] ?? '').toLowerCase() !== TRANSFER_EVENT_TOPIC) continue;

    sawUsdtTransfer = true;
    const sender = extractAddressFromTopic(topics[1]);
    const receiver = extractAddressFromTopic(topics[2]);
    if (receiver !== expectedReceiver) continue;

    sawMatchingReceiver = true;
    const rawData = log.data ?? '0x0';
    let valueWei = BigInt(0);
    try {
      valueWei = BigInt(rawData);
    } catch {
      continue;
    }

    if (valueWei === expectedWei) {
      return {
        ok: true,
        sender: sender || (receipt.from ?? '').toLowerCase(),
        receiver,
        amountWei: valueWei,
      };
    }

    return {
      ok: false,
      code: 422,
      error: `Amount mismatch. Found ${formatWeiToUsdt(valueWei)} USDT, expected ${formatWeiToUsdt(expectedWei)} USDT.`,
    };
  }

  if (!sawUsdtTransfer) {
    return {
      ok: false,
      code: 422,
      error: 'Transaction does not contain a valid USDT BEP20 token transfer.',
    };
  }
  if (!sawMatchingReceiver) {
    return {
      ok: false,
      code: 422,
      error: 'Receiver wallet address does not match the merchant BEP20 address.',
    };
  }

  return {
    ok: false,
    code: 422,
    error: 'No matching USDT BEP20 transfer found in this transaction.',
  };
}

function verifyTransferFromApiV2(
  payload: ApiV2TxResponse,
  txHash: string,
  expectedReceiver: string,
  expectedWei: bigint
): { ok: true; sender: string; receiver: string; amountWei: bigint; confirmations?: number } | { ok: false; code: number; error: string } {
  const root = payload.data ?? payload;
  const statusStr = String(root.status ?? payload.result ?? '').toLowerCase();
  if (statusStr && statusStr !== 'ok' && statusStr !== 'success' && statusStr !== 'confirmed') {
    return {
      ok: false,
      code: 422,
      error: 'Transaction is not confirmed as successful on BSC / BEP20.',
    };
  }

  const transfers = Array.isArray(root.token_transfers) ? root.token_transfers : [];
  let sawUsdtTransfer = false;
  let sawMatchingReceiver = false;

  for (const item of transfers) {
    const itemHash = (item.tx_hash ?? item.transaction_hash ?? txHash).toLowerCase();
    if (itemHash && itemHash !== txHash) continue;

    const tokenAddr = (item.token?.address_hash ?? item.token?.address ?? '').toLowerCase();
    if (tokenAddr !== USDT_BEP20_CONTRACT) continue;

    sawUsdtTransfer = true;
    const receiver = resolveAddressHash(item.to);
    const sender = resolveAddressHash(item.from);
    if (receiver !== expectedReceiver) continue;

    sawMatchingReceiver = true;
    const rawVal = item.total?.value ?? '';
    if (!/^\d+$/.test(rawVal)) continue;

    const rawDecimals = Number(item.total?.decimals ?? item.token?.decimals ?? USDT_BEP20_DECIMALS);
    let valueWei = BigInt(rawVal);
    if (rawDecimals !== USDT_BEP20_DECIMALS && rawDecimals >= 0 && rawDecimals < USDT_BEP20_DECIMALS) {
      valueWei = valueWei * BigInt(10) ** BigInt(USDT_BEP20_DECIMALS - rawDecimals);
    }

    if (valueWei === expectedWei) {
      return {
        ok: true,
        sender,
        receiver,
        amountWei: valueWei,
        confirmations: payload.confirmations,
      };
    }

    return {
      ok: false,
      code: 422,
      error: `Amount mismatch. Found ${formatWeiToUsdt(valueWei)} USDT, expected ${formatWeiToUsdt(expectedWei)} USDT.`,
    };
  }

  if (!sawUsdtTransfer) {
    return {
      ok: false,
      code: 422,
      error: 'Transaction does not contain a USDT BEP20 transfer.',
    };
  }
  if (!sawMatchingReceiver) {
    return {
      ok: false,
      code: 422,
      error: 'Receiver wallet address does not match the merchant BEP20 address.',
    };
  }

  return {
    ok: false,
    code: 422,
    error: 'Could not verify matching USDT BEP20 transfer amount.',
  };
}

function looksLikeApiV2Endpoint(url: string): boolean {
  return /\/api\/v2/i.test(url) || /blockscout/i.test(url);
}

/**
 * Verifies a BSC / BEP20 USDT transfer via public zero-API-key endpoints.
 * Always enforces a 4000ms AbortSignal timeout and strict contract/recipient/1e18 amount checks.
 */
export async function verifyBep20UsdtTransfer(params: {
  txHash: string;
  expectedReceiver: string;
  expectedAmountUsdt: number;
  customApiUrl?: string;
}): Promise<Bep20VerifyLookupResult> {
  const txHash = normalizeTxHash(params.txHash);
  const receiver = normalizeWalletAddress(params.expectedReceiver);

  if (!isValidTxHash(txHash)) {
    return {
      ok: false,
      code: 400,
      error: 'Enter a valid BSC transaction hash (0x followed by 64 hex characters).',
    };
  }
  if (!isValidBep20Address(receiver)) {
    return {
      ok: false,
      code: 400,
      error: 'BEP20 receiving wallet address is not configured. Update it in Admin → Settings.',
    };
  }

  const expectedWei = parseUsdtToWei(params.expectedAmountUsdt);
  if (!expectedWei) {
    return {
      ok: false,
      code: 400,
      error: 'Invalid expected USDT invoice amount.',
    };
  }

  // Build validated zero-key endpoint list (custom URL first if safe)
  const endpoints: string[] = [];
  if (params.customApiUrl && params.customApiUrl.trim()) {
    const check = validateSafeExternalUrl(params.customApiUrl);
    if (check.ok && check.url) {
      endpoints.push(check.url.replace(/\/$/, ''));
    }
  }
  for (const fallback of DEFAULT_BSC_ENDPOINTS) {
    if (!endpoints.includes(fallback)) {
      endpoints.push(fallback);
    }
  }

  let lastNetworkError = 'Could not reach public BSC verification endpoint. Please retry shortly.';

  for (const endpoint of endpoints) {
    try {
      if (looksLikeApiV2Endpoint(endpoint)) {
        const txUrl = endpoint.includes('/transactions')
          ? `${endpoint}/${encodeURIComponent(txHash)}`
          : endpoint.endsWith('/api/v2')
            ? `${endpoint}/transactions/${encodeURIComponent(txHash)}`
            : `${endpoint}/api/v2/transactions/${encodeURIComponent(txHash)}`;

        const res = await fetch(txUrl, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          redirect: 'error',
          signal: AbortSignal.timeout(4000),
        });

        if (res.status === 404) {
          return {
            ok: false,
            code: 404,
            error: 'Transaction hash not found on BSC / BEP20. Wait a few seconds for confirmation and retry.',
          };
        }
        if (!res.ok) {
          lastNetworkError = `Verification endpoint returned HTTP ${res.status}.`;
          continue;
        }

        const json = (await res.json()) as ApiV2TxResponse;
        const checked = verifyTransferFromApiV2(json, txHash, receiver, expectedWei);
        if (!checked.ok) {
          return { ok: false, code: checked.code, error: checked.error };
        }
        return {
          ok: true,
          code: 200,
          sender: checked.sender,
          receiver: checked.receiver,
          amount_usdt: Number(formatWeiToUsdt(checked.amountWei)),
          amount_wei: checked.amountWei.toString(),
          confirmations: checked.confirmations,
          source: endpoint,
        };
      }

      // Standard zero-key BSC JSON-RPC receipt lookup
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'eth_getTransactionReceipt',
          params: [txHash],
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(4000),
      });

      if (!res.ok) {
        lastNetworkError = `BSC endpoint returned HTTP ${res.status}.`;
        continue;
      }

      const json = (await res.json()) as RpcReceiptResponse;
      if (!json || json.result === undefined) {
        lastNetworkError = 'Unexpected response format from BSC endpoint.';
        continue;
      }

      if (json.result === null) {
        return {
          ok: false,
          code: 404,
          error: 'Transaction not confirmed on BSC yet. Wait 10–20 seconds after sending and try again.',
        };
      }

      const checked = verifyTransferFromRpcReceipt(json.result, receiver, expectedWei);
      if (!checked.ok) {
        return { ok: false, code: checked.code, error: checked.error };
      }

      return {
        ok: true,
        code: 200,
        sender: checked.sender,
        receiver: checked.receiver,
        amount_usdt: Number(formatWeiToUsdt(checked.amountWei)),
        amount_wei: checked.amountWei.toString(),
        source: endpoint,
      };
    } catch {
      lastNetworkError = 'Public BSC verification timed out or was unreachable. Please try again.';
    }
  }

  return {
    ok: false,
    code: 502,
    error: lastNetworkError,
  };
}
