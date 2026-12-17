'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/portal/Page';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { SwitchRow } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { useHq } from '@/components/hq/HqAuthGate';
import { Gated, HqLoaded } from '@/components/hq/ui';
import { hqErrorCopy } from '@/lib/hq/copy';
import { hqRpc, useHqRpc } from '@/lib/hq/rpc';

type S = { trial_days: number; member_grace_days: number; read_only_after: number; disable_after: number; gstin: string | null; invoice_prefix: string;
  support_phone: string | null; support_email: string | null; reminders: boolean; allow_signups: boolean; enforce_dry_run: boolean };

/** Platform settings (§2.9): super admins edit; others read. */
export default function SettingsPage() {
  const q = useHqRpc<S>('hq_settings');
  return (
    <>
      <PageHeader eyebrow="GymPulse HQ" title="Settings" />
      <HqLoaded q={q}>{(s) => <Form s={s} onSaved={q.reload} />}</HqLoaded>
    </>
  );
}

function Form({ s, onSaved }: { s: S; onSaved: () => void }) {
  const toast = useToast();
  const { can } = useHq();
  const ro = !can('plans');
  const [f, setF] = useState({ ...s, trial_days: String(s.trial_days), member_grace_days: String(s.member_grace_days), read_only_after: String(s.read_only_after),
    disable_after: String(s.disable_after), gstin: s.gstin ?? '', support_phone: s.support_phone ?? '', support_email: s.support_email ?? '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const txt = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const nums = ['trial_days', 'member_grace_days', 'read_only_after', 'disable_after'] as const;
    if (nums.some((k) => !/^\d{1,3}$/.test(f[k]))) { setErr('bad_settings'); return; }
    setBusy(true);
    setErr(null);
    const r = await hqRpc('hq_save_settings', { p: { ...f, ...Object.fromEntries(nums.map((k) => [k, Number(f[k])])) } });
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    toast({ text: 'Settings saved' });
    onSaved();
  }

  return (
    <form onSubmit={save} className="space-y-3">
      <fieldset disabled={ro} className="m-0 space-y-3 border-0 p-0">
        <Card className="grid gap-3 sm:grid-cols-2">
          <SectionLabel className="sm:col-span-2">Trial and overdue</SectionLabel>
          <Input label="Free trial (days)" inputMode="numeric" value={f.trial_days} onChange={txt('trial_days')} />
          <Input label="Member grace (days)" inputMode="numeric" value={f.member_grace_days} onChange={txt('member_grace_days')} />
          <Input label="Read-only after (days overdue)" inputMode="numeric" value={f.read_only_after} onChange={txt('read_only_after')} />
          <Input label="Disabled after (days overdue)" inputMode="numeric" value={f.disable_after} onChange={txt('disable_after')} />
          <div className="sm:col-span-2 space-y-1">
            <SwitchRow label="Send payment reminders" checked={f.reminders} onChange={(v) => setF({ ...f, reminders: v })} disabled={ro} />
            <SwitchRow label="Trial run (report only, change nothing)" note="Turn off when you're ready for the nightly job to make gyms read-only or disabled." checked={f.enforce_dry_run} onChange={(v) => setF({ ...f, enforce_dry_run: v })} disabled={ro} />
            <SwitchRow label="Allow gyms to sign up on their own" checked={f.allow_signups} onChange={(v) => setF({ ...f, allow_signups: v })} disabled={ro} />
          </div>
        </Card>
        <Card className="grid gap-3 sm:grid-cols-2">
          <SectionLabel className="sm:col-span-2">Invoices and support</SectionLabel>
          <Input label="GSTIN" hint="Leave empty if GymPulse doesn't charge GST" value={f.gstin} onChange={txt('gstin')} />
          <Input label="Invoice prefix" value={f.invoice_prefix} onChange={txt('invoice_prefix')} />
          <Input label="Support phone" inputMode="tel" value={f.support_phone} onChange={txt('support_phone')} />
          <Input label="Support email" type="email" value={f.support_email} onChange={txt('support_email')} />
        </Card>
      </fieldset>
      {err && <p role="alert" className="m-0 font-semibold text-red">{hqErrorCopy(err)}</p>}
      <Gated perm="plans" type="submit" disabled={busy}>Save settings</Gated>
    </form>
  );
}
