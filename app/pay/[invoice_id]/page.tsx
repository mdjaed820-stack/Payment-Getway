import HostedCheckoutClient from '@/components/checkout/HostedCheckoutClient';

interface PayPageProps {
  params: Promise<{ invoice_id: string }>;
}

export default async function PayInvoicePage({ params }: PayPageProps) {
  const { invoice_id } = await params;
  return <HostedCheckoutClient invoiceId={invoice_id} />;
}
