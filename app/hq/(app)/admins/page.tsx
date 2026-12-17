'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/portal/Page';
import { Card } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { useToast } from '@/components/ui/Toast';
import { useHq } from '@/components/hq/HqAuthGate';
import { Gated, HqLoaded, StatusPill, when } from '@/components/hq/ui';
import { hqErrorCopy } from '@/lib/hq/copy';
import { HQ_ROLES, HQ_ROLE_LABEL, type HqRole } from '@/lib/hq/perms';
import { hqFn, hqRpc, useHqRpc } from '@/lib/hq/rpc';

type Admin = { user_id: string; name: string; email: string; role: HqRole; status: string; is_first: boolean; last_sign_in_at: string | null; two_step: boolean };
const ROLE_OPTS = HQ_ROLES.map((r) => ({ value: r, label: HQ_ROLE_LABEL[r] }));

/** HQ admins (§2.7): super admins invite, change roles, disable. The first super admin can't be demoted or disabled. */
export default function AdminsPage() {
  const toast = useToast();
  const { me } = useHq();
  const q = useHqRpc<Admin[]>('hq_admins_list');
  const [inv, setInv] = useState<{ name: string; email: string; role: HqRole } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function call(fn: string, args: Record<string, unknown>, done: string) {
    setErr(null);
    const r = await hqRpc(fn, args);
    if (!r.ok) { setErr(r.error); return; }
    toast({ text: done });
    q.reload();
  }
  async function invite(e: React.FormEvent) {
    e.preventDefault();
    if (!inv) return;
    setBusy(true);
    setErr(null);
    const r = await hqFn('hq-invite-admin', inv);
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    toast({ text: `Invite sent to ${inv.email}` });
    setInv(null);
    q.reload();
  }

  return (
    <>
      <PageHeader eyebrow="GymPulse HQ" title="HQ admins" actions={<Gated perm="admins" onClick={() => { setErr(null); setInv({ name: '', email: '', role: 'support' }); }}>Invite admin</Gated>} />
      {err && !inv && <p role="alert" className="m-0 font-semibold text-red">{hqErrorCopy(err)}</p>}
      <HqLoaded q={q}>{(rows) => (
        <Card>
          <ul aria-label="HQ admins" className="m-0 list-none divide-y divide-sep p-0 text-sm">
            {rows.map((a) => (
              <li key={a.user_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><b>{a.name}</b>{a.is_first ? ' · first super admin' : ''}{a.email === me.email ? ' · you' : ''}
                  <div className="text-xs text-mut">{a.email} · two-step {a.two_step ? 'set up' : 'not yet'} · last sign-in {when(a.last_sign_in_at)}</div></span>
                <span className="flex flex-wrap items-center gap-2">
                  <StatusPill s={a.status} />
                  <Select aria-label={`Role for ${a.name}`} value={a.role} disabled={a.is_first} options={ROLE_OPTS}
                    onChange={(e) => void call('hq_set_admin_role', { p_user: a.user_id, p_role: e.target.value }, 'Role changed')} />
                  {a.status === 'disabled'
                    ? <Gated perm="admins" size="sm" variant="soft" onClick={() => void call('hq_set_admin_status', { p_user: a.user_id, p_status: 'active' }, 'Admin enabled')}>Enable</Gated>
                    : <Gated perm="admins" size="sm" variant="line" disabled={a.is_first || a.email === me.email}
                        onClick={() => { if (confirm(`Disable ${a.name}? They are signed out at once.`)) void call('hq_set_admin_status', { p_user: a.user_id, p_status: 'disabled' }, 'Admin disabled'); }}>Disable</Gated>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}</HqLoaded>
      <Modal open={!!inv} onClose={() => setInv(null)} title="Invite HQ admin">
        {inv && (
          <form onSubmit={invite} className="space-y-3">
            <Input label="Name" required value={inv.name} onChange={(e) => setInv({ ...inv, name: e.target.value })} />
            <Input label="Email" type="email" required value={inv.email} onChange={(e) => setInv({ ...inv, email: e.target.value })} />
            <Select label="Role" value={inv.role} onChange={(e) => setInv({ ...inv, role: e.target.value as HqRole })} options={ROLE_OPTS} />
            <p className="m-0 text-xs text-mut">They set a password from the email, then must set up two-step sign-in.</p>
            {err && <p role="alert" className="m-0 text-sm font-semibold text-red">{hqErrorCopy(err)}</p>}
            <Gated perm="admins" type="submit" disabled={busy}>Send invite</Gated>
          </form>
        )}
      </Modal>
    </>
  );
}
