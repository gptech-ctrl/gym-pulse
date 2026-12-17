'use client';

import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { errorCopy } from '@/lib/data/copy';
import { useRpc } from '@/lib/data/rpc';
import { parsePlanLimit } from '@/lib/portal/errors';
import { PlansOnSale, type OnSalePlan } from './SubscriptionCard';

/** True for refusals that the upgrade prompt explains (a plan limit or a feature the plan doesn't include). */
export const isUpgradeCode = (code: string | null | undefined) => !!code && (!!parsePlanLimit(code) || code.startsWith('feature_off:'));

/** A plan limit was reached or a feature is off: say so and list the plans on sale (SUPER-ADMIN-AND-REPORTS §2.6). */
export function UpgradePrompt({ code, isAdmin = true }: { code: string; isAdmin?: boolean }) {
  const q = useRpc<OnSalePlan[]>('admin', 'gym_plans_on_sale', {});
  return (
    <section aria-label="Upgrade your plan" className="flex flex-col gap-2">
      <Card className="space-y-1 bg-orat shadow-none">
        <p className="m-0 font-bold" role="alert">{errorCopy(code)}</p>
        <p className="m-0 text-sm">
          {isAdmin ? <>Move to a bigger plan to carry on. <Link href="/admin/billing/" className="font-bold underline">See your subscription</Link></> : 'Ask the gym admin to move to a bigger plan.'}
        </p>
      </Card>
      {q.data && <PlansOnSale plans={q.data} />}
    </section>
  );
}
