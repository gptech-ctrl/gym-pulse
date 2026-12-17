'use client';

import { useState } from 'react';
import { MemberCodes } from '@/components/portal/codes/MemberCodes';
import { Loaded } from '@/components/portal/Page';
import { usePortalRpc } from '@/components/portal/PortalContext';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Segmented } from '@/components/ui/Segmented';
import { Tag } from '@/components/ui/Tag';
import { useToast } from '@/components/ui/Toast';
import { authErrorCopy } from '@/lib/auth/copy';
import { invokeFn } from '@/lib/auth/supabase-backend';
import { timeAgo } from '@/lib/portal/labels';
import { doneText } from '@/components/ui/States';
import { ListSkeleton, portalActionError } from '@/components/portal/states';
import type { StaffUser } from './types';

const ROLE: Record<string, string> = { owner: 'Gym admin', manager: 'Manager', front_desk: 'Front desk', trainer: 'Trainer', housekeeping: 'Housekeeping' };

export function UsersTab({ gymId }: { gymId: string }) {
  const [kind, setKind] = useState<'staff' | 'members'>('staff');
  return (
    <>
      <Segmented ariaLabel="Users" className="max-w-[320px]" value={kind} onChange={setKind} options={[{ value: 'staff', label: 'Staff' }, { value: 'members', label: 'Members' }]} />
      {kind === 'staff' ? <StaffUsers gymId={gymId} /> : <MemberCodes title="Member app access" />}
    </>
  );
}

function StaffUsers({ gymId }: { gymId: string }) {
  const q = usePortalRpc<{ rows: StaffUser[] }>('portal_users', { p_kind: 'staff' });
  const toast = useToast();
  const act = async (s: StaffUser, action: 'email' | 'signout_all') => {
    if (action === 'signout_all' && !confirm(`Sign ${s.name} out on every device?`)) return;
    const r = await invokeFn('admin', 'staff-reset', { gym_id: gymId, staff_id: s.id, action });
    toast({ text: r.ok
      ? (action === 'email' ? doneText(`Login link sent to ${s.email}.`, 'They open it to set a new password.') : doneText(`${s.name} signed out everywhere.`, 'They sign in again with their password.'))
      : r.error === 'offline' ? portalActionError('offline', 'This') : authErrorCopy(r.error) });
  };
  return (
    <Loaded q={q} skeleton={<ListSkeleton rows={4} />} home="/admin/"
      offlineNote="This list is from that time. Sending login links and signing people out need a connection.">{(d) => (
      <Card className="space-y-1">
        <SectionLabel>Staff accounts</SectionLabel>
        <ul aria-label="Staff accounts" className="m-0 list-none divide-y divide-sep p-0">
          {d.rows.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span>
                <b>{s.name}</b> · {ROLE[s.role] ?? s.role} <Tag tone={s.status === 'active' ? 'green' : s.status === 'invited' ? 'sky' : 'grey'}>{s.status}</Tag>
                <span className="block text-xs text-mut">Signs in with {s.sign_in === 'email' ? s.email : s.phone}{s.last_sign_in ? ` · last seen ${timeAgo(s.last_sign_in)}` : ' · never signed in'}</span>
              </span>
              {s.has_account && s.role !== 'owner' && (
                <span className="flex gap-2">
                  {s.email && <Button size="sm" variant="line" onClick={() => act(s, 'email')}>Send login link</Button>}
                  <Button size="sm" variant="ghost" onClick={() => act(s, 'signout_all')}>Sign out devices</Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </Card>
    )}</Loaded>
  );
}
