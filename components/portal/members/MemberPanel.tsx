'use client';

import { useState } from 'react';
import { siteOrigin } from '@/lib/base-path';
import Link from 'next/link';
import { EditIdForm } from '@/components/portal/ids/EditIdForm';
import { PtSection } from './PtSection';
import { Button, buttonClass } from '@/components/ui/Button';
import { SectionLabel } from '@/components/ui/Card';
import { DateInput, Input } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { StatusTag } from '@/components/ui/Tag';
import { useToast } from '@/components/ui/Toast';
import { Loaded } from '@/components/portal/Page';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { callRpc } from '@/lib/data/rpc';
import { doneText, Skeleton } from '@/components/ui/States';
import { portalActionError, useFieldErrors } from '@/components/portal/states';
import { formatINR } from '@/lib/money';
import { methodLabel } from '@/lib/portal/labels';
import { can } from '@/lib/portal/perms';
import { codeMessage, gymLink, waLink } from '@/lib/portal/share';
import { cn } from '@/lib/cn';
import { MemberForm } from './MemberForm';
import type { MemberDetail } from './types';

const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export function MemberPanel({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const q = usePortalRpc<MemberDetail>('portal_member', { p_member: id });
  return (
    <Modal open onClose={onClose} title={q.data?.name ?? 'Member'} wide>
      <Loaded q={q} home="/admin/" offlineNote="These details are from that time. Codes, freezes, edits and deletes need a connection."
        skeleton={<div className="space-y-3"><div className="flex gap-2"><Skeleton className="h-6 w-20 rounded-full" /><Skeleton className="h-6 w-24 rounded-full" /></div>
          <div className="grid grid-cols-2 gap-3">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-16 rounded-2xl" />)}</div><Skeleton className="h-24 rounded-2xl" /></div>}>
        {(m) => <Body m={m} reload={() => { q.reload(); onChanged(); }} />}
      </Loaded>
    </Modal>
  );
}

function Body({ m, reload }: { m: MemberDetail; reload: () => void }) {
  const { session, gymName, slug } = usePortal();
  const toast = useToast();
  const [code, setCode] = useState<string | null>(null);
  const [freeze, setFreeze] = useState(false);
  const [edit, setEdit] = useState(false);
  const [forget, setForget] = useState(false);
  const [editId, setEditId] = useState(false);
  const ms = m.membership;

  async function giveCode() {
    const r = await callRpc<string>('admin', 'issue_member_code', { p_member: m.id });
    if (!r.ok) return r.error === 'signed_out' ? undefined : toast({ text: portalActionError(r.error, 'A new code') });
    setCode(r.data);
    reload();
  }
  async function resetPhones() {
    if (!confirm(`Sign ${m.name} out of every phone? They can sign in again with their code.`)) return;
    const r = await callRpc('admin', 'reset_member_devices', { p_member: m.id });
    if (!r.ok && r.error === 'signed_out') return;
    toast({ text: r.ok ? doneText(`${m.name} signed out of their phones.`, 'They sign in again with their code.') : portalActionError(r.error, 'Signing out phones') });
    if (r.ok) reload();
  }

  async function exportData() {
    const r = await callRpc<object>('admin', 'member_export', { p_member: m.id });
    if (!r.ok) return r.error === 'signed_out' ? undefined : toast({ text: portalActionError(r.error, 'The export') });
    const url = URL.createObjectURL(new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${m.no}-data.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <b>{m.no}</b><span className="text-mut">· {m.phone} · {m.branch}</span><StatusTag status={ms.status} />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Info label="Plan" value={ms.plan ?? 'No plan'} />
        <Info label="Valid till" value={ms.ends_on ? day(ms.ends_on) : '—'} sub={ms.frozen_from ? `Frozen ${day(ms.frozen_from)} – ${day(ms.frozen_to ?? ms.frozen_from)}` : undefined} />
        {ms.balance_paise !== null && <Info label="Balance" value={formatINR(ms.balance_paise)} />}
        <Info label="Trainer" value={m.trainer ?? '—'} />
        <Info label="Goal" value={m.goal ?? '—'} />
        <Info label="Health" value={m.health_notes.length ? m.health_notes.join(', ') : '—'} />
      </div>

      <div>
        <SectionLabel>Last 14 days · {m.visits_14d} visits</SectionLabel>
        <ol className="mt-2 flex list-none gap-1.5 p-0" aria-label="Last 14 days">
          {m.last14.map((d) => (
            <li key={d.d} title={day(d.d)} aria-label={`${day(d.d)}: ${d.in ? 'came' : 'no visit'}`}
              className={cn('h-5 w-5 rounded-full', d.in ? 'bg-grn' : 'bg-fill')} />
          ))}
        </ol>
      </div>

      <PtSection memberId={m.id} pt={m.pt} reload={reload} />

      {m.code && (
        <div className="rounded-2xl bg-tile p-3 text-sm">
          <SectionLabel>App code</SectionLabel>
          <div className="mt-1">{m.code.last2 ? <>••••{m.code.last2} · {m.code.devices} of {m.code.limit} phone{m.code.limit > 1 ? 's' : ''}</> : 'No code yet'}</div>
          {code && (
            <div role="status" className="mt-2 rounded-xl bg-card p-3">
              <div className="text-xs text-mut">New code — shown once</div>
              <div className="bc text-[32px] tracking-[.2em]" data-testid="new-code">{code}</div>
              <a className={buttonClass('whatsapp', 'sm')} target="_blank" rel="noreferrer"
                href={waLink(m.phone, codeMessage({ gym: gymName, name: m.name, code, url: gymLink(siteOrigin(), slug) }))}>Send on WhatsApp</a>
            </div>
          )}
        </div>
      )}

      {m.payments && (
        <div>
          <SectionLabel>Payments</SectionLabel>
          {m.payments.length ? (
            <ul className="m-0 mt-1 list-none divide-y divide-sep p-0 text-sm">
              {m.payments.map((p) => (
                <li key={p.id} className={cn('flex justify-between gap-2 py-2', p.voided && 'text-mut line-through')}>
                  <span>{day(p.received_on)} · {methodLabel(p.method)} · {p.receipt_no}</span><b>{formatINR(p.amount_paise)}</b>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-mut">No payments yet.</p>}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-t border-sep pt-3">
        {can(session, 'collect') && <Link href={`/admin/collect/?member=${m.id}`} className={buttonClass('primary', 'sm')}>Collect</Link>}
        {can(session, 'members') && session.role !== 'trainer' && <Button size="sm" variant="line" onClick={() => setFreeze(true)}>Freeze</Button>}
        {m.code && <Button size="sm" variant="line" onClick={giveCode}>Give code</Button>}
        {m.code && m.code.devices > 0 && <Button size="sm" variant="line" onClick={resetPhones}>Reset phones</Button>}
        <a className={buttonClass('whatsapp', 'sm')} href={waLink(m.phone)} target="_blank" rel="noreferrer">WhatsApp</a>
        {can(session, 'members') && <Button size="sm" variant="ghost" onClick={() => setEdit(true)}>Edit</Button>}
        {session.role === 'owner' && <Button size="sm" variant="ghost" onClick={() => setEditId(true)}>Edit ID</Button>}
      </div>

      {session.role === 'owner' && (
        <div className="border-t border-sep pt-3">
          <SectionLabel>Privacy</SectionLabel>
          <p className="mt-1 text-sm text-mut">If the member asks for their data, or asks you to delete it.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="line" onClick={exportData}>Download data (JSON)</Button>
            <Button size="sm" variant="ghost" className="text-red" onClick={() => setForget(true)}>Delete personal data</Button>
          </div>
        </div>
      )}

      {editId && <EditIdForm kind="member" personId={m.id} current={m.no} open onClose={() => setEditId(false)} onSaved={reload} />}
      {forget && <ForgetForm m={m} onClose={() => setForget(false)} onDone={() => { setForget(false); toast({ text: doneText('Personal data deleted.', 'Their payments stay in your accounts under “Deleted member”.') }); reload(); }} />}
      {freeze && <FreezeForm m={m} onClose={() => setFreeze(false)} onDone={() => { setFreeze(false); toast({ text: doneText('Membership frozen.', 'The end date moved by the same number of days; they’re told in the app.') }); reload(); }} />}
      {edit && <MemberForm open member={m} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); toast({ text: doneText('Saved.', 'The member sees the new details in their app.') }); reload(); }} />}
    </div>
  );
}

function Info({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="rounded-2xl bg-tile p-3">
      <div className="text-xs font-bold text-mut">{label}</div>
      <div className="text-sm font-semibold">{value}</div>
      {sub && <div className="text-xs text-mut">{sub}</div>}
    </div>
  );
}

function FreezeForm({ m, onClose, onDone }: { m: MemberDetail; onClose: () => void; onDone: () => void }) {
  const today = m.today; // the gym's date, not this device's
  const [from, setFrom] = useState(today);
  const [days, setDays] = useState('15');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fe = useFieldErrors<'from' | 'days'>();
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    fe.clear(); setErr(null);
    const n = Number(days);
    let bad = false;
    if (!from || from < today) { fe.set('from', 'Pick today or a later day to start the freeze.'); bad = true; }
    if (!Number.isInteger(n) || n < 7 || n > 30) { fe.set('days', 'A freeze is 7 to 30 days. Enter a whole number in that range.'); bad = true; }
    if (bad) return;
    setBusy(true);
    const r = await callRpc('admin', 'staff_freeze', { p_member: m.id, p_from: from, p_days: n });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      if (r.error === 'freeze_days') return fe.set('days', 'A freeze is 7 to 30 days. Enter a whole number in that range.');
      if (r.error === 'bad_dates' || r.error === 'invalid') return fe.set('from', 'Check the start date: from today, and inside their current plan.');
      return setErr(portalActionError(r.error, 'The freeze'));
    }
    onDone();
  }
  return (
    <Modal open onClose={onClose} title={`Freeze ${m.name}`}>
      <form onSubmit={save} className="space-y-3">
        <DateInput label="From" name="from" value={from} min={today} error={fe.errors.from} onChange={(e) => { setFrom(e.target.value); fe.set('from', undefined); }} />
        <Input label="Days" name="days" inputMode="numeric" value={days} error={fe.errors.days} onChange={(e) => { setDays(e.target.value); fe.set('days', undefined); }} hint="7 to 30 days. The end date moves by the same number of days." />
        {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
        <div className="flex justify-end gap-2"><Button variant="line" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>Freeze</Button></div>
      </form>
    </Modal>
  );
}

function ForgetForm({ m, onClose, onDone }: { m: MemberDetail; onClose: () => void; onDone: () => void }) {
  const [pin, setPin] = useState('');
  const [pinErr, setPinErr] = useState<string | undefined>();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setErr(null); setPinErr(undefined);
    const r = await callRpc('admin', 'member_forget', { p_member: m.id, p_pin: pin || null });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      if (['wrong_pin', 'pin_locked', 'pin_required', 'pin_not_set'].includes(r.error)) return setPinErr(r.error === 'pin_not_set' ? 'Set a gym admin PIN first in Settings → Security, then try again.' : portalActionError(r.error));
      return setErr(portalActionError(r.error, 'Deleting'));
    }
    onDone();
  }
  return (
    <Modal open onClose={onClose} title={`Delete ${m.name}'s personal data?`}>
      <form onSubmit={save} className="space-y-3">
        <p className="m-0 text-sm text-ink2">
          Their name, phone, health notes, photos, workout and diet logs, app code and app account are deleted. This can&apos;t be undone.
          Payments and receipts stay for your accounts, under &ldquo;Deleted member&rdquo;.
        </p>
        <Input label="Gym admin PIN" type="password" inputMode="numeric" autoComplete="off" value={pin} error={pinErr} onChange={(e) => { setPin(e.target.value); setPinErr(undefined); }} />
        {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
        <div className="flex justify-end gap-2"><Button variant="line" onClick={onClose}>Cancel</Button><Button type="submit" variant="red" disabled={busy}>Delete personal data</Button></div>
      </form>
    </Modal>
  );
}
