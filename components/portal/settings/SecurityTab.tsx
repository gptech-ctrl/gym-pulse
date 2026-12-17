'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { SwitchRow } from '@/components/ui/Switch';
import { activityLabel, timeAgo } from '@/lib/portal/labels';
import { doneText } from '@/components/ui/States';
import { useFieldErrors } from '@/components/portal/states';
import { useSave } from './save';
import type { Rules, SettingsData } from './types';

const RULES: { key: keyof Rules; label: string; note: string }[] = [
  { key: 'owner_pin', label: 'Gym admin PIN for big actions', note: 'Voiding payments, deleting members and discounts above 10% need the PIN.' },
  { key: 'signout_after_shift', label: 'Sign staff out after their shift', note: 'Trainer sessions end when they end their shift.' },
  { key: 'strong_passwords', label: 'Strong passwords', note: 'At least 8 characters, not only numbers.' },
];

export function SecurityTab({ d, reload }: { d: SettingsData; reload: () => void }) {
  const save = useSave(reload);
  return (
    <>
      <Card pad={false}>
        <div className="px-4 pt-4"><SectionLabel>Rules</SectionLabel></div>
        <div className="divide-y divide-sep">
          {RULES.map((r) => (
            <SwitchRow key={r.key} label={r.label} note={r.note} disabled={!d.is_owner} checked={d.gym.rules[r.key] ?? r.key !== 'signout_after_shift'}
              onChange={(v) => save('update_gym_settings', { p: { rules: { [r.key]: v } } }, doneText(`${r.label} ${v ? 'on' : 'off'}.`, 'It applies from the next action or sign-in.'))} />
          ))}
        </div>
      </Card>
      {d.is_owner && <PinForm pinSet={d.gym.pin_set} reload={reload} />}
      <Card className="space-y-1">
        <SectionLabel>Activity log</SectionLabel>
        <ul aria-label="Activity log" className="m-0 max-h-[480px] list-none divide-y divide-sep overflow-y-auto p-0 text-sm">
          {d.log.length === 0 && <li className="py-2 text-mut">Sign-ins, payments voided, PIN changes and other important actions show here.</li>}
          {d.log.map((l, i) => (
            <li key={i} className="py-2"><b>{l.who ?? 'System'}</b> {activityLabel(l.action)}<span className="block text-xs text-mut">{timeAgo(l.at)}</span></li>
          ))}
        </ul>
      </Card>
    </>
  );
}

export function PinForm({ pinSet, reload }: { pinSet: boolean; reload: () => void }) {
  const save = useSave(reload);
  const [old, setOld] = useState('');
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const fe = useFieldErrors<'old' | 'pin' | 'again'>();
  return (
    <Card className="space-y-3">
      <SectionLabel>Gym admin PIN</SectionLabel>
      <form className="grid items-end gap-3 sm:grid-cols-4" onSubmit={async (e) => {
        e.preventDefault();
        fe.clear();
        let bad = false;
        if (pinSet && !old) { fe.set('old', 'Enter your current PIN first.'); bad = true; }
        if (!/^\d{4,6}$/.test(pin)) { fe.set('pin', 'Use 4 to 6 digits, numbers only.'); bad = true; }
        else if (pin !== again) { fe.set('again', 'This doesn’t match the new PIN. Type the same digits again.'); bad = true; }
        if (bad) return;
        if (await save('set_owner_pin', { p_old: pinSet ? old : null, p_new: pin }, doneText('PIN saved.', 'Use it for voids, deletes and big discounts. Keep it to yourself.'), {},
          (c) => (c === 'wrong_pin' || c === 'pin_locked' ? (fe.set('old', c === 'wrong_pin' ? 'That’s not your current PIN. Try again, or ask support to reset it.' : 'Too many wrong tries. Wait 15 minutes, then try again.'), true) : false))) {
          setOld(''); setPin(''); setAgain('');
        }
      }}>
        {pinSet && <Input label="Current PIN" type="password" inputMode="numeric" autoComplete="off" name="current_pin" value={old} error={fe.errors.old} onChange={(e) => { setOld(e.target.value); fe.set('old', undefined); }} />}
        <Input label="New PIN" type="password" inputMode="numeric" autoComplete="off" name="new_pin" value={pin} error={fe.errors.pin} onChange={(e) => { setPin(e.target.value); fe.set('pin', undefined); }} />
        <Input label="Repeat new PIN" type="password" inputMode="numeric" autoComplete="off" name="repeat_pin" value={again} error={fe.errors.again} onChange={(e) => { setAgain(e.target.value); fe.set('again', undefined); }} />
        <Button type="submit">{pinSet ? 'Change PIN' : 'Set PIN'}</Button>
      </form>
    </Card>
  );
}
