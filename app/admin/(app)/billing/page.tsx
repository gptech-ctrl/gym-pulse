'use client';

import { PageHeader } from '@/components/portal/Page';
import { SubscriptionCard } from '@/components/portal/billing/SubscriptionCard';
import { usePortal } from '@/components/portal/PortalContext';
import { NoAccessState } from '@/components/ui/States';

/**
 * Subscription (gym admin only): plan, usage against limits, invoices, how to pay, plans on sale.
 * States: loading and error come from SubscriptionCard; an empty invoice list explains when the first one comes.
 * Permission denied: managers and staff see who to ask and a way back home.
 */
export default function BillingPage() {
  const { session, slug } = usePortal();
  if (session.role !== 'owner') return <NoAccessState home="/admin/" who="the gym admin (only the gym admin sees the subscription)" />;
  return (
    <>
      <PageHeader eyebrow="Business" title="Subscription" />
      <SubscriptionCard slug={slug} />
    </>
  );
}
