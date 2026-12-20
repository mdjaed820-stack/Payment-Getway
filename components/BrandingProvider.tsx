'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { PublicBrandingPayload } from '@/lib/types';

export const DEFAULT_BRANDING: PublicBrandingPayload = {
  site_name: 'TakaPulse',
  site_tagline: 'Personal Payment Gateway & SMS Auto-Verifier',
  site_url: '',
  logo_url: '',
  favicon_url: '',
  google_auth_enabled: false,
};

interface BrandingContextValue {
  branding: PublicBrandingPayload;
  resolvedOrigin: string;
  loading: boolean;
  refreshBranding: () => Promise<void>;
}

const BrandingContext = createContext<BrandingContextValue>({
  branding: DEFAULT_BRANDING,
  resolvedOrigin: '',
  loading: false,
  refreshBranding: async () => {},
});

function getInitials(siteName: string): string {
  const words = siteName.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  const single = words[0] ?? 'TP';
  if (single === 'TakaPulse') return 'TP';
  return single.slice(0, 2).toUpperCase();
}

export function BrandingProvider({ children }: { children: React.ReactNode }) {
  const [branding, setBranding] = useState<PublicBrandingPayload>(DEFAULT_BRANDING);
  const [clientOrigin, setClientOrigin] = useState('');
  const [loading, setLoading] = useState(true);

  const refreshBranding = useCallback(async () => {
    try {
      const res = await fetch('/api/public/branding', { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as { ok?: boolean; branding?: PublicBrandingPayload };
      if (json.ok && json.branding) {
        setBranding(json.branding);
      }
    } catch {
      // Keep default branding if request fails transiently
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setClientOrigin(window.location.origin);
    }
    refreshBranding();
  }, [refreshBranding]);

  // Dynamically inject favicon into <head>
  const faviconUrl = branding.favicon_url;
  useEffect(() => {
    if (typeof document === 'undefined' || !faviconUrl) return;
    let iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!iconLink) {
      iconLink = document.createElement('link');
      iconLink.rel = 'icon';
      document.head.appendChild(iconLink);
    }
    iconLink.href = faviconUrl;

    let shortcutLink = document.querySelector<HTMLLinkElement>('link[rel="shortcut icon"]');
    if (!shortcutLink) {
      shortcutLink = document.createElement('link');
      shortcutLink.rel = 'shortcut icon';
      document.head.appendChild(shortcutLink);
    }
    shortcutLink.href = faviconUrl;
  }, [faviconUrl]);

  // Dynamically sync page title with site_name & tagline
  const siteName = branding.site_name;
  const siteTagline = branding.site_tagline;
  useEffect(() => {
    if (typeof document === 'undefined' || !siteName) return;
    document.title = siteTagline ? `${siteName} — ${siteTagline}` : siteName;
  }, [siteName, siteTagline]);

  const resolvedOrigin = branding.site_url.trim().replace(/\/+$/, '') || clientOrigin;

  return (
    <BrandingContext.Provider value={{ branding, resolvedOrigin, loading, refreshBranding }}>
      {children}
    </BrandingContext.Provider>
  );
}

export function useBranding() {
  return useContext(BrandingContext);
}

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  textClassName?: string;
}

export function BrandMark({ size = 'md', showText = true, textClassName }: BrandMarkProps) {
  const { branding } = useBranding();
  const boxSize =
    size === 'sm' ? 'h-7 w-7 rounded-lg text-[11px]' : size === 'lg' ? 'h-10 w-10 rounded-xl text-sm' : 'h-8 w-8 rounded-lg text-xs';

  return (
    <span className="inline-flex items-center gap-2.5 min-w-0">
      {branding.logo_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={branding.logo_url}
          alt={branding.site_name}
          referrerPolicy="no-referrer"
          className={`${boxSize} shrink-0 object-contain bg-white ring-1 ring-slate-200/80 p-0.5`}
        />
      ) : (
        <span
          aria-hidden="true"
          className={`flex ${boxSize} shrink-0 items-center justify-center bg-gradient-to-br from-indigo-600 to-violet-600 font-display font-bold text-white shadow-sm shadow-indigo-600/20`}
        >
          {getInitials(branding.site_name)}
        </span>
      )}
      {showText ? (
        <span
          className={
            textClassName ||
            'font-display text-base font-bold tracking-tight text-slate-900 truncate'
          }
        >
          {branding.site_name}
        </span>
      ) : null}
    </span>
  );
}
