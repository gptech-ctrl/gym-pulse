'use client';

import { useState } from 'react';
import { withBase } from '@/lib/base-path';
import { useRouter } from 'next/navigation';
import { Loaded, PageGate, PageHeader } from '@/components/portal/Page';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { Tag } from '@/components/ui/Tag';
import { useToast } from '@/components/ui/Toast';
import { callRpc } from '@/lib/data/rpc';
import { doneText } from '@/components/ui/States';
import { CardsSkeleton, portalActionError, useFieldErrors } from '@/components/portal/states';
import { UpgradePrompt, isUpgradeCode } from '@/components/portal/billing/UpgradePrompt';

type Audience = 'unisex' | 'women' | 'men';
type Branch = { id: string; name: string; code: string; area: string | null; audience: Audience; hours: string | null; active: boolean; manager_id: string | null; manager: string | null; members: number };
type Data = { branches: Branch[]; managers: { id: string; name: string; role: string }[] };
const AUDIENCE: Record<Audience, string> = { unisex: 'Unisex', women: 'Women only', men: 'Men only' };

/**
 * Branches: one card per branch, add and edit in a dialog.
 * States that can't happen here:
 * - Empty: every gym has at least its first branch (made at sign-up), and closing one keeps it listed.
 * - No results: there is no search; gyms have a handful of branches.
 * - Offline queueing: branch changes move members' IDs and scopes, so they aren't saved for later.
 */
export default function BranchesPage() {
  return <PageGate perm="settings"><Branches /></PageGate>;
}

function Branches() {
  const q = usePortalRpc<Data>('portal_branches');
  const { session, setBranch } = usePortal();
  const router = useRouter();
  const toast = useToast();
  const [edit, setEdit] = useState<Partial<Branch> | null>(null);
  const run = async (fn: string, args: Record<string, unknown>, ok: React.ReactNode) => {
    const r = await callRpc('admin', fn, args);
    if (!r.ok && r.error === 'signed_out') return false;
    toast({ text: r.ok ? ok : portalActionError(r.error, 'A branch change') });
    if (r.ok) q.reload();
    return r.ok;
  };
  const known = new Set((session.branches ?? []).map((b) => b.id));
  return (
    <>
      <PageHeader eyebrow="Business" title="Branches" actions={<Button size="sm" onClick={() => setEdit({ audience: 'unisex' })}>Add branch</Button>} />
      <Loaded q={q} skeleton={<CardsSkeleton cards={3} lines={5} />} home="/admin/"
        offlineNote="These details are from that time. Adding, editing or closing a branch needs a connection.">{(d) => (
        <ul aria-label="Branches" className="m-0 grid list-none gap-3 p-0 md:grid-cols-2 xl:grid-cols-3">
          {d.branches.map((b) => (
            <li key={b.id}>
              <Card className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div><div className="text-lg font-bold">{b.name}</div><div className="text-sm text-mut">{b.area ?? '—'}</div></div>
                  {b.active ? <Tag tone="green">Open</Tag> : <Tag tone="grey">Closed</Tag>}
                </div>
                <dl className="m-0 grid grid-cols-2 gap-1 text-sm">
                  <dt className="text-mut">Code</dt><dd className="m-0 font-semibold">{b.code}</dd>
                  <dt className="text-mut">Members</dt><dd className="m-0 font-semibold">{b.members}</dd>
                  <dt className="text-mut">Manager</dt><dd className="m-0">{b.manager ?? '—'}</dd>
                  <dt className="text-mut">Type</dt><dd className="m-0">{AUDIENCE[b.audience]}</dd>
                  <dt className="text-mut">Hours</dt><dd className="m-0">{b.hours ?? '—'}</dd>
                </dl>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="line" onClick={() => setEdit(b)}>Edit</Button>
                  {b.active && known.has(b.id) && <Button size="sm" variant="line" onClick={() => { setBranch(b.id); router.push('/admin/'); }}>Open dashboard</Button>}
                  {b.active
                    ? <Button size="sm" variant="ghost" onClick={() => confirm(`Close ${b.name}? It stops showing in the apps. Members still on a plan here must be moved to another branch first.`) && run('set_branch_active', { p_branch: b.id, p_active: false }, doneText('Branch closed.', 'It no longer shows in the apps. Reopen it here any time.'))}>Deactivate</Button>
                    : <Button size="sm" variant="ghost" onClick={() => run('set_branch_active', { p_branch: b.id, p_active: true }, doneText('Branch reopened.', 'Members and staff can pick it again.'))}>Reopen</Button>}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}</Loaded>
      {edit && q.data && (
        <BranchForm b={edit} managers={q.data.managers} owner={session.role === 'owner'} onClose={() => setEdit(null)}
          onSave={async (p) => {
            const r = await callRpc('admin', 'upsert_branch', { p });
            if (!r.ok) return r.error;
            toast({ text: edit.id ? doneText('Saved.', 'The apps show the new details now.') : doneText('Branch added.', 'Pick it in the branch chips to add its members and staff.') });
            q.reload(); setEdit(null);
            return null;
          }} />
      )}
    </>
  );
}

function BranchForm({ b, managers, owner, onClose, onSave }: { b: Partial<Branch>; managers: Data['managers']; owner: boolean; onClose: () => void; onSave: (p: Record<string, unknown>) => Promise<string | null> }) {
  const [name, setName] = useState(b.name ?? '');
  const [code, setCode] = useState(b.code ?? '');
  const [area, setArea] = useState(b.area ?? '');
  const [audience, setAudience] = useState<Audience>(b.audience ?? 'unisex');
  const [hours, setHours] = useState(b.hours ?? '');
  const [manager, setManager] = useState(b.manager_id ?? '');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fe = useFieldErrors<'name' | 'code'>();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    fe.clear(); setErr(null);
    const c = code.trim();
    let bad = false;
    if (name.trim().length < 2) { fe.set('name', 'Give the branch a name of at least 2 letters, like “Kadavanthra”.'); bad = true; }
    if ((b.id || c) && !/^[A-Z]{2,5}$/.test(c)) { fe.set('code', 'Use 2–5 capital letters, like KDV — no numbers or spaces.'); bad = true; }
    if (bad) return;
    setBusy(true);
    const code_ = await onSave({ ...(b.id ? { id: b.id } : {}), ...(c ? { code: c } : {}), name: name.trim(), area, audience, hours, manager_staff_id: manager || null });
    setBusy(false);
    if (!code_ || code_ === 'signed_out') return;
    if (code_ === 'branch_code_taken') return fe.set('code', 'Another branch already uses that code. Try a different 2–5 letter code.');
    if (isUpgradeCode(code_)) return setErr(code_);
    if (!fe.fromServer(code_)) setErr(portalActionError(code_, 'This branch'));
  };
  return (
    <Modal open onClose={onClose} title={b.id ? `Edit ${b.name}` : 'Add branch'}>
      <form onSubmit={submit} className="space-y-3">
        <Input label="Name" name="name" value={name} error={fe.errors.name} onChange={(e) => { setName(e.target.value); fe.set('name', undefined); }} />
        <Input label="Branch code" value={code} maxLength={5} autoCapitalize="characters" spellCheck={false} error={fe.errors.code}
          hint={b.id ? 'Used in IDs like KDV-0001. Existing IDs keep the old code.' : 'Leave blank to make one from the name.'} onChange={(e) => { setCode(e.target.value); fe.set('code', undefined); }} />
        <Input label="Area" value={area} onChange={(e) => setArea(e.target.value)} />
        <Select label="Type" value={audience} onChange={(e) => setAudience(e.target.value as Audience)} options={Object.entries(AUDIENCE).map(([value, label]) => ({ value, label }))} />
        <Input label="Hours" value={hours} onChange={(e) => setHours(e.target.value)} placeholder="5–11 am, 4–10 pm" />
        <Select label="Manager" value={manager} onChange={(e) => setManager(e.target.value)} options={[{ value: '', label: 'No manager' }, ...managers.map((m) => ({ value: m.id, label: m.name }))]} />
        {owner && b.id && (
          <p className="m-0 text-sm"><span className="font-semibold">ID numbers: </span>
            <a className="font-semibold text-vio underline" href={withBase('/admin/settings/?tab=ids')}>set this branch’s member and trainer ID formats</a></p>
        )}
        {err && (isUpgradeCode(err) ? <UpgradePrompt code={err} /> : <p role="alert" className="text-sm font-semibold text-red">{err}</p>)}
        <div className="flex justify-end gap-2"><Button variant="line" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button></div>
      </form>
    </Modal>
  );
}
