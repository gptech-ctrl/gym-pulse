'use client';

import { useState } from 'react';
import { EditIdForm } from '@/components/portal/ids/EditIdForm';
import { Loaded, PageGate, PageHeader } from '@/components/portal/Page';
import { useGymId, usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { Input, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { Table } from '@/components/ui/Table';
import { Tag } from '@/components/ui/Tag';
import { useToast } from '@/components/ui/Toast';
import type { StaffRole } from '@/lib/auth/backend';
import { authErrorCopy } from '@/lib/auth/copy';
import { invokeFn } from '@/lib/auth/supabase-backend';
import { callRpc } from '@/lib/data/rpc';
import { doneText } from '@/components/ui/States';
import { TableSkeleton, portalActionError, useFieldErrors } from '@/components/portal/states';
import { UpgradePrompt, isUpgradeCode } from '@/components/portal/billing/UpgradePrompt';
import { formatINR, parseRupees } from '@/lib/money';
import { timeAgo } from '@/lib/portal/labels';
import { PERM_KEYS, PERM_LABEL, ROLE_DEFAULT_PERMS, type PermKey } from '@/lib/portal/perms';

type Row = { id: string; name: string; role: StaffRole; staff_no: string | null; home_branch_id: string | null; phone: string; email: string | null; status: 'invited' | 'active' | 'disabled'; shift: string | null;
  pay_type: string | null; pay_amount_paise: number | null; pt_commission_pct: number | null; certifications: string | null; permissions: PermKey[];
  branch_ids: string[]; branches: string[]; has_account: boolean; last_sign_in: string | null; clients: number };
type Data = { is_owner: boolean; my_id: string; rows: Row[] };

const ROLE: Record<StaffRole, string> = { owner: 'Gym admin', manager: 'Manager', front_desk: 'Front desk', trainer: 'Trainer', housekeeping: 'Housekeeping' };
const PAY: Record<string, string> = { monthly: 'Monthly salary', hourly: 'Per hour', per_session: 'Per session' };
const STATUS_TONE = { active: 'green', invited: 'sky', disabled: 'grey' } as const;

/**
 * Staff & roles: the team table, a detail dialog, and the add / edit form.
 * States that can't happen here:
 * - Empty: the gym admin is always on the list, so there is at least one row.
 * - No results: there is no search; teams are small enough to scan.
 * - Offline queueing: staff accounts, passwords and access are security changes, so they aren't saved for later.
 */
export default function StaffPage() {
  return <PageGate perm="staff"><Staff /></PageGate>;
}

function Staff() {
  const q = usePortalRpc<Data>('portal_staff');
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const toast = useToast();
  return (
    <>
      <PageHeader eyebrow="Team" title="Staff & roles" actions={<Button size="sm" onClick={() => setEditing('new')}>Add staff</Button>} />
      <Loaded q={q} skeleton={<TableSkeleton rows={5} />} home="/admin/"
        offlineNote="The team list is from that time. Adding staff, resetting passwords and changing access need a connection.">{(d) => {
        const sel = d.rows.find((r) => r.id === open);
        return (
          <>
            <Card pad={false}>
              <Table<Row> caption="Staff" rows={d.rows} rowKey={(r) => r.id} onRowClick={(r) => setOpen(r.id)}
                cardBelow={(r) => (
                  <button type="button" className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left">
                    <span><b>{r.name}</b><span className="block text-xs text-mut">{r.staff_no ? `${r.staff_no} · ` : ''}{ROLE[r.role]} · {r.branches.join(', ') || '—'}{r.shift ? ` · ${r.shift}` : ''}</span></span>
                    <Tag tone={STATUS_TONE[r.status]}>{r.status}</Tag>
                  </button>
                )}
                columns={[
                  { key: 'name', header: 'Name', cell: (r) => <button type="button" className="text-left"><b>{r.name}</b><span className="block text-xs text-mut">{r.phone}</span></button> },
                  { key: 'id', header: 'ID', cell: (r) => r.staff_no ?? '—' },
                  { key: 'role', header: 'Role', cell: (r) => ROLE[r.role] },
                  { key: 'branches', header: 'Branches', cell: (r) => (r.role === 'owner' ? 'All' : r.branches.join(', ') || '—') },
                  { key: 'shift', header: 'Shift', cell: (r) => r.shift ?? '—' },
                  { key: 'status', header: 'Status', cell: (r) => <Tag tone={STATUS_TONE[r.status]}>{r.status}</Tag> },
                ]} />
            </Card>
            {sel && <Detail r={sel} d={d} onClose={() => setOpen(null)} onEdit={() => { setEditing(sel); setOpen(null); }} reload={q.reload} />}
            {editing && <StaffForm row={editing === 'new' ? null : editing} isOwner={d.is_owner} onClose={() => setEditing(null)} onSaved={(id, isNew) => { setEditing(null); q.reload(); setOpen(id); toast({ text: isNew ? doneText('Staff added.', 'Share their sign-in details; they choose a new password on first sign-in.') : doneText('Saved.', 'Their access changes the next time they open the app.') }); }} />}
          </>
        );
      }}</Loaded>
    </>
  );
}

function Detail({ r, d, onClose, onEdit, reload }: { r: Row; d: Data; onClose: () => void; onEdit: () => void; reload: () => void }) {
  const gymId = useGymId();
  const toast = useToast();
  const [temp, setTemp] = useState<string | null>(null);
  const [editId, setEditId] = useState(false);
  const { session } = usePortal();
  const home = (session.branches ?? []).find((b) => b.id === r.home_branch_id)?.name;
  const self = r.id === d.my_id;
  const canManage = r.role !== 'owner' && !self;
  const reset = async (action: 'email' | 'temp_password' | 'signout_all') => {
    let temp_password: string | undefined;
    if (action === 'temp_password') {
      temp_password = `Gym-${Math.random().toString(36).slice(2, 8)}`;
      if (!confirm(`Set a new temporary password for ${r.name}? They will be signed out and asked to change it.`)) return;
    }
    if (action === 'signout_all' && !confirm(`Sign ${r.name} out on every device?`)) return;
    const res = await invokeFn('admin', 'staff-reset', { gym_id: gymId, staff_id: r.id, action, temp_password });
    if (!res.ok) return toast({ text: authErrorCopy(res.error) });
    if (temp_password) setTemp(temp_password);
    toast({ text: action === 'email' ? doneText(`Login link sent to ${r.email}.`, 'They open it to set a new password.') : action === 'signout_all' ? doneText(`${r.name} signed out everywhere.`, 'They sign in again with their password.') : doneText('Temporary password set.', 'Share it with them now — it’s shown once below.') });
  };
  const setStatus = async (status: 'active' | 'disabled') => {
    if (status === 'disabled' && !confirm(`Disable ${r.name}? They can no longer sign in.`)) return;
    const res = await callRpc('admin', 'update_staff', { p_staff: r.id, p: { status } });
    if (!res.ok) return res.error === 'signed_out' ? undefined : toast({ text: portalActionError(res.error, 'This change') });
    if (status === 'disabled' && r.has_account) await invokeFn('admin', 'staff-reset', { gym_id: gymId, staff_id: r.id, action: 'signout_all' });
    toast({ text: status === 'disabled' ? doneText(`${r.name} disabled.`, 'They’re signed out and can’t sign in. Enable them here to undo.') : doneText(`${r.name} can sign in again.`, 'Their old password works.') });
    reload();
  };
  return (
    <Modal open onClose={onClose} title={r.name}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2"><Tag tone="violet">{ROLE[r.role]}</Tag><Tag tone={STATUS_TONE[r.status]}>{r.status}</Tag></div>
        <dl className="grid grid-cols-[120px_1fr] gap-x-3 gap-y-1.5 text-sm">
          {r.staff_no && <><dt className="text-mut">ID</dt><dd>{r.staff_no}</dd></>}
          <dt className="text-mut">Phone</dt><dd>{r.phone}</dd>
          <dt className="text-mut">Email</dt><dd>{r.email ?? '—'}</dd>
          <dt className="text-mut">Branches</dt><dd>{r.role === 'owner' ? 'All' : r.branches.join(', ') || '—'}</dd>
          {r.role === 'trainer' && <><dt className="text-mut">Home branch</dt><dd>{home ?? '—'}</dd></>}
          <dt className="text-mut">Shift</dt><dd>{r.shift ?? '—'}</dd>
          {d.is_owner && <><dt className="text-mut">Pay</dt><dd>{r.pay_type ? `${PAY[r.pay_type] ?? r.pay_type} · ${formatINR(r.pay_amount_paise ?? 0)}` : '—'}{r.pt_commission_pct ? ` · PT ${r.pt_commission_pct}%` : ''}</dd></>}
          {r.role === 'trainer' && <><dt className="text-mut">Clients</dt><dd>{r.clients}</dd></>}
          <dt className="text-mut">Certifications</dt><dd>{r.certifications || '—'}</dd>
          <dt className="text-mut">Last seen</dt><dd>{r.last_sign_in ? timeAgo(r.last_sign_in) : 'Never signed in'}</dd>
        </dl>
        <div><SectionLabel>Can do</SectionLabel>
          <div className="flex flex-wrap gap-1.5">{r.permissions.map((p) => <Tag key={p}>{PERM_LABEL[p] ?? p}</Tag>)}{r.permissions.length === 0 && <span className="text-sm text-mut">Nothing yet</span>}</div></div>
        {temp && <div role="status" className="rounded-xl bg-tint p-3 text-sm">Temporary password: <b data-testid="temp-password">{temp}</b> — share it with {r.name}; it is shown once.</div>}
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={onEdit}>Edit</Button>
            {r.has_account && r.email && <Button size="sm" variant="line" onClick={() => reset('email')}>Send login link</Button>}
            {r.has_account && !r.email && <Button size="sm" variant="line" onClick={() => reset('temp_password')}>Reset password</Button>}
            {r.has_account && <Button size="sm" variant="ghost" onClick={() => reset('signout_all')}>Sign out devices</Button>}
            {r.status === 'disabled'
              ? <Button size="sm" variant="line" onClick={() => setStatus('active')}>Enable</Button>
              : <Button size="sm" variant="red" onClick={() => setStatus('disabled')}>Disable</Button>}
          </div>
        )}
        {self && <Button size="sm" onClick={onEdit}>Edit my details</Button>}
        {d.is_owner && r.role === 'trainer' && <Button size="sm" variant="line" onClick={() => setEditId(true)}>Edit ID</Button>}
      </div>
      {editId && <EditIdForm kind="trainer" personId={r.id} current={r.staff_no} open onClose={() => setEditId(false)} onSaved={reload} />}
    </Modal>
  );
}

function StaffForm({ row, isOwner, onClose, onSaved }: { row: Row | null; isOwner: boolean; onClose: () => void; onSaved: (id: string, isNew: boolean) => void }) {
  const { session } = usePortal();
  const gymId = useGymId();
  const branches = session.branches ?? [];
  const roles: StaffRole[] = isOwner ? ['manager', 'front_desk', 'trainer', 'housekeeping'] : ['front_desk', 'trainer', 'housekeeping'];
  const [f, setF] = useState({
    name: row?.name ?? '', phone: row?.phone.replace(/^\+91/, '') ?? '', email: row?.email ?? '', role: (row?.role ?? 'trainer') as StaffRole,
    branch_ids: row?.branch_ids ?? (branches.length === 1 ? [branches[0]!.id] : []), shift: row?.shift ?? '', pay_type: row?.pay_type ?? '',
    pay: row?.pay_amount_paise ? String(row.pay_amount_paise / 100) : '', pt: row?.pt_commission_pct ? String(row.pt_commission_pct) : '',
    certifications: row?.certifications ?? '', permissions: row?.permissions ?? ROLE_DEFAULT_PERMS.trainer, temp: '', home: row?.home_branch_id ?? '',
  });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fe = useFieldErrors<'name' | 'phone' | 'email' | 'temp' | 'branches' | 'home' | 'pay' | 'pt'>();
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const ownerRow = row?.role === 'owner';

  async function save(e: React.FormEvent) {
    e.preventDefault();
    fe.clear(); setErr(null);
    const digits = f.phone.replace(/\D/g, '').length;
    const home = f.branch_ids.includes(f.home) ? f.home : f.branch_ids.length === 1 ? f.branch_ids[0]! : '';
    let bad = false;
    const no = (k: Parameters<typeof fe.set>[0], m: string) => { fe.set(k, m); bad = true; };
    if (f.name.trim().length < 2) no('name', 'Enter their name — at least 2 letters.');
    if (digits !== 10) no('phone', `Enter all 10 digits of the mobile number, without +91${digits ? ` (you typed ${digits})` : ''}.`);
    if (f.email.trim() && !/^\S+@\S+\.\S+$/.test(f.email.trim())) no('email', 'This doesn’t look like an email. Check it, or leave it empty.');
    if (!ownerRow && f.branch_ids.length === 0) no('branches', 'Pick at least one branch they work at.');
    if (!ownerRow && f.role === 'trainer' && f.branch_ids.length > 0 && !home) no('home', 'Pick the home branch — their trainer ID comes from it.');
    if (!row && !f.email.trim() && (f.temp.length < 8 || /^\d+$/.test(f.temp))) no('temp', 'Without an email, set a temporary password of 8 or more characters, not only numbers.');
    if (f.pay && !(parseRupees(f.pay) >= 0)) no('pay', 'Enter the pay in rupees, like 15000.');
    if (f.pt && !(Number(f.pt) >= 0 && Number(f.pt) <= 100)) no('pt', 'Enter a percent from 0 to 100.');
    if (bad) return;
    setBusy(true);
    let id = row?.id;
    if (!row) {
      const res = await invokeFn<{ staff_id: string }>('admin', 'staff-invite', {
        gym_id: gymId, name: f.name.trim(), phone: f.phone, email: f.email.trim() || undefined, role: f.role, permissions: f.permissions, branch_ids: f.branch_ids,
        home_branch_id: home || undefined, temp_password: f.email.trim() ? undefined : f.temp,
      });
      if (!res.ok) {
        setBusy(false);
        const field = ({ email_exists: 'email', phone_exists: 'phone', weak_password: 'temp' } as const)[res.error as 'email_exists'];
        if (field) return fe.set(field, res.error === 'email_exists' ? 'Another account already uses this email. Use a different one, or leave it empty and set a password.' : res.error === 'phone_exists' ? 'Someone on your team already has this number. Check it, or edit their existing record.' : authErrorCopy(res.error));
        if (isUpgradeCode(res.error)) return setErr(res.error);
        return setErr(res.error === 'offline' ? portalActionError('offline', 'Adding staff') : authErrorCopy(res.error));
      }
      id = res.staff_id;
    }
    const p: Record<string, unknown> = { shift: f.shift.trim() || null, certifications: f.certifications.trim() || null };
    if (row) Object.assign(p, { name: f.name.trim(), phone: f.phone, email: f.email.trim() || null });
    if (row && !ownerRow) Object.assign(p, { role: f.role, branch_ids: f.branch_ids, permissions: f.permissions, ...(home ? { home_branch_id: home } : {}) });
    if (isOwner) Object.assign(p, { pay_type: f.pay_type || null, pay_amount_paise: f.pay ? parseRupees(f.pay) : null, pt_commission_pct: f.pt ? Number(f.pt) : null });
    const r = await callRpc('admin', 'update_staff', { p_staff: id, p });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      if (!fe.fromServer(r.error)) setErr(portalActionError(r.error, 'This change'));
      return;
    }
    onSaved(id!, !row);
  }

  return (
    <Modal open onClose={onClose} title={row ? `Edit ${row.name}` : 'Add staff'} wide>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Input label="Name" name="name" value={f.name} error={fe.errors.name} onChange={(e) => { set('name', e.target.value); fe.set('name', undefined); }} />
        <Input label="Mobile number" name="phone" inputMode="numeric" value={f.phone} error={fe.errors.phone} onChange={(e) => { set('phone', e.target.value); fe.set('phone', undefined); }} hint="They sign in with this" />
        <Input label="Email (optional)" name="email" type="email" value={f.email} error={fe.errors.email} onChange={(e) => { set('email', e.target.value); fe.set('email', undefined); }} hint={row ? undefined : 'With an email they get a link to set a password'} />
        {!row && !f.email.trim() && <Input label="Temporary password" name="temp_password" value={f.temp} error={fe.errors.temp} onChange={(e) => { set('temp', e.target.value); fe.set('temp', undefined); }} hint="Shown once; they change it on first sign-in" autoComplete="off" />}
        {!ownerRow && (
          <Select label="Role" value={f.role} onChange={(e) => { const role = e.target.value as Exclude<StaffRole, 'owner'>; setF((x) => ({ ...x, role, permissions: ROLE_DEFAULT_PERMS[role] })); }}
            options={roles.map((r) => ({ value: r, label: ROLE[r] }))} />
        )}
        <Input label="Shift" value={f.shift} onChange={(e) => set('shift', e.target.value)} placeholder="6 am – 2 pm" />
        {!ownerRow && branches.length > 0 && (
          <div className="sm:col-span-2"><div className="mb-1 text-[13px] font-semibold text-mut">Branches</div>
            <ChipGroup multi ariaLabel="Branches" value={f.branch_ids} onChange={(v) => set('branch_ids', v)} options={branches.map((b) => ({ value: b.id, label: b.name }))} />
            {fe.errors.branches && <p role="alert" className="mt-1 text-xs font-semibold text-red">{fe.errors.branches}</p>}</div>
        )}
        {!ownerRow && f.role === 'trainer' && f.branch_ids.length > 1 && (
          <Select label="Home branch" value={f.branch_ids.includes(f.home) ? f.home : ''} onChange={(e) => { set('home', e.target.value); fe.set('home', undefined); }} error={fe.errors.home}
            hint="Their trainer ID comes from this branch"
            options={[{ value: '', label: 'Pick a branch' }, ...branches.filter((b) => f.branch_ids.includes(b.id)).map((b) => ({ value: b.id, label: b.name }))]} />
        )}
        {isOwner && (
          <>
            <Select label="Pay type" value={f.pay_type} onChange={(e) => set('pay_type', e.target.value)} options={[{ value: '', label: '—' }, ...Object.entries(PAY).map(([value, label]) => ({ value, label }))]} />
            <Input label="Pay amount in ₹" name="pay" inputMode="decimal" value={f.pay} error={fe.errors.pay} onChange={(e) => { set('pay', e.target.value); fe.set('pay', undefined); }} />
            {f.role === 'trainer' && <Input label="PT commission %" name="pt" inputMode="decimal" value={f.pt} error={fe.errors.pt} onChange={(e) => { set('pt', e.target.value); fe.set('pt', undefined); }} />}
          </>
        )}
        <Input label="Certifications" value={f.certifications} onChange={(e) => set('certifications', e.target.value)} placeholder="ACE CPT, First aid" />
        {!ownerRow && (
          <div className="sm:col-span-2"><div className="mb-1 text-[13px] font-semibold text-mut">Can do</div>
            <ChipGroup multi ariaLabel="Permissions" value={f.permissions} onChange={(v) => set('permissions', v)}
              options={PERM_KEYS.filter((k) => k !== 'settings').map((k) => ({ value: k, label: PERM_LABEL[k] }))} /></div>
        )}
        {err && (isUpgradeCode(err) ? <div className="sm:col-span-2"><UpgradePrompt code={err} isAdmin={isOwner} /></div> : <p role="alert" className="text-sm font-semibold text-red sm:col-span-2">{err}</p>)}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="line" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : row ? 'Save' : 'Add staff'}</Button>
        </div>
      </form>
    </Modal>
  );
}
