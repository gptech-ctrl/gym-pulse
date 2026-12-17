'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/auth/AuthGate';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { DateInput, Input, Select, Textarea } from '@/components/ui/Field';
import { SwitchRow } from '@/components/ui/Switch';
import { Tag } from '@/components/ui/Tag';
import { ErrorState, Skeleton, doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { InstallRow } from '@/components/shell/InstallRow';
import { PushSwitch } from '@/components/shell/PushSwitch';
import { ThemeSwitch } from '@/components/shell/ThemeSwitch';
import { Loaded } from '@/components/portal/Page';
import { trainerCall, useTrainerRpc } from '@/components/trainer/data';
import { signOutAndLeave } from '@/lib/auth/session';
import { errorCopy } from '@/lib/data/copy';
import { dayLabel } from '@/lib/dates';
import type { ThemePref } from '@/lib/types';
import { PtHours } from './PtHours';

type Leave = { id: string; from: string; to: string; reason: string | null; cover: string | null; status: 'open' | 'approved' | 'rejected'; note: string | null };
type Me = { id: string; name: string; staff_no: string | null; phone: string | null; email: string | null; role: string; certifications: string | null; specialities: string | null;
  languages: string | null; bio: string | null; taking_clients: boolean; notify: Record<string, boolean>; branches: string[];
  covers: { id: string; name: string }[]; leaves: Leave[] };

const NOTIFY = [
  { key: 'approvals', label: 'Leave and requests', note: 'When a request is decided' },
  { key: 'events', label: 'Events', note: 'New registrations' },
  { key: 'members', label: 'My members', note: 'New member assigned, plan ending' },
];
const LEAVE_COPY: Record<string, string> = {
  bad_dates: 'Pick dates from today on (up to 60 days), with the end on or after the start.',
  bad_cover: 'Pick a trainer from this gym to cover.',
  already_requested: 'You already asked for leave on some of these days.',
};
const LEAVE_FIELD: Record<string, 'from' | 'to' | 'cover'> = { bad_dates: 'from', already_requested: 'from', bad_cover: 'cover' };
const RETRY = ['offline', 'server', 'timeout'];
const offlineWhy = (what: string) => `${errorCopy('offline')} ${what} What you typed stays here.`;

const STATUS: Record<Leave['status'], { label: string; tone: 'orange' | 'green' | 'red' }> = {
  open: { label: 'Waiting', tone: 'orange' }, approved: { label: 'Approved', tone: 'green' }, rejected: { label: 'Not approved', tone: 'red' },
};
const roleLabel = (r: string) => ({ owner: 'Gym admin', manager: 'Manager', front_desk: 'Front desk', trainer: 'Trainer', housekeeping: 'Housekeeping' } as Record<string, string>)[r] ?? r;

function ShownToMembers({ me }: { me: Me }) {
  const toast = useToast();
  const [f, setF] = useState({ certifications: me.certifications ?? '', specialities: me.specialities ?? '', languages: me.languages ?? '', bio: me.bio ?? '' });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <Card className="space-y-3">
      <SectionLabel>Shown to members</SectionLabel>
      <Input label="Certifications" value={f.certifications} maxLength={200} onChange={set('certifications')} placeholder="e.g. ACE CPT, CPR" />
      <Input label="Specialities" value={f.specialities} maxLength={200} onChange={set('specialities')} placeholder="e.g. Fat loss, women's strength" />
      <Input label="Languages" value={f.languages} maxLength={100} onChange={set('languages')} placeholder="e.g. Malayalam, English" />
      <Textarea label="About me" value={f.bio} maxLength={400} onChange={set('bio')} />
      <Button block disabled={busy} onClick={async () => {
        setBusy(true);
        const r = await trainerCall('update_my_staff_profile', { p: f });
        setBusy(false);
        if (r.ok) toast({ text: doneText('Saved.', 'Members see this on your trainer card.') });
        else if (r.error !== 'signed_out') toast({ text: r.error === 'offline' ? offlineWhy("Profile changes aren't saved to send later.") : errorCopy(r.error) }, 6000);
      }}>Save</Button>
    </Card>
  );
}

function LeaveCard({ me, reload }: { me: Me; reload: () => void }) {
  const toast = useToast();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const [cover, setCover] = useState('');
  const [err, setErr] = useState<{ code: string; field?: string; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // Not queued offline: the dates and cover have to be checked against the rota when the request is made.
  async function send() {
    setErr(null);
    if (to && to < from) return setErr({ code: 'bad_dates', field: 'to', msg: 'The end date must be on or after the start date.' });
    setBusy(true);
    const r = await trainerCall('request_leave', { p_from: from || null, p_to: to || from || null, p_reason: reason, p_cover: cover || null });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      setErr({ code: r.error, field: LEAVE_FIELD[r.error], msg: r.error === 'offline' ? offlineWhy("Leave requests aren't saved to send later, because the dates and cover are checked against the rota.") : LEAVE_COPY[r.error] ?? errorCopy(r.error) });
      return;
    }
    setFrom(''); setTo(''); setReason(''); setCover('');
    toast({ text: doneText('Leave request sent.', 'The gym admin decides; you’ll get a notification and it shows below.') });
    reload();
  }
  const at = (f: string) => (err?.field === f ? err.msg : undefined);
  return (
    <Card className="space-y-3">
      <SectionLabel>Request leave</SectionLabel>
      <div className="grid grid-cols-2 gap-2">
        <DateInput label="From" value={from} onChange={(e) => setFrom(e.target.value)} error={at('from')} />
        <DateInput label="To" value={to} onChange={(e) => setTo(e.target.value)} error={at('to')} hint="Leave empty for one day." />
      </div>
      <Input label="Reason" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
      {me.covers.length > 0 && (
        <Select label="Cover trainer" value={cover} onChange={(e) => setCover(e.target.value)} options={[{ value: '', label: 'No cover' }, ...me.covers.map((c) => ({ value: c.id, label: c.name }))]} error={at('cover')} />
      )}
      {err && !err.field && <ErrorState message={err.msg} onRetry={RETRY.includes(err.code) ? () => void send() : undefined} />}
      {!from && <p className="m-0 text-xs text-mut">Pick the first day of leave to send a request.</p>}
      <Button block disabled={busy || !from} onClick={send}>{busy ? 'Sending…' : 'Send request'}</Button>
      {me.leaves.length > 0 && (
        <ul aria-label="My leave" className="m-0 list-none divide-y divide-sep p-0 text-sm">
          {me.leaves.map((l) => (
            <li key={l.id} className="flex items-center gap-2 py-2">
              <span className="min-w-0 grow">{dayLabel(l.from)} – {dayLabel(l.to)}{l.cover ? ` · cover ${l.cover}` : ''}{l.reason ? <span className="block text-xs text-mut">{l.reason}</span> : null}</span>
              <Tag tone={STATUS[l.status].tone}>{STATUS[l.status].label}</Tag>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const skeleton = (
  <div className="space-y-4">
    <Card className="flex items-center gap-3"><Skeleton className="size-12 rounded-full" /><div className="grow space-y-1.5"><Skeleton className="h-4 w-40" /><Skeleton className="h-3 w-52" /></div></Card>
    <Skeleton className="h-56" />
    <Skeleton className="h-40" />
    <Skeleton className="h-44" />
  </div>
);

/**
 * Trainer Profile (§12): shown to members, taking clients, notify me, leave, earnings (soon), theme, install, sign out.
 *
 * States that can't happen here:
 * - Empty: the profile always has the person's own details; empty sub-lists (no leave, no PT hours) say so inline.
 * - No results: no search here.
 * - Offline queueing: profile edits, switches, leave and PT hours are NOT queued (each says why when it fails); the
 *   typed values stay in the form.
 * Built: loading (profile-shaped skeleton), slow, error, offline (profile stays), per-field errors (leave dates/cover,
 * PT hours rows), action errors with Try again, success toasts with what happens next, permission denied, session
 * expired (shell).
 */
export function TrainerProfile({ themeDefault }: { themeDefault: ThemePref }) {
  const q = useTrainerRpc<Me>('trainer_profile');
  const { app, refresh } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [over, setOver] = useState<{ taking?: boolean; notify: Record<string, boolean> }>({ notify: {} });
  const save = async (p: Record<string, unknown>) => {
    const r = await trainerCall('update_my_staff_profile', { p });
    if (!r.ok && r.error !== 'signed_out') {
      toast({ text: r.error === 'offline' ? `${errorCopy('offline')} Switches aren't saved to send later, so it was put back. Change it again when you're online.` : errorCopy(r.error) }, 6000);
    }
    return r.ok;
  };
  return (
    <div className="space-y-4">
      <h1 className="bc text-[40px] leading-none uppercase">Profile</h1>
      <Loaded q={q} skeleton={skeleton} home="/t/" offlineNote="Theme and install still work; saving profile changes needs a connection.">{(me) => {
        const trainer = me.role === 'trainer';
        const taking = over.taking ?? me.taking_clients;
        const notifyOn = (k: string) => over.notify[k] ?? me.notify[k] ?? true;
        return (
          <>
            <Card className="flex items-center gap-3">
              <Avatar name={me.name} />
              <div className="min-w-0">
                <div className="truncate font-bold">{me.name}</div>
                {me.staff_no && <div className="text-sm font-semibold">{me.staff_no}</div>}
                <div className="truncate text-sm text-mut">{roleLabel(me.role)} · {me.branches.join(', ')}</div>
              </div>
            </Card>
            {trainer && <ShownToMembers me={me} />}
            <Card pad={false}>
              {trainer && <SwitchRow label="Taking new PT clients" note="Members can pick you as their trainer" checked={taking} onChange={async (v) => {
                setOver((o) => ({ ...o, taking: v }));
                if (!(await save({ taking_clients: v }))) setOver((o) => ({ ...o, taking: !v }));
              }} />}
              <div className="px-4 pt-3"><SectionLabel>Notify me</SectionLabel></div>
              <PushSwitch app="trainer" note="Alerts on this phone. The switches below pick which ones." />
              {NOTIFY.map((x) => (
                <SwitchRow key={x.key} label={x.label} note={x.note} checked={notifyOn(x.key)} onChange={async (v) => {
                  setOver((o) => ({ ...o, notify: { ...o.notify, [x.key]: v } }));
                  if (!(await save({ notify: { [x.key]: v } }))) setOver((o) => ({ ...o, notify: { ...o.notify, [x.key]: !v } }));
                }} />
              ))}
            </Card>
            {trainer && <PtHours />}
            <LeaveCard me={me} reload={q.reload} />
            {trainer && (
              <Card className="space-y-1">
                <SectionLabel>Earnings</SectionLabel>
                <div className="font-bold">Coming soon</div>
                <p className="m-0 text-sm text-mut">Your PT sessions and payouts will show here.</p>
              </Card>
            )}
          </>
        );
      }}</Loaded>
      <Card className="space-y-3">
        <div className="text-sm font-bold">Theme</div>
        <ThemeSwitch app="trainer" gymDefault={themeDefault} onChange={(v) => void save({ theme: v })} />
      </Card>
      <Card pad={false}><InstallRow /></Card>
      <Button block variant="line" onClick={() => void signOutAndLeave(app)}>Sign out</Button>
    </div>
  );
}
