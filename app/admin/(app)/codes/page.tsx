'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BranchChips, Loaded, PageGate, PageHeader } from '@/components/portal/Page';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { isDeskRole } from '@/lib/portal/perms';
import { NewCode } from '@/components/portal/codes/NewCode';
import { MemberCodes } from '@/components/portal/codes/MemberCodes';
import type { CodesData, Role } from '@/components/portal/codes/types';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { Segmented } from '@/components/ui/Segmented';
import { Tag } from '@/components/ui/Tag';
import { useToast } from '@/components/ui/Toast';
import { callRpc } from '@/lib/data/rpc';
import { doneText } from '@/components/ui/States';
import { CardsSkeleton, portalActionError } from '@/components/portal/states';
import { activityLabel, timeAgo } from '@/lib/portal/labels';
import { branchArg } from '@/lib/portal/scope';

const ordinal = (n: number) => `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;

/**
 * App codes: sign-in alerts, code requests, give / reset a member's code, rules and the log.
 * States that can't happen here:
 * - Empty (whole page): the member search and the rules are always there; each list explains itself when empty.
 * - Offline queueing: codes are secrets made by the server and shown once, so nothing is saved for later.
 * No results lives in the member search (Give or reset a code).
 */
export default function CodesPage() {
  return <PageGate perm="codes"><Codes /></PageGate>;
}

function Codes() {
  const { branch } = usePortal();
  const q = usePortalRpc<CodesData>('portal_codes', { p_branch: branchArg(branch) });
  return (
    <>
      <PageHeader eyebrow="Members" title="App codes" />
      <BranchChips />
      <Loaded q={q} skeleton={<CardsSkeleton cards={2} lines={4} />} home="/admin/"
        offlineNote="Requests and alerts are from that time. Giving or resetting a code needs a connection — codes are made by the server.">
        {(d) => <Body d={d} reload={q.reload} />}
      </Loaded>
    </>
  );
}

function Body({ d, reload }: { d: CodesData; reload: () => void }) {
  const { session } = usePortal();
  const toast = useToast();
  // Codes generated on this screen, keyed by request / alert / member id. Shown once, never stored.
  const [shown, setShown] = useState<Record<string, string>>({});
  const run = async (fn: string, args: Record<string, unknown>, done?: React.ReactNode) => {
    const r = await callRpc<string>('admin', fn, args);
    if (!r.ok) { if (r.error !== 'signed_out') toast({ text: portalActionError(r.error, 'This change') }); return null; }
    if (done) toast({ text: done });
    reload();
    return r.data;
  };
  const keep = (key: string, code: string | null) => code && setShown((s) => ({ ...s, [key]: code }));
  // A reset closes its alert, so its new code is listed here rather than on the card.
  const [resets, setResets] = useState<{ id: string; name: string; phone: string; code: string }[]>([]);

  return (
    <>
      {resets.map((r) => <NewCode key={r.id} code={r.code} name={r.name} phone={r.phone} />)}
      {d.alerts.map((a) => (
        <Card key={a.id} className="space-y-2 border-2 border-ora">
          <div className="text-sm font-bold text-ora">Sign-in alert · {timeAgo(a.created_at)}</div>
          <div><b>{ordinal(a.devices + 1)} phone tried for {a.name}</b> <span className="text-sm text-mut">· {a.no} · {a.device_label ?? 'Unknown phone'}</span></div>
          <p className="m-0 text-sm text-mut">If {a.name.split(' ')[0]} has a new phone, allow it. If not, reset the code so only the right person can sign in.</p>
          <div className="flex flex-wrap gap-2">
            {isDeskRole(session.role) && <Button size="sm" variant="line" onClick={() => run('decide_approval', { p_id: a.id, p_approve: true, p_note: "It's fine" }, doneText('Phone allowed.', `${a.name.split(' ')[0]} can use it now.`))}>It&apos;s fine</Button>}
            <Button size="sm" variant="red" onClick={async () => {
              const code = await run('device_alert_reset', { p_approval: a.id }, doneText('Code reset — phones signed out.', 'Share the new code below with the member.'));
              if (code) setResets((r) => [{ id: a.id, name: a.name, phone: a.phone, code }, ...r]);
            }}>Reset code</Button>
          </div>
        </Card>
      ))}
    
      <Card className="space-y-3">
        <SectionLabel>Requests</SectionLabel>
        {d.requests.length === 0 && <p className="text-sm text-mut">No code requests right now. When a member taps “Ask the gym for a code” in the app, it shows here. To give one yourself, search below.</p>}
        <ul aria-label="Code requests" className="m-0 list-none divide-y divide-sep p-0">
          {d.requests.map((r) => (
            <li key={r.id} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span><b>{r.name ?? r.phone}</b> <span className="text-sm text-mut">· {r.no ?? 'not a member yet'} · {r.phone} · {timeAgo(r.created_at)}</span></span>
                <Tag tone={r.status === 'open' ? 'orange' : r.status === 'verified' ? 'sky' : 'green'}>{r.status === 'open' ? 'New' : r.status === 'verified' ? 'Verified' : 'Code given'}</Tag>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {r.status === 'open' && <>
                  <a className={buttonClass('line', 'sm')} href={`tel:${r.phone}`}>Call</a>
                  <Button size="sm" variant="line" onClick={() => run('code_request_handle', { p_request: r.id, p_action: 'verified' }, doneText('Marked verified.', 'Now generate their code.'))}>Verified by call</Button>
                  <Button size="sm" variant="ghost" onClick={() => run('code_request_handle', { p_request: r.id, p_action: 'rejected' }, doneText('Request turned down.', 'They can ask again from the app.'))}>Reject</Button>
                </>}
                {r.status === 'verified' && (r.member_id
                  ? <Button size="sm" onClick={async () => keep(r.id, await run('issue_member_code', { p_member: r.member_id }))}>Generate code</Button>
                  : <Link className={buttonClass('primary', 'sm')} href="/admin/members/?add=1">Add as member</Link>)}
                {r.status === 'issued' && !shown[r.id] && <Button size="sm" variant="line" onClick={() => run('code_request_handle', { p_request: r.id, p_action: 'sent' }, doneText('Marked as sent.', 'The member can sign in with the code.'))}>Mark sent</Button>}
              </div>
              {shown[r.id] && (
                <NewCode code={shown[r.id]!} name={r.name ?? 'Member'} phone={r.phone}>
                  <Button size="sm" variant="line" onClick={async () => { await run('code_request_handle', { p_request: r.id, p_action: 'sent' }, doneText('Marked as sent.', 'The member can sign in with the code.')); setShown(({ [r.id]: _, ...s }) => s); }}>Mark sent</Button>
                </NewCode>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <MemberCodes />

      <div className="grid gap-4 lg:grid-cols-2">
        <Rules d={d} reload={reload} />
        <Card className="space-y-2">
          <SectionLabel>Code log</SectionLabel>
          {d.log.length ? (
            <ul className="m-0 list-none divide-y divide-sep p-0 text-sm">
              {d.log.map((l, i) => (
                <li key={i} className="py-2"><b>{l.who ?? 'System'}</b> {activityLabel(l.action)}{l.member ? ` · ${l.member}` : ''}{l.last2 ? ` (••••${l.last2})` : ''}
                  <div className="text-xs text-mut">{timeAgo(l.at)}</div></li>
              ))}
            </ul>
          ) : <p className="text-sm text-mut">Codes given, reset and used show here.</p>}
        </Card>
      </div>
    </>
  );
}

const ROLES: { value: Role; label: string }[] = [{ value: 'manager', label: 'Managers' }, { value: 'front_desk', label: 'Front desk' }, { value: 'trainer', label: 'Trainers' }];

function Rules({ d, reload }: { d: CodesData; reload: () => void }) {
  const toast = useToast();
  const save = async (p: Record<string, unknown>) => {
    const r = await callRpc('admin', 'set_code_rules', { p });
    if (!r.ok && r.error === 'signed_out') return;
    toast({ text: r.ok ? doneText('Saved.', 'New codes follow this rule; codes already given keep working.') : portalActionError(r.error, 'This rule') });
    reload();
  };
  return (
    <Card className="space-y-3">
      <SectionLabel>Rules</SectionLabel>
      <div>
        <div className="mb-1 text-[13px] font-semibold text-mut">Phones per code</div>
        {d.can_edit_rules ? (
          <Segmented ariaLabel="Phones per code" className="max-w-[240px]" value={String(d.rules.devices_per_code) as '1' | '2' | '3'}
            onChange={(v) => save({ devices_per_code: Number(v) })} options={[{ value: '1', label: '1' }, { value: '2', label: '2' }, { value: '3', label: '3' }]} />
        ) : <b>{d.rules.devices_per_code}</b>}
      </div>
      <div>
        <div className="mb-1 text-[13px] font-semibold text-mut">Who can give codes (gym admins always can)</div>
        {d.can_edit_rules ? (
          <ChipGroup multi ariaLabel="Who can give codes" value={d.rules.code_givers} onChange={(v) => save({ code_givers: v })} options={ROLES} />
        ) : <span className="text-sm">{d.rules.code_givers.map((r) => ROLES.find((x) => x.value === r)?.label).join(', ') || 'Gym admins only'}</span>}
      </div>
    </Card>
  );
}
