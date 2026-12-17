'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BranchChips, Loaded, PageGate, PageHeader } from '@/components/portal/Page';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { DateInput, Input, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { EmptyState, Skeleton, doneText } from '@/components/ui/States';
import { Tag } from '@/components/ui/Tag';
import { useToast } from '@/components/ui/Toast';
import { callRpc } from '@/lib/data/rpc';
import { ListSkeleton, portalActionError, useFieldErrors } from '@/components/portal/states';
import { useFileUrl } from '@/lib/data/files';
import { branchArg } from '@/lib/portal/scope';

type Slot = 'opening' | 'midday' | 'closing';
type Proof = 'none' | 'qr' | 'photo';
type Task = { id: string; name: string; slot: Slot; branch_id: string; branch: string; assignee_role: string | null; assignee_staff: string | null; assignee: string;
  proof: Proof; sort: number; done: { by: string | null; at: string; photo_path: string | null; note: string | null } | null };
type Staff = { id: string; name: string; role: string; branch_ids: string[] };
type Data = { day: string; can_stickers: boolean; tasks: Task[]; staff: Staff[] };

const SLOTS: { value: Slot; label: string }[] = [{ value: 'opening', label: 'Opening' }, { value: 'midday', label: 'Midday' }, { value: 'closing', label: 'Closing' }];
const ROLES = [{ value: 'trainer', label: 'Trainers' }, { value: 'front_desk', label: 'Front desk' }, { value: 'housekeeping', label: 'Housekeeping' }, { value: 'manager', label: 'Manager' }];
const PROOF: Record<Proof, string> = { none: 'Tick only', qr: 'Scan sticker', photo: 'Photo' };
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

/**
 * Daily checklists: progress for one day, tasks grouped by slot, add / edit in a dialog.
 * States that can't happen here:
 * - No results: there is no search; the day and branch pickers narrow it, and an empty day shows the empty state.
 * - Offline queueing: task setup is shared by the whole team, so changes aren't saved for later.
 *   (Ticking tasks happens in the trainer app, which has its own offline handling.)
 */
export default function ChecklistsPage() {
  return <PageGate perm="staff"><Checklists /></PageGate>;
}

function Checklists() {
  const { branch, session } = usePortal();
  const [day, setDay] = useState('');
  const q = usePortalRpc<Data>('portal_checklists', { p_branch: branchArg(branch), p_day: day || null });
  const [editing, setEditing] = useState<Task | 'new' | null>(null);
  const multi = (session.branches?.length ?? 0) > 1;
  return (
    <>
      <PageHeader eyebrow="Team" title="Daily checklists" actions={
        <>
          {q.data?.can_stickers && <Link className={buttonClass('line', 'sm')} href={`/admin/checklists/stickers/${branch !== 'all' ? `?branch=${branch}` : ''}`}>Print QR stickers</Link>}
          <Button size="sm" onClick={() => setEditing('new')}>Add task</Button>
        </>
      } />
      <BranchChips />
      <div className="max-w-[220px]"><DateInput label="Day" value={day || q.data?.day || ''} onChange={(e) => setDay(e.target.value)} /></div>
      <Loaded q={q} home="/admin/" offlineNote="Ticks shown are from that time. Adding or changing tasks needs a connection."
        skeleton={<><Skeleton className="h-[76px] rounded-2xl" /><div className="grid gap-3 lg:grid-cols-3"><ListSkeleton rows={3} /><ListSkeleton rows={3} /><ListSkeleton rows={3} /></div></>}>{(d) => {
        const done = d.tasks.filter((t) => t.done).length;
        return (
          <>
            <Card className="flex items-center gap-3">
              <div className="bc text-[40px] leading-none">{done}/{d.tasks.length}</div>
              <div className="grow">
                <div className="font-bold">done {d.day === q.data?.day && !day ? 'today' : 'that day'}</div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-fill"><div className="h-full bg-grn" style={{ width: `${d.tasks.length ? (100 * done) / d.tasks.length : 0}%` }} /></div>
              </div>
            </Card>
            {d.tasks.length === 0 ? <Card><EmptyState title="No tasks yet" body="Add opening, midday and closing tasks for each branch. Staff tick them in the trainer app, and you see who did what here."
              action={<Button size="sm" onClick={() => setEditing('new')}>Add your first task</Button>} /></Card> : (
              <div className="grid gap-3 lg:grid-cols-3">
                {SLOTS.map((s) => {
                  const tasks = d.tasks.filter((t) => t.slot === s.value);
                  return (
                    <Card key={s.value} pad={false}>
                      <div className="px-3.5 pt-3.5"><SectionLabel>{s.label} · {tasks.filter((t) => t.done).length}/{tasks.length}</SectionLabel></div>
                      <ul aria-label={`${s.label} tasks`} className="m-0 list-none divide-y divide-sep p-0">
                        {tasks.map((t) => <TaskRow key={t.id} t={t} multi={multi} onEdit={() => setEditing(t)} />)}
                        {tasks.length === 0 && <li className="px-3.5 py-3 text-sm text-mut">None</li>}
                      </ul>
                    </Card>
                  );
                })}
              </div>
            )}
          </>
        );
      }}</Loaded>
      {editing && q.data && <TaskForm task={editing === 'new' ? null : editing} staff={q.data.staff} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); q.reload(); }} />}
    </>
  );
}

function TaskRow({ t, multi, onEdit }: { t: Task; multi: boolean; onEdit: () => void }) {
  const photo = useFileUrl('admin', 'checklists', t.done?.photo_path ?? null);
  return (
    <li className="flex items-start gap-3 px-3.5 py-3">
      <span aria-hidden className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-sm font-bold ${t.done ? 'bg-grn text-white' : 'bg-fill text-mut'}`}>{t.done ? '✓' : ''}</span>
      <div className="min-w-0 grow">
        <button type="button" className="text-left font-semibold" onClick={onEdit} aria-label={`Edit ${t.name}`}>{t.name}</button>
        <div className="text-xs text-mut">{t.assignee} · {PROOF[t.proof]}{multi ? ` · ${t.branch}` : ''}</div>
        {t.done ? <div className="text-xs font-semibold text-grn">Done by {t.done.by ?? '—'} at {time(t.done.at)}</div> : <Tag tone="orange">Not done</Tag>}
        {/* eslint-disable-next-line @next/next/no-img-element -- proof photo from storage */}
        {photo && <a href={photo} target="_blank" rel="noreferrer"><img src={photo} alt={`Photo for ${t.name}`} loading="lazy" decoding="async" className="mt-2 h-20 w-28 rounded-xl object-cover" /></a>}
      </div>
    </li>
  );
}

function TaskForm({ task, staff, onClose, onSaved }: { task: Task | null; staff: Staff[]; onClose: () => void; onSaved: () => void }) {
  const { session, branch } = usePortal();
  const toast = useToast();
  const branches = session.branches ?? [];
  const [name, setName] = useState(task?.name ?? '');
  const [branchId, setBranchId] = useState(task?.branch_id ?? (branch !== 'all' ? branch : branches[0]?.id ?? ''));
  const [slot, setSlot] = useState<Slot>(task?.slot ?? 'opening');
  const [who, setWho] = useState(task?.assignee_staff ? `s:${task.assignee_staff}` : task?.assignee_role ? `r:${task.assignee_role}` : '');
  const [proof, setProof] = useState<Proof>(task?.proof ?? 'none');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fe = useFieldErrors<'name' | 'branch'>();
  const people = staff.filter((s) => s.branch_ids.includes(branchId));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    fe.clear(); setErr(null);
    let bad = false;
    if (name.trim().length < 3) { fe.set('name', 'Name the task in at least 3 letters, like “Switch on the lights”.'); bad = true; }
    if (!branchId) { fe.set('branch', 'Pick the branch this task is for.'); bad = true; }
    if (bad) return;
    setBusy(true);
    const r = await callRpc('admin', 'save_checklist_task', { p: { id: task?.id ?? null, name, branch_id: branchId, slot, proof,
      assignee_role: who.startsWith('r:') ? who.slice(2) : null, assignee_staff: who.startsWith('s:') ? who.slice(2) : null } });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      if (!fe.fromServer(r.error, { task_name: 'name' })) setErr(portalActionError(r.error, 'This task'));
      return;
    }
    toast({ text: task ? doneText('Task saved.', 'Staff see the change in the trainer app.') : doneText('Task added.', proof === 'qr' ? 'Print its QR sticker from “Print QR stickers”.' : 'Staff see it in the trainer app from now on.') });
    onSaved();
  }
  async function remove() {
    if (!task || !confirm(`Remove "${task.name}"?`)) return;
    const r = await callRpc('admin', 'delete_checklist_task', { p_id: task.id });
    if (!r.ok && r.error === 'signed_out') return;
    toast({ text: r.ok ? doneText('Task removed.', 'Past ticks stay in the history.') : portalActionError(r.error, 'Removing a task') });
    if (r.ok) onSaved();
  }

  return (
    <Modal open onClose={onClose} title={task ? 'Edit task' : 'Add task'}>
      <form onSubmit={save} className="space-y-3">
        <Input label="Task" name="name" value={name} error={fe.errors.name} onChange={(e) => { setName(e.target.value); fe.set('name', undefined); }} maxLength={80} />
        {branches.length > 1 && <Select label="Branch" value={branchId} error={fe.errors.branch} onChange={(e) => { fe.set('branch', undefined); setBranchId(e.target.value); if (who.startsWith('s:')) setWho(''); }} options={branches.map((b) => ({ value: b.id, label: b.name }))} />}
        <div><div className="mb-1 text-[13px] font-semibold text-mut">When</div><ChipGroup ariaLabel="When" value={slot} onChange={setSlot} options={SLOTS} /></div>
        <Select label="Who" value={who} onChange={(e) => setWho(e.target.value)} options={[
          { value: '', label: 'Anyone on shift' }, ...ROLES.map((r) => ({ value: `r:${r.value}`, label: `All ${r.label.toLowerCase()}` })),
          ...people.map((p) => ({ value: `s:${p.id}`, label: `${p.name} · ${p.role}` })),
        ]} />
        <div><div className="mb-1 text-[13px] font-semibold text-mut">Proof</div>
          <ChipGroup ariaLabel="Proof" value={proof} onChange={setProof} options={[{ value: 'none', label: 'Tick only' }, { value: 'qr', label: 'Scan sticker' }, { value: 'photo', label: 'Photo' }]} /></div>
        {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
        <div className="flex justify-between gap-2">
          {task ? <Button variant="ghost" onClick={remove}>Remove</Button> : <span />}
          <span className="flex gap-2"><Button variant="line" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button></span>
        </div>
      </form>
    </Modal>
  );
}
