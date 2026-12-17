'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { DateInput, Input, Select } from '@/components/ui/Field';
import { Switch } from '@/components/ui/Switch';
import { doneText } from '@/components/ui/States';
import { useFieldErrors } from '@/components/portal/states';
import { useSave } from './save';
import type { SettingsData } from './types';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export function GymTab({ d, reload }: { d: SettingsData; reload: () => void }) {
  const save = useSave(reload);
  const g = d.gym;
  const [name, setName] = useState(g.name);
  const [tagline, setTagline] = useState(g.tagline ?? '');
  const [phone, setPhone] = useState(g.phone ?? '');
  const [address, setAddress] = useState(g.address ?? '');
  const [grace, setGrace] = useState(String(g.grace_days));
  const [off, setOff] = useState(g.weekly_off.map(String));
  const fe = useFieldErrors<'name' | 'phone' | 'grace'>();
  return (
    <>
      <Card className="space-y-3">
        <SectionLabel>Gym</SectionLabel>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => {
          e.preventDefault();
          fe.clear();
          let bad = false;
          if (name.trim().length < 2) { fe.set('name', 'Enter the gym name members see — at least 2 letters.'); bad = true; }
          const digits = phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '').length;
          if (phone.trim() && digits !== 10) { fe.set('phone', `Enter a 10-digit phone number, or leave it empty (you typed ${digits} digits).`); bad = true; }
          if (!/^\d{1,2}$/.test(grace.trim()) || Number(grace) > 30) { fe.set('grace', 'Enter a whole number of days from 0 to 30.'); bad = true; }
          if (bad) return;
          save('update_gym_settings', { p: { name, tagline, phone, address, grace_days: Number(grace), weekly_off: off.map(Number) } },
            doneText('Gym details saved.', 'Members and staff see them the next time their app opens.'), {}, (c) => fe.fromServer(c, { bad_grace: 'grace', gym_name: 'name' }));
        }}>
          <Input label="Gym name" name="name" value={name} error={fe.errors.name} onChange={(e) => { setName(e.target.value); fe.set('name', undefined); }} />
          <Input label="Tagline" value={tagline} onChange={(e) => setTagline(e.target.value)} />
          <Input label="Phone" name="phone" inputMode="tel" value={phone} error={fe.errors.phone} onChange={(e) => { setPhone(e.target.value); fe.set('phone', undefined); }} />
          <Input label="Address" value={address} onChange={(e) => setAddress(e.target.value)} />
          <Input label="Grace days" name="grace_days" inputMode="numeric" value={grace} error={fe.errors.grace} onChange={(e) => { setGrace(e.target.value); fe.set('grace', undefined); }} hint="Days after the end date before the app stops working (0–30)" />
          <div className="sm:col-span-2">
            <div className="mb-1 text-[13px] font-semibold text-mut">Weekly off</div>
            <ChipGroup multi ariaLabel="Weekly off" value={off} onChange={setOff} options={DAYS.map((label, i) => ({ value: String(i), label }))} />
          </div>
          <div className="sm:col-span-2 flex justify-end"><Button type="submit">Save gym details</Button></div>
        </form>
      </Card>
      {d.is_owner && <PtRules hours={g.pt_cancel_hours} reload={reload} />}
      <Holidays d={d} reload={reload} />
    </>
  );
}

function PtRules({ hours, reload }: { hours: number; reload: () => void }) {
  const save = useSave(reload);
  const [h, setH] = useState(String(hours));
  const ok = /^\d{1,2}$/.test(h) && Number(h) <= 48;
  return (
    <Card className="space-y-3">
      <SectionLabel>Personal training</SectionLabel>
      <form className="grid items-end gap-3 sm:grid-cols-2" onSubmit={(e) => {
        e.preventDefault();
        if (ok) save('update_gym_settings', { p: { pt_cancel_hours: Number(h) } }, doneText('PT rules saved.', `Members can book or cancel up to ${Number(h)} hours before a session.`));
      }}>
        <Input label="PT cancel cut-off (hours)" inputMode="numeric" value={h} onChange={(e) => setH(e.target.value)}
          error={ok ? undefined : 'Enter a whole number of hours from 0 to 48.'} hint="Members can cancel or book online up to this many hours before a session." />
        <div className="flex justify-end"><Button type="submit">Save PT rules</Button></div>
      </form>
    </Card>
  );
}

function Holidays({ d, reload }: { d: SettingsData; reload: () => void }) {
  const save = useSave(reload);
  const [dayIso, setDay] = useState('');
  const [name, setName] = useState('');
  const [half, setHalf] = useState(false);
  const [branch, setBranch] = useState('');
  const fe = useFieldErrors<'day' | 'name'>();
  return (
    <Card className="space-y-3">
      <SectionLabel>Holidays</SectionLabel>
      <form className="grid items-end gap-3 sm:grid-cols-[1fr_1.4fr_1fr_auto]" onSubmit={async (e) => {
        e.preventDefault();
        fe.clear();
        let bad = false;
        if (!dayIso) { fe.set('day', 'Pick the date of the holiday.'); bad = true; }
        if (name.trim().length < 2) { fe.set('name', 'Name the holiday, like “Onam”.'); bad = true; }
        if (bad) return;
        if (await save('upsert_holiday', { p: { day: dayIso, name: name.trim(), half_day: half, branch_id: branch || null } },
          doneText('Holiday added.', half ? 'Members see it as a half day in their app.' : 'Members see the gym is closed that day, and nobody is marked absent.'), {},
          (c) => (c === 'duplicate' ? (fe.set('day', 'There’s already a holiday on that day. Pick another date, or remove the old one below.'), true) : fe.fromServer(c, { bad_date: 'day' })))) {
          setDay(''); setName(''); setHalf(false);
        }
      }}>
        <DateInput label="Date" name="holiday_day" value={dayIso} error={fe.errors.day} onChange={(e) => { setDay(e.target.value); fe.set('day', undefined); }} />
        <Input label="Holiday name" name="holiday_name" value={name} error={fe.errors.name} onChange={(e) => { setName(e.target.value); fe.set('name', undefined); }} placeholder="Onam" />
        {d.branches.length > 1
          ? <Select label="Branch" value={branch} onChange={(e) => setBranch(e.target.value)} options={[{ value: '', label: 'All branches' }, ...d.branches.map((b) => ({ value: b.id, label: b.name }))]} />
          : <span />}
        <Button type="submit">Add</Button>
        <label className="flex items-center gap-2 text-sm sm:col-span-4"><Switch label="Half day" checked={half} onChange={setHalf} /> Half day (the gym stays open)</label>
      </form>
      <ul aria-label="Holidays" className="m-0 list-none divide-y divide-sep p-0 text-sm">
        {d.holidays.map((h) => (
          <li key={h.id} className="flex min-h-11 items-center justify-between gap-2 py-2">
            <span><b>{h.name}</b> · {day(h.day)}{h.half_day ? ' · half day' : ''}{h.branch ? ` · ${h.branch}` : ''}</span>
            <Button size="sm" variant="ghost" onClick={() => save('delete_holiday', { p_id: h.id }, doneText('Holiday removed.', 'The gym shows as open that day.'))}>Remove</Button>
          </li>
        ))}
        {d.holidays.length === 0 && <li className="py-2 text-mut">No holidays coming up. Add one above so members know the gym is closed and nobody is marked absent.</li>}
      </ul>
    </Card>
  );
}
