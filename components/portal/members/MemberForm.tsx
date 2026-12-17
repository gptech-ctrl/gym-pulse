'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { Input, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { callRpc } from '@/lib/data/rpc';
import { errorCopy } from '@/lib/data/copy';
import { portalActionError, useFieldErrors } from '@/components/portal/states';
import { UpgradePrompt, isUpgradeCode } from '@/components/portal/billing/UpgradePrompt';
import { formatINR } from '@/lib/money';
import { HEALTH, type MemberDetail, type MemberOptions } from './types';

type Gender = 'female' | 'male' | 'other';
export type Saved = { id: string; planId: string | null };
/** An enquiry being turned into a member (Leads → Make member). */
export type LeadPrefill = { id: string; name: string; phone: string; gender: string | null; goal: string | null; branch_id: string | null };

/** Add (no `member`) or edit a member. A plan picked for a new member is collected on the Collect fee page. */
export function MemberForm({ open, member, lead, onClose, onSaved }: { open: boolean; member?: MemberDetail; lead?: LeadPrefill; onClose: () => void; onSaved: (s: Saved) => void }) {
  const { session, branch, app } = usePortal();
  const isAdmin = session.role === 'owner';
  const opts = usePortalRpc<MemberOptions>(open ? 'portal_member_options' : null);
  const branches = session.branches ?? [];
  const [name, setName] = useState(member?.name ?? lead?.name ?? '');
  const [phone, setPhone] = useState((member?.phone ?? lead?.phone)?.replace(/^\+91/, '') ?? '');
  const [gender, setGender] = useState<Gender | null>(member?.gender ?? (lead?.gender as Gender | null | undefined) ?? null);
  const [branchId, setBranchId] = useState(member?.branch_id ?? lead?.branch_id ?? (branch !== 'all' ? branch : branches[0]?.id ?? ''));
  const [planId, setPlanId] = useState('');
  const [trainerId, setTrainerId] = useState(member?.trainer_id ?? '');
  const [health, setHealth] = useState<string[]>(member?.health_notes ?? []);
  const [goal, setGoal] = useState(member?.goal ?? lead?.goal ?? '');
  const [err, setErr] = useState<string | null>(null);
  const [upgrade, setUpgrade] = useState<string | null>(null);
  const fe = useFieldErrors<'name' | 'phone' | 'branch' | 'trainer'>();
  const [busy, setBusy] = useState(false);

  const trainers = (opts.data?.trainers ?? []).filter((t) => t.branch_ids.includes(branchId));
  const pickHealth = (v: string[]) => {
    const added = v.find((x) => !health.includes(x));
    setHealth(added === 'None' ? ['None'] : v.filter((x) => x !== 'None'));
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const digits = phone.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
    const errs = {
      name: name.trim().length < 2 ? 'Enter the member’s full name (at least 2 letters).' : undefined,
      phone: digits.length !== 10 ? (digits ? `Enter all 10 digits of the mobile number, without +91 (you typed ${digits.length}).` : 'Enter the member’s 10-digit mobile number — they sign in with it.') : undefined,
    };
    fe.setErrors(errs);
    setErr(null);
    setUpgrade(null);
    if (errs.name || errs.phone) return;
    setBusy(true);
    const p = { name: name.trim(), phone, gender, branch_id: branchId, trainer_id: trainerId || null, health_notes: health.filter((h) => h !== 'None'), goal: goal.trim() || null, ...(lead ? { lead_id: lead.id } : {}) };
    const r = member
      ? await callRpc(app, 'update_member', { p_member: member.id, p })
      : await callRpc<{ member_id: string }>(app, 'create_member', { p });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'phone_exists') return fe.set('phone', 'A member with this number already exists. Search Members for it, or check the number.');
      if (fe.fromServer(r.error)) return;
      if (isUpgradeCode(r.error)) return setUpgrade(r.error);
      return setErr(r.error === 'offline' ? portalActionError(r.error, member ? 'Editing a member' : 'Adding a member') : errorCopy(r.error));
    }
    onSaved({ id: member ? member.id : (r.data as { member_id: string }).member_id, planId: planId || null });
  }

  return (
    <Modal open={open} onClose={onClose} title={member ? 'Edit member' : 'Add member'} wide>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Input label="Full name" name="name" value={name} onChange={(e) => { setName(e.target.value); fe.set('name', undefined); }} autoComplete="off" required error={fe.errors.name} />
        <Input label="Mobile number" name="phone" inputMode="numeric" value={phone} onChange={(e) => { setPhone(e.target.value); fe.set('phone', undefined); }} hint="10 digits" required error={fe.errors.phone} />
        <div className="sm:col-span-2">
          <div className="mb-1 text-[13px] font-semibold text-mut">Gender</div>
          <ChipGroup ariaLabel="Gender" value={gender} onChange={setGender} options={[{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }, { value: 'other', label: 'Other' }]} />
        </div>
        {branches.length > 1 && (
          <Select label="Branch" error={fe.errors.branch} value={branchId} onChange={(e) => { setBranchId(e.target.value); setTrainerId(''); }} options={branches.map((b) => ({ value: b.id, label: b.name }))} />
        )}
        <Select label="Trainer" error={fe.errors.trainer} value={trainerId} onChange={(e) => setTrainerId(e.target.value)} options={[{ value: '', label: 'No trainer' }, ...trainers.map((t) => ({ value: t.id, label: t.name }))]} />
        {!member && (
          <Select label="Plan" value={planId} onChange={(e) => setPlanId(e.target.value)} hint="You’ll collect the fee next"
            options={[{ value: '', label: 'Choose later' }, ...(opts.data?.plans ?? []).map((p) => ({ value: p.id, label: `${p.name} · ${formatINR(p.price_paise)}` }))]} />
        )}
        <Input label="Goal" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Fat loss, strength…" />
        <div className="sm:col-span-2">
          <div className="mb-1 text-[13px] font-semibold text-mut">Health</div>
          <ChipGroup multi ariaLabel="Health" value={health} onChange={pickHealth} options={HEALTH.map((h) => ({ value: h, label: h }))} />
        </div>
        {err && <p role="alert" className="text-sm font-semibold text-red sm:col-span-2">{err}</p>}
        {upgrade && <div className="sm:col-span-2"><UpgradePrompt code={upgrade} isAdmin={isAdmin} /></div>}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="line" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : member ? 'Save' : 'Add member'}</Button>
        </div>
      </form>
    </Modal>
  );
}
