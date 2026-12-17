'use client';

import { useState } from 'react';
import { PushAsk } from '@/components/shell/PushSwitch';
import Link from 'next/link';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Stat } from '@/components/ui/Stat';
import { Tag } from '@/components/ui/Tag';
import { EmptyState, doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { errorCopy } from '@/lib/data/copy';
import { dayLabel } from '@/lib/dates';
import { waLink } from '@/lib/portal/share';
import { cn } from '@/lib/cn';
import { trainerCall } from '../data';
import { ThemeToggle, TrainerBell } from '../TrainerHeader';
import type { Home, PtSession } from '../types';
import { ReportIssue } from '../checklist/ReportIssue';
import { TaskList } from '../checklist/TaskList';
import { SyncNote } from '../checklist/SyncNote';
import { PtRequests } from './PtRequests';

const time = (iso: string, tz: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: tz });

/** Today (§12): KPIs, quick actions by permission, app code requests, PT timeline, members to call. */
export function Today({ h, reload }: { h: Home; reload: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const [called, setCalled] = useState<Record<string, boolean>>({});
  const can = (p: string) => h.me.perms.includes(p);
  const done = h.tasks.filter((t) => t.done).length;
  const next = h.pt.find((p) => p.status === 'scheduled' && new Date(p.starts_at).getTime() >= now - 30 * 60_000);

  // PT marks and "called" aren't queued offline: they change the member's sessions left and the renewal list,
  // which other staff see straight away, so a late send could double-count. The toast says what to do instead.
  async function act(key: string, fn: string, args: Record<string, unknown>, ok?: React.ReactNode) {
    setBusy(key);
    const r = await trainerCall(fn, args);
    setBusy(null);
    if (!r.ok) {
      if (r.error !== 'signed_out') {
        toast({
          text: r.error === 'offline' ? `${errorCopy('offline')} This isn't saved to send later, so mark it again when you're back online.` : errorCopy(r.error),
          action: ['offline', 'timeout', 'server'].includes(r.error) ? { label: 'Try again', onClick: () => void act(key, fn, args, ok) } : undefined,
        }, 6000);
      }
    } else {
      if (ok) toast({ text: ok });
      reload();
    }
    return r.ok;
  }

  async function markCalled(id: string, on: boolean, name: string) {
    setCalled((c) => ({ ...c, [id]: on }));
    const ok = on ? doneText(`Marked ${name.split(' ')[0]} as called.`, 'They drop off tomorrow’s list.') : undefined;
    if (!(await act(id, 'mark_called', { p_member: id, p_called: on }, ok))) setCalled((c) => ({ ...c, [id]: !on }));
  }

  const ptTag = (p: PtSession) => p.status === 'done' ? <Tag tone="green">Done</Tag>
    : p.status === 'missed' ? <Tag tone="red">Missed</Tag>
    : p === next ? <Tag tone="violet">Next</Tag> : <Tag>Later</Tag>;

  return (
    <div className="space-y-4">
      <PushAsk app="trainer" title="Get alerts for code requests and approvals" body="We’ll tell you on this phone when a member needs you, a request is decided, or a task needs doing." />
      <header className="flex items-start gap-2">
        <div className="min-w-0 grow">
          <div className="text-sm font-bold text-mut">{dayLabel(h.today, { weekday: true })} · {h.shift?.branch}</div>
          <h1 className="bc text-[40px] leading-none uppercase">Hi, {h.me.name.split(' ')[0]}</h1>
        </div>
        <ThemeToggle />
        <TrainerBell unread={h.unread} />
      </header>

      {h.me.role === 'housekeeping' && (
        <>
          <SyncNote staleFrom={h.staleFrom} onSent={reload} />
          {h.tasks.length > 0 ? (
            <section>
              <SectionLabel>My tasks today · {done} of {h.tasks.length} done</SectionLabel>
              <TaskList tasks={h.tasks} gymId={h.gym_id} day={h.today} tz={h.tz} onChanged={reload} />
            </section>
          ) : (
            <Card>
              <EmptyState
                title="No tasks for you here today"
                body="The gym admin hasn't set checklist tasks for this branch and slot. Something broken? Check the issues list."
                action={<Link href="/t/issues/" className={buttonClass('line', 'sm')}>See issues to fix</Link>}
              />
            </Card>
          )}
          <Link href="/t/issues/" className="flex min-h-14 items-center gap-3 rounded-[20px] bg-card px-4 py-3 font-bold no-underline shadow-[var(--shadow)]">
            <Icon name="build" size={20} /><span className="grow">Issues to fix</span><Icon name="back" size={16} className="rotate-180" />
          </Link>
          {h.shift && <ReportIssue branchId={h.shift.branch_id} />}
        </>
      )}

      {h.me.role !== 'housekeeping' && h.tasks.length > 0 && (
        <Link href="/t/checklist/" className="flex min-h-14 items-center gap-3 rounded-[20px] bg-card px-4 py-3 font-bold no-underline shadow-[var(--shadow)]">
          <Icon name="check" size={20} />
          <span className="grow">Checklist · {done} of {h.tasks.length} tasks done</span>
          <Icon name="back" size={16} className="rotate-180" />
        </Link>
      )}

      {h.me.role !== 'housekeeping' && (
        <div className="grid grid-cols-3 gap-2">
          <Stat label="My members" value={h.kpis.my_members} />
          <Stat label="Renewal rate" value={h.kpis.renewal_rate === null ? '—' : `${h.kpis.renewal_rate}%`} />
          <Stat label="PT today" value={h.kpis.pt_today} />
        </div>
      )}

      {(can('members') || can('collect')) && (
        <div className="grid grid-cols-2 gap-2">
          {can('members') && <Link href="/t/members/new/" className={buttonClass('primary', undefined, true)}>+ Add member</Link>}
          {can('collect') && <Link href="/t/collect/" className={buttonClass('volt', undefined, true)}>₹ Collect fee</Link>}
        </div>
      )}

      {h.code_requests !== null && (
        <Link href="/t/codes/" className="flex min-h-14 items-center gap-3 rounded-[20px] bg-card px-4 py-3 no-underline shadow-[var(--shadow)]">
          <Icon name="key" size={20} />
          <span className="grow font-bold">App code requests</span>
          <span className={cn('grid h-7 min-w-7 place-items-center rounded-full px-2 text-sm font-extrabold', h.code_requests ? 'bg-red text-white' : 'bg-fill text-mut')}>{h.code_requests}</span>
        </Link>
      )}

      <PtRequests rows={h.pt_requests ?? []} tz={h.tz} reload={reload} />

      {h.pt.length > 0 && (
        <section>
          <SectionLabel>PT sessions today</SectionLabel>
          <ol aria-label="PT sessions" className="divide-y divide-sep overflow-hidden rounded-[20px] bg-card shadow-[var(--shadow)]">
            {h.pt.map((p) => (
              <li key={p.id} className="flex min-h-14 items-center gap-3 px-4 py-2.5">
                <div className="w-16 flex-none text-sm font-extrabold">{time(p.starts_at, h.tz)}</div>
                <Link href={`/t/member/?id=${p.member.id}`} className="min-w-0 grow truncate font-bold no-underline">{p.member.name}</Link>
                {p.flagged_leave && <Tag tone="orange">On leave</Tag>}
                {ptTag(p)}
                {p.status === 'scheduled' && (
                  <span className="flex gap-1">
                    <Button size="sm" variant="soft" disabled={busy === p.id} aria-label={`${p.member.name} came`} onClick={() => act(p.id, 'pt_mark', { p_session: p.id, p_status: 'done' }, doneText(`${p.member.name.split(' ')[0]} came.`, 'One session is taken off their pack.'))}>Done</Button>
                    <Button size="sm" variant="ghost" disabled={busy === p.id} aria-label={`${p.member.name} missed`} onClick={() => act(p.id, 'pt_mark', { p_session: p.id, p_status: 'missed' }, doneText(`${p.member.name.split(' ')[0]} marked missed.`, 'The desk sees it on the PT report.'))}>Missed</Button>
                  </span>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {h.me.role !== 'housekeeping' && (
        <section>
          <SectionLabel>Members to call</SectionLabel>
          {h.to_call.length === 0 ? (
            <Card>
              <EmptyState
                title="No one to call today"
                body="Members show up here when their plan is ending or they've stopped coming. Nobody does right now."
                action={<Link href="/t/members/" className={buttonClass('line', 'sm')}>Open members</Link>}
              />
            </Card>
          ) : (
            <ul aria-label="Members to call" className="divide-y divide-sep overflow-hidden rounded-[20px] bg-card shadow-[var(--shadow)]">
              {h.to_call.map((m) => { const isCalled = called[m.id] ?? m.called; return (
                <li key={m.id} className="flex items-center gap-2 px-4 py-2.5">
                  <input type="checkbox" checked={isCalled} aria-label={`Called ${m.name}`} className="size-5 flex-none accent-[var(--accent)]"
                    onChange={(e) => void markCalled(m.id, e.target.checked, m.name)} />
                  <Link href={`/t/member/?id=${m.id}`} className={cn('min-w-0 grow no-underline', isCalled && 'opacity-60')}>
                    <div className="truncate font-bold">{m.name}</div>
                    <div className="truncate text-xs text-mut">{m.reason}</div>
                  </Link>
                  <a href={`tel:${m.phone}`} aria-label={`Call ${m.name}`} className="grid size-11 place-items-center rounded-full bg-fill"><Icon name="chat" size={18} /></a>
                  <a href={waLink(m.phone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${m.name}`} className="grid size-11 place-items-center rounded-full bg-[#25D366] text-white"><Icon name="chat" size={18} /></a>
                </li>
              ); })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
