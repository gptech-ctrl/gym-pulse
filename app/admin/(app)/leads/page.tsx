'use client';

import { useState } from 'react';
import { withBase } from '@/lib/base-path';
import { useRouter } from 'next/navigation';
import { BranchChips, Loaded, PageGate, PageHeader } from '@/components/portal/Page';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { MemberForm, type LeadPrefill } from '@/components/portal/members/MemberForm';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { DateInput, Input, Select, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { Tag } from '@/components/ui/Tag';
import { useToast } from '@/components/ui/Toast';
import { callRpc } from '@/lib/data/rpc';
import { EmptyState, Skeleton, doneText } from '@/components/ui/States';
import { portalActionError, useFieldErrors } from '@/components/portal/states';
import { can } from '@/lib/portal/perms';
import { branchArg } from '@/lib/portal/scope';
import { waLink } from '@/lib/portal/share';

type Stage = 'new' | 'contacted' | 'trial' | 'joined' | 'lost';
type Temp = 'hot' | 'warm' | 'cold';
type Lead = {
  id: string; name: string; phone: string; source: string | null; goal: string | null; gender: string | null; age_band: string | null;
  preferred_time: string | null; pt_interest: boolean; temperature: Temp; stage: Stage; lost_reason: string | null; follow_up_on: string | null;
  assigned_to: string | null; assigned_name: string | null; member_id: string | null; member_no: string | null; notes: string | null; branch_id: string | null; created_at: string;
};
type LeadsData = { rows: Lead[]; staff: { id: string; name: string }[]; older?: { joined: number; lost: number } };

const STAGES: { key: Stage; label: string }[] = [
  { key: 'new', label: 'New' }, { key: 'contacted', label: 'Contacted' }, { key: 'trial', label: 'Trial' }, { key: 'joined', label: 'Joined' }, { key: 'lost', label: 'Lost' },
];
const NEXT: Partial<Record<Stage, Stage>> = { new: 'contacted', contacted: 'trial', trial: 'joined' };
const TEMP_TONE = { hot: 'red', warm: 'orange', cold: 'sky' } as const;
const SOURCES = ['Walk-in', 'Instagram', 'Google', 'Referral', 'Other'];
const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/**
 * Leads: a board of enquiries by stage; add and edit in a dialog, convert to a member.
 * States that can't happen here:
 * - No results: there is no search; the board shows every lead in the branch, and empty columns say "None".
 * - Offline queueing: moving a lead or making a member is checked by the server, so nothing is saved for later.
 */
export default function LeadsPage() {
  return <PageGate perm="leads"><Leads /></PageGate>;
}

function Leads() {
  const { branch, session } = usePortal();
  const router = useRouter();
  const toast = useToast();
  const q = usePortalRpc<LeadsData>('portal_leads', { p_branch: branchArg(branch) });
  const [editing, setEditing] = useState<Lead | 'new' | null>(null);
  const [converting, setConverting] = useState<LeadPrefill | null>(null);

  const move = async (l: Lead, stage: Stage) => {
    let reason: string | null = null;
    if (stage === 'lost') {
      reason = prompt(`Why was ${l.name} lost? (optional)`);
      if (reason === null) return;
    }
    const r = await callRpc('admin', 'move_lead', { p_id: l.id, p_stage: stage, p_lost_reason: reason });
    if (!r.ok && r.error === 'signed_out') return;
    const label = STAGES.find((s) => s.key === stage)?.label;
    toast({ text: r.ok
      ? doneText(`${l.name} moved to ${label}.`, stage === 'joined' ? 'Tap “Make member” on their card to add them.' : stage === 'lost' ? 'Reopen them from the Lost column if they come back.' : 'Set a follow-up date so nobody forgets.')
      : portalActionError(r.error, 'Moving a lead') });
    if (r.ok) q.reload();
  };

  return (
    <>
      <PageHeader eyebrow="Members" title="Leads" actions={<Button size="sm" onClick={() => setEditing('new')}>Add enquiry</Button>} />
      <BranchChips />
      <Loaded q={q} home="/admin/" offlineNote="The board is from that time. Calling and WhatsApp still work; moving or adding leads needs a connection."
        skeleton={<div className="flex gap-3 overflow-hidden lg:grid lg:grid-cols-5">{STAGES.map((s) => (
          <div key={s.key} className="w-[260px] shrink-0 space-y-2 lg:w-auto"><Skeleton className="h-3 w-20" /><Skeleton className="h-28 rounded-2xl" /><Skeleton className="h-28 rounded-2xl" /></div>
        ))}</div>}
        empty={{ when: (d) => d.rows.length === 0, title: 'No enquiries yet',
          body: 'When someone walks in, calls or messages about joining, add them here so you can follow up and see who joins.',
          action: <Button size="sm" onClick={() => setEditing('new')}>Add your first enquiry</Button> }}>{(d) => (
        <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2 lg:grid lg:grid-cols-5 lg:overflow-visible">
          {STAGES.map((s) => {
            const items = d.rows.filter((l) => l.stage === s.key);
            return (
              <section key={s.key} aria-label={s.label} className="w-[260px] shrink-0 space-y-2 lg:w-auto">
                <h2 className="flex items-center justify-between text-sm font-extrabold uppercase text-mut">{s.label}<span>{items.length + (s.key === 'joined' || s.key === 'lost' ? (d.older?.[s.key] ?? 0) : 0)}</span></h2>
                {items.length === 0 && <div className="rounded-2xl border border-dashed border-sep p-4 text-center text-sm text-mut">None</div>}
                {(s.key === 'joined' || s.key === 'lost') && !!d.older?.[s.key] && (
                  <p className="m-0 text-xs text-mut">Showing the latest {items.length}. {d.older[s.key]} older {d.older[s.key] === 1 ? 'one isn’t' : 'ones aren’t'} listed; Reports → Leads still counts them.</p>
                )}
                {items.map((l) => (
                  <Card key={l.id} className="space-y-2 p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <button type="button" className="text-left font-bold" onClick={() => setEditing(l)}>{l.name}</button>
                      <Tag tone={TEMP_TONE[l.temperature]}>{l.temperature[0]!.toUpperCase() + l.temperature.slice(1)}</Tag>
                    </div>
                    <div className="text-xs text-mut">
                      {[l.source, l.goal, l.preferred_time, l.pt_interest ? 'PT interest' : null].filter(Boolean).join(' · ') || '—'}
                    </div>
                    {l.follow_up_on && l.stage !== 'joined' && l.stage !== 'lost' && <div className="text-xs font-semibold">Follow up {day(l.follow_up_on)}{l.assigned_name ? ` · ${l.assigned_name}` : ''}</div>}
                    {l.stage === 'lost' && l.lost_reason && <div className="text-xs text-mut">Lost: {l.lost_reason}</div>}
                    <div className="flex flex-wrap gap-1.5">
                      <a className={buttonClass('soft', 'sm')} href={`tel:${l.phone}`} aria-label={`Call ${l.name}`}>Call</a>
                      <a className={buttonClass('whatsapp', 'sm')} href={waLink(l.phone, `Hi ${l.name.split(' ')[0]}, thanks for your interest in the gym!`)} target="_blank" rel="noreferrer">WhatsApp</a>
                      {NEXT[l.stage] && <Button size="sm" variant="line" onClick={() => move(l, NEXT[l.stage]!)}>Move to {STAGES.find((x) => x.key === NEXT[l.stage])?.label}</Button>}
                      {l.stage === 'joined' && !l.member_id && can(session, 'members') && (
                        <Button size="sm" onClick={() => setConverting({ id: l.id, name: l.name, phone: l.phone, gender: l.gender, goal: l.goal, branch_id: l.branch_id })}>Make member</Button>
                      )}
                      {l.member_id && <a className={buttonClass('ghost', 'sm')} href={withBase(`/admin/members/?member=${l.member_id}`)}>Member {l.member_no}</a>}
                      {l.stage !== 'lost' && !l.member_id && <Button size="sm" variant="ghost" onClick={() => move(l, 'lost')}>Lost</Button>}
                      {l.stage === 'lost' && <Button size="sm" variant="ghost" onClick={() => move(l, 'contacted')}>Reopen</Button>}
                    </div>
                  </Card>
                ))}
              </section>
            );
          })}
        </div>
      )}</Loaded>
      {editing && q.data && (
        <LeadForm lead={editing === 'new' ? undefined : editing} staff={q.data.staff} onClose={() => setEditing(null)} onSaved={(isNew) => { setEditing(null); q.reload(); toast({ text: isNew ? doneText('Enquiry added.', 'It’s in the New column. Call or WhatsApp from the card.') : doneText('Saved.', 'The card is updated.') }); }} />
      )}
      {converting && (
        <MemberForm open lead={converting} onClose={() => setConverting(null)} onSaved={({ id, planId }) => {
          setConverting(null);
          q.reload();
          toast({ text: doneText('Member added.', planId && can(session, 'collect') ? 'Collect their first fee now.' : 'Their profile is open.') });
          if (planId && can(session, 'collect')) router.push(`/admin/collect/?member=${id}&plan=${planId}`);
          else router.push(`/admin/members/?member=${id}`);
        }} />
      )}
    </>
  );
}

function LeadForm({ lead, staff, onClose, onSaved }: { lead?: Lead; staff: LeadsData['staff']; onClose: () => void; onSaved: (isNew: boolean) => void }) {
  const { session, branch } = usePortal();
  const branches = session.branches ?? [];
  const [f, setF] = useState({
    name: lead?.name ?? '', phone: lead?.phone.replace(/^\+91/, '') ?? '', source: lead?.source ?? 'Walk-in', goal: lead?.goal ?? '',
    gender: lead?.gender ?? '', age_band: lead?.age_band ?? '', preferred_time: lead?.preferred_time ?? '', pt_interest: lead?.pt_interest ?? false,
    temperature: lead?.temperature ?? 'warm', follow_up_on: lead?.follow_up_on ?? '', assigned_to: lead?.assigned_to ?? '', notes: lead?.notes ?? '',
    branch_id: lead?.branch_id ?? (branch !== 'all' ? branch : branches[0]?.id ?? ''),
  });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fe = useFieldErrors<'name' | 'phone'>();
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    fe.clear(); setErr(null);
    const digits = f.phone.replace(/\D/g, '').length;
    let bad = false;
    if (f.name.trim().length < 2) { fe.set('name', 'Enter their name — at least 2 letters.'); bad = true; }
    if (digits !== 10) { fe.set('phone', `Enter all 10 digits of the mobile number, without +91${digits ? ` (you typed ${digits})` : ''}.`); bad = true; }
    if (bad) return;
    setBusy(true);
    const r = await callRpc('admin', 'save_lead', { p: { ...f, id: lead?.id ?? null, gender: f.gender || null } });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      if (!fe.fromServer(r.error)) setErr(portalActionError(r.error, 'This enquiry'));
      return;
    }
    onSaved(!lead);
  }

  return (
    <Modal open onClose={onClose} title={lead ? 'Edit enquiry' : 'Add enquiry'} wide>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Input label="Name" name="name" value={f.name} error={fe.errors.name} onChange={(e) => { set('name', e.target.value); fe.set('name', undefined); }} autoComplete="off" />
        <Input label="Mobile number" name="phone" inputMode="numeric" value={f.phone} error={fe.errors.phone} onChange={(e) => { set('phone', e.target.value); fe.set('phone', undefined); }} hint="10 digits" />
        <Select label="Source" value={f.source} onChange={(e) => set('source', e.target.value)} options={SOURCES.map((s) => ({ value: s, label: s }))} />
        <Input label="Goal" value={f.goal} onChange={(e) => set('goal', e.target.value)} placeholder="Fat loss, strength…" />
        <div className="sm:col-span-2">
          <div className="mb-1 text-[13px] font-semibold text-mut">Gender</div>
          <ChipGroup ariaLabel="Gender" value={f.gender || null} onChange={(v) => set('gender', v)} options={[{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }, { value: 'other', label: 'Other' }]} />
        </div>
        <Select label="Age" value={f.age_band} onChange={(e) => set('age_band', e.target.value)} options={['', 'Under 18', '18–25', '25–35', '35–45', '45+'].map((a) => ({ value: a, label: a || '—' }))} />
        <Select label="Best time" value={f.preferred_time} onChange={(e) => set('preferred_time', e.target.value)} options={['', 'Morning', 'Afternoon', 'Evening'].map((a) => ({ value: a, label: a || '—' }))} />
        <div className="sm:col-span-2">
          <div className="mb-1 text-[13px] font-semibold text-mut">How keen</div>
          <ChipGroup ariaLabel="How keen" value={f.temperature} onChange={(v) => set('temperature', v)} options={[{ value: 'hot', label: 'Hot' }, { value: 'warm', label: 'Warm' }, { value: 'cold', label: 'Cold' }]} />
        </div>
        <DateInput label="Follow up on" value={f.follow_up_on} onChange={(e) => set('follow_up_on', e.target.value)} />
        <Select label="Assigned to" value={f.assigned_to} onChange={(e) => set('assigned_to', e.target.value)} options={[{ value: '', label: 'Nobody yet' }, ...staff.map((s) => ({ value: s.id, label: s.name }))]} />
        {branches.length > 1 && <Select label="Branch" value={f.branch_id} onChange={(e) => set('branch_id', e.target.value)} options={branches.map((b) => ({ value: b.id, label: b.name }))} />}
        <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2">
          <input type="checkbox" className="size-5" checked={f.pt_interest} onChange={(e) => set('pt_interest', e.target.checked)} /> Interested in personal training
        </label>
        <div className="sm:col-span-2"><Textarea label="Notes" value={f.notes} onChange={(e) => set('notes', e.target.value)} rows={2} /></div>
        {err && <p role="alert" className="text-sm font-semibold text-red sm:col-span-2">{err}</p>}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="line" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : lead ? 'Save' : 'Add enquiry'}</Button>
        </div>
      </form>
    </Modal>
  );
}
