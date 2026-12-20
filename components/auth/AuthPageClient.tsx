'use client';

import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { BrandMark, useBranding } from '@/components/BrandingProvider';
import PageTransition from '@/components/PageTransition';
import { useToast } from '@/components/ToastProvider';

interface AuthPageClientProps {
  mode: 'login' | 'signup';
}

export default function AuthPageClient({ mode }: AuthPageClientProps) {
  const router = useRouter();
  const { branding } = useBranding();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState('');

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const errParam = params.get('error');
    if (errParam) {
      const errorMessages: Record<string, string> = {
        google_disabled: 'Google sign-in is currently disabled. Sign in with email or ask your admin to enable it.',
        google_cancelled: 'Google sign-in was cancelled.',
        google_state: 'Sign-in verification expired. Please try again.',
        google_unconfigured: 'Google sign-in credentials are not configured yet.',
        google_token: 'Could not verify your Google account. Please try again.',
        google_profile: 'Could not load your Google profile.',
        google_network: 'Unable to reach Google right now. Please try again.',
      };
      setError(errorMessages[errParam] || 'Could not complete sign-in. Please try again.');
    }
  }, []);

  useEffect(() => {
    function clearPoll() {
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    }

    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source && event.source !== popupRef.current) return;
      const data = event.data as { type?: string; error?: string } | null;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        clearPoll();
        popupRef.current = null;
        setGoogleBusy(false);
        showToast('Signed in with Google', 'success');
        router.push('/dashboard');
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        clearPoll();
        popupRef.current = null;
        setGoogleBusy(false);
        setError(data.error || 'Google sign-in could not be completed.');
      }
    }

    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      clearPoll();
    };
  }, [router, showToast]);

  async function handleEmailSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setBusy(true);

    try {
      const endpoint = mode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
      const body =
        mode === 'signup'
          ? {
              name: name.trim(),
              business_name: businessName.trim(),
              email: email.trim(),
              password,
            }
          : {
              email: email.trim(),
              password,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error || 'Authentication failed.');
        return;
      }

      showToast(mode === 'signup' ? 'Account created! Welcome aboard.' : 'Welcome back!', 'success');
      router.push('/dashboard');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleLogin() {
    setError('');
    setGoogleBusy(true);

    try {
      const res = await fetch('/api/auth/google?mode=json', {
        credentials: 'include',
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok || !json.ok || !json.url) {
        setError(json.error || 'Google sign-in is not available right now.');
        setGoogleBusy(false);
        return;
      }

      const width = 520;
      const height = 640;
      const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
      const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
      const popup = window.open(
        json.url,
        'google_oauth_signin',
        `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
      );

      if (!popup) {
        setError('Popups were blocked by your browser. Allow popups for this site and try again.');
        setGoogleBusy(false);
        return;
      }

      popupRef.current = popup;
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
      }
      pollTimerRef.current = window.setInterval(async () => {
        if (!popupRef.current || popupRef.current.closed) {
          if (pollTimerRef.current !== null) {
            window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          popupRef.current = null;
          try {
            const meRes = await fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' });
            const meJson = await meRes.json();
            if (meRes.ok && meJson.authenticated) {
              setGoogleBusy(false);
              showToast('Signed in with Google', 'success');
              router.push('/dashboard');
              return;
            }
          } catch {
            // ignore
          }
          setGoogleBusy(false);
        }
      }, 600);
    } catch {
      setError('Could not start Google sign-in. Please try again.');
      setGoogleBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 bg-[radial-gradient(ellipse_at_top,_rgba(79,70,229,0.09),_transparent_56%)] px-4 py-10 text-slate-900">
      <div className="w-full max-w-[420px]">
        <div className="mb-5 flex items-center justify-between text-xs text-slate-600">
          <Link href="/" className="inline-flex items-center gap-2 hover:opacity-90 transition-opacity">
            <BrandMark size="md" showText />
          </Link>
          <Link href="/dashboard" className="font-medium hover:text-slate-900 transition-colors">
            Merchant Panel
          </Link>
        </div>

        <PageTransition>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 ring-1 ring-inset ring-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_18px_40px_-20px_rgba(79,70,229,0.20)] sm:p-7">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h1 className="font-display text-xl font-bold tracking-tight text-slate-900">
                  {mode === 'signup' ? 'Create Merchant Account' : 'Welcome Back'}
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  {mode === 'signup'
                    ? `Start accepting instant verified payments on ${branding.site_name}.`
                    : `Sign in to manage your ${branding.site_name} checkout links and payouts.`}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 ring-1 ring-emerald-200/70 shrink-0">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                <span>Secure</span>
              </span>
            </div>

            {/* Continue with Google Button */}
            <div className="mt-5">
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={googleBusy || !branding.google_auth_enabled}
                className="flex w-full min-h-[46px] items-center justify-center gap-2.5 rounded-xl border border-slate-300/90 bg-white px-4 text-sm font-semibold text-slate-800 shadow-xs transition-all hover:border-slate-400 hover:bg-slate-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {googleBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-indigo-600" aria-hidden="true" />
                    <span>Connecting to Google...</span>
                  </>
                ) : (
                  <>
                    <span
                      aria-hidden="true"
                      className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 via-emerald-500 to-amber-500 font-display text-[11px] font-bold text-white"
                    >
                      G
                    </span>
                    <span>Continue with Google</span>
                  </>
                )}
              </button>
              {!branding.google_auth_enabled ? (
                <p className="mt-1.5 text-center text-[11px] text-slate-400">
                  Enable Google Login in Admin → Settings to activate 1-tap Google sign-in.
                </p>
              ) : null}
            </div>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200" />
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                or with email
              </span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3.5">
              {mode === 'signup' ? (
                <>
                  <div>
                    <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700">
                      Full Name
                    </label>
                    <div className="relative mt-1">
                      <User
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-name"
                        type="text"
                        required
                        minLength={2}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Tariqul Islam"
                        className="block w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="auth-business" className="block text-xs font-medium text-slate-700">
                      Business / Store Name
                    </label>
                    <div className="relative mt-1">
                      <Building2
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-business"
                        type="text"
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        placeholder="Optional (e.g. Dhaka Digital)"
                        className="block w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                      />
                    </div>
                  </div>
                </>
              ) : null}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700">
                  Email Address
                </label>
                <div className="relative mt-1">
                  <Mail
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@store.com"
                    className="block w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700">
                  Password
                </label>
                <div className="relative mt-1">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={mode === 'signup' ? 8 : 6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'Minimum 8 characters' : 'Enter password'}
                    className="block w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  />
                </div>
              </div>

              {error ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              ) : null}

              <button
                type="submit"
                disabled={busy}
                className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition-all hover:from-indigo-700 hover:to-violet-700 active:scale-[0.98] disabled:opacity-60"
              >
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>{mode === 'signup' ? 'Creating Account...' : 'Signing In...'}</span>
                  </>
                ) : (
                  <>
                    <span>{mode === 'signup' ? 'Create Account' : 'Sign In'}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </form>

            <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-600">
              {mode === 'signup' ? (
                <>
                  <span>Already have an account?</span>
                  <Link href="/login" className="font-semibold text-indigo-700 hover:underline">
                    Sign In
                  </Link>
                </>
              ) : (
                <>
                  <span>New merchant?</span>
                  <Link href="/signup" className="font-semibold text-indigo-700 hover:underline">
                    Create Account
                  </Link>
                </>
              )}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-center gap-4 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              <span>Protected Sessions</span>
            </span>
            <Link href="/admin" className="hover:text-slate-800 transition-colors">
              Admin Workspace
            </Link>
          </div>
        </PageTransition>
      </div>
    </div>
  );
}
