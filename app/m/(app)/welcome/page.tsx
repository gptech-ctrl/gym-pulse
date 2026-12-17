'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/auth/AuthGate';
import { Loaded } from '@/components/portal/Page';
import { memberCall, useMemberRpc } from '@/components/member/data';
import { ChoiceCards } from '@/components/member/ChoiceCards';
import { bigTitle } from '@/components/member/MemberHeader';
import { CONDITIONS, GOALS, LEVELS, NOTIFY, TIMES, type Profile } from '@/components/member/types';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { DateInput, Input, Select } from '@/components/ui/Field';
import { Skeleton, doneText } from '@/components/ui/States';
import { SwitchRow } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { errorCopy, fieldOf } from '@/lib/data/copy';
import { t } from '@/lib/i18n';

/**
 * First-time welcome: check details, then goal, level, health, routine and reminders.
 * States built: loading (title + details form skeleton), error (LoadError + retry), offline (last copy; you can go
 * through every step, and finishing says it needs a connection — answers kept), slow (Loaded), validation (name,
 * height and weight under each field; goal/level "pick one" under the choices; server codes mapped with fieldOf,
 * sending you back to the field), success (toast: what happens next, then Home), session expired (shell; drafts kept).
 * Can't happen here:
 * - Empty: the form always starts from your own profile.
 * - No results: there's no search.
 * - Permission denied: every member can finish their own welcome.
 */
export default function WelcomePage() {
  const q = useMemberRpc<Profile>('member_profile');
  return (
    <Loaded q={q} home="/m/" offlineNote="You can fill in every step; finishing needs a connection, and your answers stay here until then."
      skeleton={<><Skeleton className="h-3 w-48" /><Skeleton className="h-9 w-56" /><Skeleton className="h-4 w-64" /><Skeleton className="h-96 rounded-[22px]" /><Skeleton className="h-11 rounded-xl" /></>}>
      {(p) => <Welcome p={p} />}
    </Loaded>
  );
}

type FieldErr = Partial<Record<'name' | 'email' | 'dob' | 'height_cm' | 'weight_kg' | 'choice', string>>;

const STEPS = ['goal', 'level', 'health', 'routine', 'reminders'] as const;
const STEP_COPY: Record<(typeof STEPS)[number], [string, string]> = {
  goal: ["What's your goal?", 'This shapes your first plan.'],
  level: ['Your gym experience', 'So your trainer starts at the right level.'],
  health: ['Anything we should know?', 'Only you and your trainer see this.'],
  routine: ['Your routine', 'When you usually come, and how often.'],
  reminders: ['Reminders', 'Change these any time in Profile.'],
};

function Welcome({ p }: { p: Profile }) {
  const router = useRouter();
  const { refresh } = useAuth();
  const [step, setStep] = useState(-1); // -1 = "Is this right?"
  const [f, setF] = useState({
    name: p.name, email: p.email ?? '', dob: p.dob ?? '', gender: p.gender ?? '', height_cm: p.height_cm?.toString() ?? '', weight_kg: p.weight_kg?.toString() ?? '',
    goal: p.goal, level: p.level, health: p.health_notes, time: p.preferred_time ?? 'Morning', days: String(p.days_per_week ?? 4),
    notify: { workout: true, fees: true, offers: false, events: true, ...p.notify } as Record<string, boolean>,
  });
  const [err, setErr] = useState<string | null>(null);
  const [fe, setFe] = useState<FieldErr>({});
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setFe((x) => ({ ...x, [k]: undefined, choice: undefined }));
  };
  const checkDetails = (): FieldErr => {
    const h = Number(f.height_cm.replace(',', '.')), w = Number(f.weight_kg.replace(',', '.'));
    return {
      name: f.name.trim().length < 2 ? 'Enter your full name — at least 2 letters.' : undefined,
      email: f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim()) ? 'Check the email — like name@example.com — or leave it empty.' : undefined,
      height_cm: f.height_cm && !(h >= 100 && h <= 230) ? 'Height is in cm, between 100 and 230 — e.g. 165.' : undefined,
      weight_kg: f.weight_kg && !(w >= 25 && w <= 250) ? 'Weight is in kg, between 25 and 250 — e.g. 62.' : undefined,
    };
  };

  async function finish() {
    setBusy(true);
    const r = await memberCall('finish_onboarding', { p: {
      name: f.name.trim(), email: f.email.trim(), dob: f.dob || null, gender: f.gender || null,
      height_cm: f.height_cm ? Number(f.height_cm) : null, weight_kg: f.weight_kg ? Number(f.weight_kg) : null,
      goal: f.goal, level: f.level, health_notes: f.health, preferred_time: f.time, days_per_week: Number(f.days), notify: f.notify,
    } });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      const field = fieldOf(r.error);
      if (field === 'name' || field === 'date' || field === 'value') {
        setFe(field === 'name' ? { name: errorCopy(r.error) } : field === 'date' ? { dob: errorCopy(r.error) } : { height_cm: errorCopy(r.error) });
        return setStep(-1); // back to the field that needs fixing
      }
      return setErr(r.error === 'offline'
        ? 'You’re offline, so your answers weren’t saved yet — they stay here. Tap the button again when you’re back online.'
        : errorCopy(r.error));
    }
    toast({ text: doneText('You’re all set.', 'Your trainer sees your answers and sends your first plan — it shows on Home.') });
    refresh();
    router.replace('/m/');
  }

  if (step === -1) {
    return (
      <form className="space-y-3" noValidate onSubmit={(e) => {
        e.preventDefault();
        const bad = checkDetails();
        setFe(bad);
        if (Object.values(bad).some(Boolean)) return;
        setErr(null); setStep(0);
      }}>
        <div className="text-xs font-bold text-mut">FIRST TIME · CHECK YOUR DETAILS</div>
        <h1 className={bigTitle}>{t('welcome.title')}</h1>
        <p className="m-0 text-sm text-mut">{t('welcome.sub')}</p>
        <Card className="space-y-3">
          <Input label="Full name" value={f.name} error={fe.name} onChange={(e) => set('name', e.target.value)} autoComplete="name" />
          <Input label="Email" type="email" value={f.email} error={fe.email} onChange={(e) => set('email', e.target.value)} autoComplete="email" />
          <DateInput label="Date of birth" value={f.dob} error={fe.dob} onChange={(e) => set('dob', e.target.value)} />
          <Select label="Gender" value={f.gender} onChange={(e) => set('gender', e.target.value)}
            options={[{ value: '', label: 'Prefer not to say' }, { value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }, { value: 'other', label: 'Other' }]} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Height (cm)" inputMode="decimal" value={f.height_cm} error={fe.height_cm} onChange={(e) => set('height_cm', e.target.value)} />
            <Input label="Weight (kg)" inputMode="decimal" value={f.weight_kg} error={fe.weight_kg} onChange={(e) => set('weight_kg', e.target.value)} />
          </div>
        </Card>
        {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
        <Button type="submit" block>{t('welcome.ok')}</Button>
      </form>
    );
  }

  const done = step === STEPS.length;
  const key = STEPS[step];
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Button variant="line" size="sm" onClick={() => setStep(step - 1)} aria-label="Back">‹</Button>
        <div className="h-2 grow rounded bg-fill"><div className="h-2 rounded bg-[#C6F135]" style={{ width: `${(step / STEPS.length) * 100}%` }} /></div>
      </div>
      <div className="pt-2 text-xs font-bold text-mut">{done ? t('welcome.done') : t('welcome.step', { n: step + 1, total: STEPS.length })}</div>
      <h1 className={bigTitle}>{!key ? 'Ready to go' : STEP_COPY[key][0]}</h1>
      {key && <p className="m-0 text-sm text-mut">{STEP_COPY[key][1]}</p>}
      {key === 'goal' && <ChoiceCards label="Goal" value={f.goal as never} onChange={(v) => set('goal', v)} options={GOALS} />}
      {key === 'level' && <ChoiceCards label="Experience" value={f.level as never} onChange={(v) => set('level', v)} options={LEVELS} />}
      {key === 'health' && (
        <div className="pt-3"><ChipGroup multi ariaLabel="Health" value={f.health} onChange={(v) => set('health', v)} options={CONDITIONS.map((c) => ({ value: c, label: c }))} />
          {f.health.length > 0 && <Card className="mt-3 bg-orat text-sm shadow-none">Your trainer will start gently and may ask for a doctor&apos;s note.</Card>}</div>
      )}
      {key === 'routine' && (
        <div className="space-y-2 pt-2">
          <SectionLabel>Usual time</SectionLabel>
          <ChipGroup ariaLabel="Usual time" value={f.time} onChange={(v) => set('time', v)} options={TIMES.map((x) => ({ value: x, label: x }))} />
          <SectionLabel>Days a week</SectionLabel>
          <ChipGroup ariaLabel="Days a week" value={f.days} onChange={(v) => set('days', v)} options={['2', '3', '4', '5', '6'].map((x) => ({ value: x, label: x }))} />
        </div>
      )}
      {key === 'reminders' && (
        <Card pad={false} className="mt-3 divide-y divide-sep">
          {NOTIFY.map((n) => <SwitchRow key={n.key} label={n.label} note={n.note} checked={!!f.notify[n.key]} onChange={(v) => set('notify', { ...f.notify, [n.key]: v })} />)}
        </Card>
      )}
      {done && (
        <Card className="mt-3 space-y-1 text-sm">
          {[['Goal', f.goal ?? '—'], ['Level', f.level ?? '—'], ['Routine', `${f.days} days · ${f.time.toLowerCase()}`], ['Start', [f.weight_kg && `${f.weight_kg} kg`, f.height_cm && `${f.height_cm} cm`].filter(Boolean).join(' · ') || '—']]
            .map(([k, v]) => <div key={k} className="flex justify-between"><span className="text-mut">{k}</span><b>{v}</b></div>)}
        </Card>
      )}
      {fe.choice && <p role="alert" className="m-0 text-sm font-semibold text-red">{fe.choice}</p>}
      {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
      <div className="pt-3">
        {done
          ? <Button block disabled={busy} onClick={finish}>{t('welcome.open')}</Button>
          : <Button block onClick={() => {
            if (key === 'goal' && !f.goal) return setFe({ choice: 'Pick the goal closest to yours — you can change it later in Profile.' });
            if (key === 'level' && !f.level) return setFe({ choice: 'Pick your experience so your trainer starts at the right level.' });
            setFe({}); setStep(step + 1);
          }}>Continue</Button>}
      </div>
    </div>
  );
}
