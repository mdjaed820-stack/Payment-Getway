import type { Metadata, Viewport } from 'next';
import AppShellChrome from '@/components/AppShellChrome';
import './globals.css';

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
  themeColor: '#09090b',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap"
        />
      </head>
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#09090b] font-sans text-zinc-100 antialiased selection:bg-indigo-500/30 selection:text-indigo-100"
      >
        <AppShellChrome>{children}</AppShellChrome>
      </body>
    </html>
  );
}
