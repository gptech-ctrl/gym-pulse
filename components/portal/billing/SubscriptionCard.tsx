'use client';

import { Card, SectionLabel } from '@/components/ui/Card';
import { Tag } from '@/components/ui/Tag';
import { useRpc } from '@/lib/data/rpc';
import { dayLabel } from '@/lib/dates';
import { formatINR } from '@/lib/money';
import { errorCopy } from '@/lib/data/copy';

type Use = { used: number; limit: number };
export type OnSalePlan = { id: string; name: string; monthly_paise: number; yearly_paise: number; max_branches: number; max_members: number; max_staff: number; description: string | null };
export type Subscription = {
  plan: string | null; cycle: 'monthly' | 'yearly' | null; price_paise: number | null; status: string;
  trial_ends_on: string | null; paid_till: string | null; next_invoice_on: string | null; pending_plan: string | null;
  usage: { members: Use; branches: Use; staff: Use };
  invoices: { id: string; invoice_no: string; issued_on: string; due_on: string; amount_paise: number; gst_paise: number; status: string; paid_on: string | null }[];
  plans: OnSalePlan[];
  support_phone: string | null; support_email: string | null;
};

const STATUS: Record<string, { label: string; tone: 'green' | 'violet' | 'orange' | 'red' | 'grey' }> = {
  trial: { label: 'Free trial', tone: 'violet' }, active: { label: 'Active', tone: 'green' }, overdue: { label: 'Overdue', tone: 'orange' },
  read_only: { label: 'Read-only', tone: 'red' }, disabled: { label: 'Paused', tone: 'red' },
};
const day = (d: string) => dayLabel(d, { year: true, weekday: false });

/** The gym's GymPulse plan, usage against its limits, invoices and how to pay (SUPER-ADMIN-AND-REPORTS §2.8). */
export function SubscriptionCard({ slug }: { slug: string }) {
  const q = useRpc<Subscription>('admin', 'gym_subscription', { p_slug: slug });
  if (q.error && !q.data) return <Card><p className="m-0 text-sm text-red" role="alert">{errorCopy(q.error)}</p></Card>;
  const s = q.data;
  if (!s) return <Card aria-busy="true"><div className="h-24" /></Card>;
  const st = STATUS[s.status] ?? { label: s.status, tone: 'grey' as const };
  const due = s.invoices.filter((i) => i.status === 'open' || i.status === 'overdue');
  return (
    <div className="flex flex-col gap-4">
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <SectionLabel>Your plan</SectionLabel>
            <div className="text-xl font-extrabold">{s.plan ?? 'No plan'}{s.cycle ? ` · ${s.cycle}` : ''}</div>
            {s.price_paise != null && <div className="text-sm text-mut">{formatINR(s.price_paise)} a {s.cycle === 'monthly' ? 'month' : 'year'} + GST</div>}
          </div>
          <Tag tone={st.tone}>{st.label}</Tag>
        </div>
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {s.status === 'trial' && s.trial_ends_on && <><dt className="text-mut">Trial ends</dt><dd className="m-0">{day(s.trial_ends_on)}</dd></>}
          {s.paid_till && <><dt className="text-mut">Paid till</dt><dd className="m-0">{day(s.paid_till)}</dd></>}
          {s.next_invoice_on && <><dt className="text-mut">Next invoice</dt><dd className="m-0">{day(s.next_invoice_on)}</dd></>}
          {s.pending_plan && <><dt className="text-mut">From renewal</dt><dd className="m-0">{s.pending_plan}</dd></>}
        </dl>
        <div className="grid gap-2 sm:grid-cols-3">
          {(['members', 'branches', 'staff'] as const).map((k) => <Meter key={k} label={k[0]!.toUpperCase() + k.slice(1)} u={s.usage[k]} />)}
        </div>
      </Card>

      <Card className="space-y-2">
        <SectionLabel>How to pay</SectionLabel>
        <p className="m-0 text-sm">
          {due.length ? `${due.length} invoice${due.length > 1 ? 's' : ''} to pay: ${formatINR(due.reduce((a, i) => a + i.amount_paise + i.gst_paise, 0))}. ` : 'Nothing to pay right now. '}
          Pay by UPI or bank transfer and send the reference to GymPulse; we record it and your account is fully back on at once.
        </p>
        <div className="flex flex-wrap gap-2 text-sm font-bold">
          {s.support_phone && <a className="underline" href={`tel:${s.support_phone.replace(/\s/g, '')}`}>Call {s.support_phone}</a>}
          {s.support_email && <a className="underline" href={`mailto:${s.support_email}`}>{s.support_email}</a>}
        </div>
      </Card>

      <Card className="space-y-2">
        <SectionLabel>Invoices</SectionLabel>
        {s.invoices.length === 0 ? <p className="m-0 text-sm text-mut">No invoices yet. The first one comes when your {s.status === 'trial' ? 'trial ends' : 'plan renews'}.</p> : (
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {s.invoices.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-sep py-2 text-sm first:border-0">
                <span><b>{i.invoice_no}</b> · {day(i.issued_on)} · due {day(i.due_on)}</span>
                <span className="flex items-center gap-2">{formatINR(i.amount_paise + i.gst_paise)} <Tag tone={i.status === 'paid' ? 'green' : i.status === 'overdue' ? 'orange' : 'grey'}>{i.status === 'written_off' ? 'Written off' : i.status[0]!.toUpperCase() + i.status.slice(1)}</Tag></span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <PlansOnSale plans={s.plans} current={s.plan} />
    </div>
  );
}

function Meter({ label, u }: { label: string; u: Use }) {
  const pct = u.limit > 0 ? Math.min(100, Math.round((u.used / u.limit) * 100)) : 0;
  return (
    <div className="rounded-xl bg-fill px-3 py-2">
      <div className="flex justify-between text-xs font-bold"><span>{label}</span><span>{u.used.toLocaleString('en-IN')} / {u.limit.toLocaleString('en-IN')}</span></div>
      <div className="mt-1.5 h-1.5 rounded-full bg-card" role="meter" aria-label={`${label} used`} aria-valuemin={0} aria-valuemax={u.limit} aria-valuenow={u.used}>
        <div className={pct >= 90 ? 'h-full rounded-full bg-ora' : 'h-full rounded-full bg-pri'} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** The plans GymPulse sells, side by side; changing plan is done by GymPulse (they invoice the difference). */
export function PlansOnSale({ plans, current }: { plans: OnSalePlan[]; current?: string | null }) {
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {plans.map((p) => (
        <Card key={p.id} className="space-y-1">
          <div className="flex items-center justify-between"><b>{p.name}</b>{current === p.name && <Tag tone="lime">Your plan</Tag>}</div>
          <div className="text-sm">{formatINR(p.monthly_paise)}/month · {formatINR(p.yearly_paise)}/year</div>
          <div className="text-xs text-mut">{p.max_branches.toLocaleString('en-IN')} branch{p.max_branches === 1 ? '' : 'es'} · {p.max_members.toLocaleString('en-IN')} members · {p.max_staff.toLocaleString('en-IN')} staff</div>
          {p.description && <p className="m-0 text-xs text-mut">{p.description}</p>}
        </Card>
      ))}
    </div>
  );
}
