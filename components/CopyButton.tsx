'use client';

import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { useToast } from './ToastProvider';

interface CopyButtonProps {
  value: string;
  label?: string;
  copiedLabel?: string;
  ariaLabel?: string;
  toastText?: string;
  className?: string;
  size?: 'sm' | 'md';
}

export default function CopyButton({
  value,
  label = 'Copy',
  copiedLabel = 'Copied!',
  ariaLabel,
  toastText,
  className = '',
  size = 'sm',
}: CopyButtonProps) {
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = value;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    showToast(toastText || `${label.replace(/^Copy\s*/i, '') || 'Value'} copied to clipboard`, 'success');
    window.setTimeout(() => setCopied(false), 1600);
  }

  const sizeClass =
    size === 'md'
      ? 'min-h-[42px] px-4 py-2 text-sm'
      : 'min-h-[34px] px-2.5 py-1.5 text-xs';

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={ariaLabel || (copied ? copiedLabel : `${label} ${value}`.trim())}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border font-semibold whitespace-nowrap shrink-0 transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 focus-visible:ring-offset-[#09090b] ${
        copied
          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
          : 'border-white/10 bg-white/[0.04] text-zinc-200 hover:border-indigo-400/40 hover:bg-indigo-500/10 hover:text-indigo-200'
      } ${sizeClass} ${className}`}
    >
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
      {label ? <span>{copied ? copiedLabel : label}</span> : null}
    </button>
  );
}
