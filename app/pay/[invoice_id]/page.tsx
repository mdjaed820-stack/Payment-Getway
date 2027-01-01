import HostedCheckoutClient from '@/components/checkout/HostedCheckoutClient';

interface PayPageProps {
  params: Promise<{ invoice_id: string }>;
}

export function generateStaticParams() {
  return [{ invoice_id: 'inv_demo_bkash_01' }];
}

export default async function PayInvoicePage({ params }: PayPageProps) {
  const { invoice_id } = await params;
  return <HostedCheckoutClient invoiceId={invoice_id} />;
}
