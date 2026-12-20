import type { Metadata, Viewport } from 'next';
import { DM_Sans, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import AppShellChrome from '@/components/AppShellChrome';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'TakaPulse — Personal Payment Gateway & SMS Auto-Verifier',
  description:
    'Personal payment gateway and instant SMS auto-verifier for bKash, Nagad, and Rocket Send Money with zero gateway commission.',
  openGraph: {
    title: 'TakaPulse — Personal Payment Gateway & SMS Auto-Verifier',
    description:
      'Personal payment gateway and instant SMS auto-verifier for bKash, Nagad, and Rocket Send Money with zero gateway commission.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TakaPulse — Personal Payment Gateway & SMS Auto-Verifier',
    description:
      'Personal payment gateway and instant SMS auto-verifier for bKash, Nagad, and Rocket Send Money with zero gateway commission.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#4F46E5',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-slate-50 font-sans text-slate-900 antialiased selection:bg-indigo-100 selection:text-indigo-900"
      >
        <AppShellChrome>{children}</AppShellChrome>
      </body>
    </html>
  );
}
