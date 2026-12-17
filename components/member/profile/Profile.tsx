'use client';

import Link from 'next/link';
import { withBase } from '@/lib/base-path';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/auth/AuthGate';
import { Loaded } from '@/components/portal/Page';
import { memberCall, useMemberRpc } from '@/components/member/data';
import { OUTBOX_EVENT, pendingWrites, sendOrQueue } from '@/components/member/outbox';
import { bigTitle } from '@/components/member/MemberHeader';
import { CONDITIONS, GOALS, NOTIFY, type Profile as P } from '@/components/member/types';
import { InstallRow } from '@/components/shell/InstallRow';
import { PushSwitch } from '@/components/shell/PushSwitch';
import { ThemeSwitch } from '@/components/shell/ThemeSwitch';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { Input, Select } from '@/components/ui/Field';
import { Skeleton, doneText } from '@/components/ui/States';
import { SwitchRow } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { getDeviceId } from '@/lib/auth/device';
import { signOutAndLeave } from '@/lib/auth/session';
import { errorCopy, fieldOf } from '@/lib/data/copy';
import { formatDay } from '@/lib/dates';
import type { ThemePref } from '@/lib/types';

/**
 * Member Profile: details, notifications, theme, signed-in phones, sign out.
 * States built: loading (header card, details form and switches skeleton), error (LoadError + retry), offline (last
 * copy; notification switches and theme are queued on this phone; saving details and removing a phone say why they
 * need a connection), slow (Loaded), validation (name, email, birth date and height under each field; server codes
 * mapped with fieldOf; typed values kept), success (toasts with what happens next), session expired (shell; typed
 * details restored after sign-in).
 * Can't happen here:
 * - Empty: a profile always has your name, number and this phone.
 * - No results: there's no search.
 * - Permission denied: a member can always read and edit their own profile.
 */
export function Profile({ themeDefault }: { themeDefault: ThemePref }) {
  const q = useMemberRpc<P>('member_profile');
  return (
    <div className="space-y-3">
      <h1 className={bigTitle}>Profile</h1>
      <Loaded q={q} home="/m/" offlineNote="Notification switches and theme still change here and sync later. Saving your details and removing a phone need a connection."
        skeleton={<><Skeleton className="h-20 rounded-[22px]" /><Skeleton className="h-96 rounded-[22px]" /><Skeleton className="h-16 rounded-[22px]" /><Skeleton className="h-56 rounded-[22px]" /></>}>{(p) => <Body p={p} themeDefault={themeDefault} reload={q.reload} />}</Loaded>
    </div>
  );
}

function Body({ p, themeDefault, reload }: { p: P; themeDefault: ThemePref; reload: () => void }) {
  // Switches and theme are small last-write-wins settings, so they wait on this phone when offline.
  const save = (key: string, patch: Record<string, unknown>) => sendOrQueue(`profile:${key}`, 'update_my_profile', { p: patch });
  return (
    <>
      <Card className="flex items-center gap-3">
        <Avatar name={p.name} />
        <div className="min-w-0 grow"><b className="block truncate">{p.name}</b><span className="text-xs text-mut">{p.no} · {p.phone}</span></div>
        <Link href="/m/membership/" className="text-sm font-bold text-vio">Membership ›</Link>
      </Card>
      <Details p={p} onSaved={reload} />
      <Card>
        <SectionLabel>Trainer</SectionLabel>
        <p className="m-0 text-sm">{p.trainer ? <><b>{p.trainer.name}</b>{p.trainer.staff_no ? ` · ${p.trainer.staff_no}` : ''}</> : 'No personal trainer. The floor trainer helps you — ask the desk about PT.'}</p>
      </Card>
      <Notify p={p} save={save} />
      <Card className="space-y-3">
        <SectionLabel>App</SectionLabel>
        <Select label="Language" value="en" onChange={() => {}} options={[{ value: 'en', label: 'English' }]} hint="Malayalam is coming soon." />
        <div>
          <div className="mb-1.5 text-[13px] font-semibold text-mut">Theme</div>
          <ThemeSwitch app="member" gymDefault={p.theme ?? themeDefault} onChange={(v) => void save('theme', { theme: v })} />
        </div>
      </Card>
      <Card pad={false} className="divide-y divide-line">
        <Row href="/m/inbox/" label="Inbox" />
        <Row href="/m/events/" label="Events" />
        <Row href="/m/feedback/" label="Feedback & report an issue" />
        <InstallRow />
      </Card>
      <Devices p={p} onChange={reload} />
      <SignOut />
    </>
  );
}

function Row({ href, label }: { href: string; label: string }) {
  return <Link href={href} className="flex min-h-14 items-center px-4 font-bold no-underline"><span className="grow">{label}</span><span aria-hidden className="text-mut">›</span></Link>;
}

function Details({ p, onSaved }: { p: P; onSaved: () => void }) {
  const [f, setF] = useState({
    name: p.name, email: p.email ?? '', dob: p.dob ?? '', emergency_contact: p.emergency_contact ?? '',
    height_cm: p.height_cm?.toString() ?? '', goal: p.goal ?? '', health_notes: p.health_notes,
  });
  const [err, setErr] = useState<string | null>(null);
  const [fe, setFe] = useState<Partial<Record<'name' | 'email' | 'dob' | 'height_cm', string>>>({});
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setF({ ...f, [k]: e.target.value });
    setFe((x) => ({ ...x, [k]: undefined }));
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const h = f.height_cm.trim() ? Number(f.height_cm) : null;
    const today = new Date().toISOString().slice(0, 10);
    const bad = {
      name: f.name.trim().length < 2 ? 'Enter your full name — at least 2 letters.' : undefined,
      email: f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim()) ? 'Check the email — it should look like name@example.com, or leave it empty.' : undefined,
      dob: f.dob && f.dob >= today ? 'Pick your date of birth — it has to be in the past.' : undefined,
      height_cm: h !== null && (Number.isNaN(h) || h < 100 || h > 250) ? 'Height should be between 100 and 250 cm — type it in centimetres, e.g. 170.' : undefined,
    };
    setFe(bad);
    if (Object.values(bad).some(Boolean)) return;
    setBusy(true);
    const r = await memberCall('update_my_profile', { p: {
      name: f.name.trim(), email: f.email.trim(), dob: f.dob || null, emergency_contact: f.emergency_contact.trim() || null,
      height_cm: h, goal: f.goal || null, health_notes: f.health_notes,
    } });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      const field = fieldOf(r.error);
      if (field === 'name') return setFe({ name: errorCopy(r.error) });
      if (field === 'date') return setFe({ dob: errorCopy(r.error) });
      if (field === 'value') return setFe({ height_cm: errorCopy(r.error) });
      return setErr(r.error === 'offline'
        ? 'You’re offline, so your details weren’t saved — they’re kept on this screen. Tap Save details when you’re back online.'
        : errorCopy(r.error));
    }
    setErr(null);
    toast({ text: doneText('Details saved.', 'Your trainer sees your height, goal and health notes when planning your workouts.') });
    onSaved();
  }

  return (
    <Card>
      <form onSubmit={submit} noValidate className="space-y-3">
        <SectionLabel>My details</SectionLabel>
        <Input label="Full name" value={f.name} onChange={set('name')} autoComplete="name" error={fe.name} />
        <Input label="Email" type="email" value={f.email} onChange={set('email')} autoComplete="email" error={fe.email} />
        <Input label="Date of birth" type="date" value={f.dob} onChange={set('dob')} error={fe.dob} />
        <Input label="Emergency contact" value={f.emergency_contact} onChange={set('emergency_contact')} placeholder="Name · phone" maxLength={80} />
        <SectionLabel className="pt-2">Body &amp; health</SectionLabel>
        <Input label="Height (cm)" inputMode="numeric" value={f.height_cm} onChange={set('height_cm')} error={fe.height_cm} />
        <Select label="Goal" value={f.goal} onChange={set('goal')} options={[{ value: '', label: 'Not set' }, ...GOALS.map((g) => ({ value: g.value, label: g.value }))]} />
        <div>
          <div className="mb-1.5 text-[13px] font-semibold text-mut">Health conditions</div>
          <ChipGroup multi ariaLabel="Health conditions" value={f.health_notes} onChange={(v) => setF({ ...f, health_notes: v })} options={CONDITIONS.map((c) => ({ value: c, label: c }))} />
        </div>
        {err && <p role="alert" className="m-0 text-sm font-semibold text-red">{err}</p>}
        <Button type="submit" block disabled={busy}>Save details</Button>
      </form>
    </Card>
  );
}

type Saved = { ok: true; queued: boolean } | { ok: false; error: string };

function Notify({ p, save }: { p: P; save: (key: string, patch: Record<string, unknown>) => Promise<Saved> }) {
  const [n, setN] = useState<Record<string, boolean>>(p.notify);
  const [board, setBoard] = useState(p.on_leaderboard);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  useEffect(() => {
    const on = () => { if (!pendingWrites().some((w) => w.fn === 'update_my_profile')) setNote((x) => (x?.bad ? x : null)); };
    window.addEventListener(OUTBOX_EVENT, on);
    return () => window.removeEventListener(OUTBOX_EVENT, on);
  }, []);
  const after = (r: Saved) => {
    if (r.ok) setNote(r.queued ? { bad: false, text: 'Changed on this phone — it syncs with the gym when you’re back online.' } : null);
    else if (r.error !== 'signed_out') setNote({ bad: true, text: `${errorCopy(r.error)} The switch was put back.` });
  };
  const on = (k: string) => n[k] ?? true; // reminders are on until the member turns them off
  return (
    <Card pad={false}>
      <div className="px-4 pt-4"><SectionLabel>Notify me</SectionLabel></div>
      <PushSwitch app="member" note="Reminders on this phone. The switches below pick which ones." />
      {NOTIFY.map((x) => (
        <SwitchRow key={x.key} label={x.label} note={x.note} checked={on(x.key)} onChange={async (v) => {
          setN((s) => ({ ...s, [x.key]: v }));
          const r = await save(`notify:${x.key}`, { notify: { [x.key]: v } });
          if (!r.ok) setN((s) => ({ ...s, [x.key]: !v }));
          after(r);
        }} />
      ))}
      <SwitchRow label="Show me on the leaderboard" note="Your name and visits this month" checked={board} onChange={async (v) => {
        setBoard(v);
        const r = await save('board', { on_leaderboard: v });
        if (!r.ok) setBoard(!v);
        after(r);
      }} />
      {note && <p role={note.bad ? 'alert' : 'status'} className={`m-0 px-4 pb-3 text-sm font-semibold ${note.bad ? 'text-red' : 'text-ora'}`}>{note.text}</p>}
    </Card>
  );
}

function Devices({ p, onChange }: { p: P; onChange: () => void }) {
  const [mine, setMine] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  useEffect(() => { void getDeviceId().then(setMine); }, []);
  async function remove(id: string) {
    const r = await memberCall('sign_out_my_device', { p_device: id });
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      return setErr(r.error === 'offline'
        ? 'You’re offline. Removing a phone signs it out straight away, so it can’t wait — try again when you’re online, or ask the desk to sign it out.'
        : errorCopy(r.error));
    }
    setErr(null);
    toast({ text: doneText('Phone removed.', 'It’s signed out and needs your phone number and a new code to sign in again.') });
    onChange();
  }
  return (
    <Card>
      <SectionLabel>Signed-in phones</SectionLabel>
      <ul aria-label="Signed-in phones" className="m-0 list-none space-y-2 p-0">
        {p.devices.map((d) => (
          <li key={d.id} className="flex items-center gap-3 text-sm">
            <span className="grow"><b className="block">{d.label ?? 'Phone'}{d.device_id === mine && ' · This phone'}</b>
              <span className="text-xs text-mut">Last used {formatDay(new Date(d.last_seen))}</span></span>
            {d.device_id !== mine && (
              <Button variant="line" size="sm" aria-label={`Remove ${d.label ?? 'phone'}`} onClick={() => void remove(d.id)}>Remove</Button>
            )}
          </li>
        ))}
      </ul>
      {err && <p role="alert" className="m-0 mt-2 text-sm font-semibold text-red">{err}</p>}
    </Card>
  );
}

function SignOut() {
  const { app } = useAuth();
  return (
    <>
    <p className="text-center text-xs text-mut">
      <a href={withBase('/privacy/')} className="underline">Privacy policy</a> · <a href={withBase('/terms/')} className="underline">Terms</a> · Ask the gym for a copy of your data or to delete it.
    </p>
    <Button variant="line" block onClick={() => void signOutAndLeave(app)}>Sign out</Button>
    </>
  );
}
