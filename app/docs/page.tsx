import type { Metadata } from 'next';
import DocsClient from '@/components/DocsClient';

export const metadata: Metadata = {
  title: 'Developer API Docs & Starter Kits — TakaPulse',
  description:
    'Copy-paste integration examples for cURL, Node.js, Next.js, Python, PHP, HMAC-SHA256 webhook verification, and downloadable starter ZIP bundles.',
};

export default function DocsPage() {
  return <DocsClient />;
}
