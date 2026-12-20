'use client';

import { BrandingProvider } from './BrandingProvider';
import ScrollToTopRing from './ScrollToTopRing';
import { ToastProvider } from './ToastProvider';

export default function AppShellChrome({ children }: { children: React.ReactNode }) {
  return (
    <BrandingProvider>
      <ToastProvider>
        {children}
        <ScrollToTopRing />
      </ToastProvider>
    </BrandingProvider>
  );
}
