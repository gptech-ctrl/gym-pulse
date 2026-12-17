'use client';

import { SubscriptionCard } from '@/components/portal/billing/SubscriptionCard';
import { HelpTab } from '@/components/portal/settings/HelpTab';
import { SectionLabel } from '@/components/ui/Card';

/**
 * The whole portal for the gym admin of a disabled gym: how to reach GymPulse, the subscription with its invoices,
 * and Help. Members and staff see "App paused" instead (GymPaused).
 */
export function AccountPaused({ slug, gymName, supportPhone }: { slug: string; gymName: string; supportPhone: string | null }) {
  return (
    <main className="mx-auto flex max-w-[720px] flex-col gap-4 px-5 pt-[max(32px,env(safe-area-inset-top))] pb-10">
      <div className="text-xs font-bold tracking-wide text-mut uppercase">{gymName}</div>
      <h1 className="bc text-[40px] leading-[0.95]">Account paused</h1>
      <p className="m-0 text-ink2">
        Your GymPulse account is paused, so members and staff see &ldquo;App paused&rdquo;. Nothing is deleted: members, payments and plans are kept.
        Pay the open invoice or talk to us and everything comes back at once.
      </p>
      {supportPhone && (
        <a className="inline-flex min-h-[46px] items-center justify-center self-start rounded-2xl bg-pri px-5 font-extrabold text-onpri no-underline" href={`tel:${supportPhone.replace(/\s/g, '')}`}>
          Call GymPulse support · {supportPhone}
        </a>
      )}
      <SubscriptionCard slug={slug} />
      <SectionLabel>Help</SectionLabel>
      <HelpTab slug={slug} />
    </main>
  );
}
