'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { SwitchRow } from '@/components/ui/Switch';
import { hqErrorCopy } from '@/lib/hq/copy';
import { hqFn, useHqRpc } from '@/lib/hq/rpc';

type Plan = { id: string; name: string; on_sale: boolean };
const EMPTY = { name: '', city: '', slug: '', owner_name: '', owner_phone: '', owner_email: '', plan_id: '', cycle: 'monthly', trial: true };

/** Add gym (§2.3): only plans on sale are offered. The gym admin gets an email to set their password. */
export function AddGym({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (code: string) => void }) {
  const plans = useHqRpc<Plan[]>(open ? 'hq_plans' : null);
  const onSale = (plans.data ?? []).filter((p) => p.on_sale);
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const planId = onSale.some((p) => p.id === f.plan_id) ? f.plan_id : (onSale[0]?.id ?? '');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const r = await hqFn<{ gym_code: string; slug: string }>('hq-create-gym', {
      name: f.name, city: f.city, slug: f.slug, plan_id: planId, cycle: f.cycle, trial: f.trial,
      owner: { name: f.owner_name, phone: f.owner_phone, email: f.owner_email },
    });
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; } // what was typed stays
    setF(EMPTY);
    onAdded(r.data.gym_code);
  }

  return (
    <Modal open={open} onClose={onClose} title="Add gym" wide>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Gym name" required value={f.name} onChange={set('name')} />
          <Input label="City" required value={f.city} onChange={set('city')} />
          <Input label="Web address" hint="Lowercase letters, numbers and dashes" required value={f.slug} onChange={set('slug')} />
          <Select label="Plan" value={planId} onChange={set('plan_id')} options={onSale.map((p) => ({ value: p.id, label: p.name }))} />
          <Select label="Billing cycle" value={f.cycle} onChange={set('cycle')} options={[{ value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]} />
          <Input label="Gym admin name" required value={f.owner_name} onChange={set('owner_name')} />
          <Input label="Gym admin phone" inputMode="tel" required value={f.owner_phone} onChange={set('owner_phone')} />
          <Input label="Gym admin email" type="email" required value={f.owner_email} onChange={set('owner_email')} />
        </div>
        <SwitchRow label="Start with a free trial" checked={f.trial} onChange={(v) => setF({ ...f, trial: v })} />
        {err && <p role="alert" className="m-0 text-sm font-semibold text-red">{hqErrorCopy(err)}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="line" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy || !planId}>{busy ? 'Adding…' : 'Add gym'}</Button>
        </div>
      </form>
    </Modal>
  );
}
