'use client';

import { useDebounced } from '@/lib/states/debounce';
import { withBase } from '@/lib/base-path';
import { useEffect, useState } from 'react';
import { Loaded, PageGate, PageHeader } from '@/components/portal/Page';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DateInput, Input, Select } from '@/components/ui/Field';
import { EmptyState, NoResults } from '@/components/ui/States';
import { activityLabel, timeAgo } from '@/lib/portal/labels';
import { ListSkeleton } from '@/components/portal/states';
import { suggestFixes } from '@/lib/states/search';

type Entry = { id: number; at: string; actor: string; action: string; entity: string | null; details: Record<string, unknown> };
/** Entries per page; the server sends one page at a time. */
const PAGE = 20;

type Data = { rows: Entry[]; more: boolean; actions: string[] };

/** A short, human summary of an entry's details (names, amounts) — never the raw JSON. */
function summary(d: Record<string, unknown>): string {
  const parts: string[] = [];
  // An ID change reads "IT-1001 → IT-2001".
  if (typeof d.from === 'string' && typeof d.to === 'string') parts.push(`${d.from} → ${d.to}`);
  for (const k of ['name', 'title', 'category', 'stage', ...(typeof d.from === 'string' ? [] : ['to']), 'trainer', 'audience']) if (typeof d[k] === 'string') parts.push(String(d[k]));
  if (typeof d.amount_paise === 'number') parts.push(`₹${(d.amount_paise / 100).toLocaleString('en-IN')}`);
  if (typeof d.reach === 'number') parts.push(`reached ${d.reach}`);
  return parts.join(' · ');
}

/**
 * Activity log. Built: loading (list skeleton), slow, error, offline, permission, session expired (Loaded); empty (a
 * new gym with no activity); no results (typo fixes from names on screen, clear filters, widen dates).
 * Can't happen: form validation (filters only), success (read-only page).
 */
export default function ActivityPage() {
  return <PageGate perm="reports"><Activity /></PageGate>;
}

function Activity() {
  const [search, setSearch] = useState('');
  const qText = useDebounced(search);
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const q = usePortalRpc<Data>('portal_activity', { p_q: qText || null, p_action: action || null, p_from: from || null, p_to: to || null, p_offset: page * PAGE });
  const reset = () => setPage(0);
  // Names seen on this page so far, for "did you mean".
  const [known, setKnown] = useState<string[]>([]);
  const filtered = !!(qText || action || from || to);
  const clearAll = () => { setSearch(''); setAction(''); setFrom(''); setTo(''); reset(); };
  return (
    <>
      <PageHeader eyebrow="Business" title="Activity" />
      <SupportVisits />
      <div className="grid gap-3 sm:grid-cols-[1fr_220px_160px_160px]">
        <Input aria-label="Search activity" type="search" placeholder="Search who or what" value={search} onChange={(e) => { setSearch(e.target.value); reset(); }} />
        <Select aria-label="Action" value={action} onChange={(e) => { setAction(e.target.value); reset(); }}
          options={[{ value: '', label: 'All actions' }, ...(q.data?.actions ?? []).map((a) => ({ value: a, label: activityLabel(a) }))]} />
        <DateInput aria-label="From" value={from} onChange={(e) => { setFrom(e.target.value); reset(); }} />
        <DateInput aria-label="To" value={to} onChange={(e) => { setTo(e.target.value); reset(); }} />
      </div>
      <Loaded q={q} skeleton={<ListSkeleton rows={8} />} home="/admin/" offlineNote="This is the log as it was then; newer entries show when you're back online.">{(d) => d.rows.length === 0 ? (
        <Card>
          {filtered ? (
            <NoResults
              query={qText || [action && activityLabel(action), from && `from ${from}`, to && `to ${to}`].filter(Boolean).join(', ')}
              fixes={suggestFixes(qText, known).map((w) => ({ label: w, onClick: () => { setSearch(w); reset(); } }))}
              others={[
                ...(action ? [{ label: 'All actions', onClick: () => { setAction(''); reset(); } }] : []),
                ...(from || to ? [{ label: 'Any date', onClick: () => { setFrom(''); setTo(''); reset(); } }] : []),
                { label: 'Clear all filters', onClick: clearAll },
              ]}
              tip="Search matches who did it (staff name) or what it was about (member name, plan, category)."
            />
          ) : (
            <EmptyState title="No activity yet" body="Payments, check-ins and changes by your team are logged here as they happen." action={<a className="font-bold underline" href={withBase('/admin/collect/')}>Collect a fee</a>} />
          )}
        </Card>
      ) : (
        <Card pad={false}>
          <KnownNames rows={d.rows} onNames={setKnown} />
          <ul aria-label="Activity log" className="m-0 list-none divide-y divide-sep p-0">
            {d.rows.map((e) => (
              <li key={e.id} className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-sm">
                <span><b>{e.actor}</b> {activityLabel(e.action)}{summary(e.details) ? <span className="text-mut"> · {summary(e.details)}</span> : null}</span>
                <time dateTime={e.at} title={new Date(e.at).toLocaleString('en-IN')} className="shrink-0 text-xs text-mut">{timeAgo(e.at)}</time>
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2 px-3.5 py-3">
            <Button size="sm" variant="line" disabled={page === 0} onClick={() => setPage(page - 1)}>Newer</Button>
            <Button size="sm" variant="line" disabled={!d.more} onClick={() => setPage(page + 1)}>Older</Button>
          </div>
        </Card>
      )}</Loaded>
    </>
  );
}

/** "GymPulse support viewed your account" — every support view (and owner password reset) of the last year. */
function SupportVisits() {
  const { slug } = usePortal();
  const q = usePortalRpc<{ at: string; action: string }[]>('gym_support_views', { p_slug: slug });
  if (!q.data?.length) return null;
  return (
    <Card className="space-y-1">
      <div className="text-sm font-bold">GymPulse support visits</div>
      <ul aria-label="GymPulse support visits" className="m-0 list-none p-0 text-sm">
        {q.data.slice(0, 5).map((v) => (
          <li key={v.at + v.action} className="flex justify-between gap-3 py-1">
            <span>{v.action === 'owner.password_reset' ? 'GymPulse support reset the gym admin password' : 'GymPulse support viewed your account (read-only)'}</span>
            <time dateTime={v.at} className="shrink-0 text-xs text-mut">{new Date(v.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</time>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Remembers the names in the loaded rows (for typo fixes when a later search finds nothing). */
function KnownNames({ rows, onNames }: { rows: Entry[]; onNames: (n: string[]) => void }) {
  const names = rows.flatMap((r) => [r.actor, summary(r.details)]).filter(Boolean).join('|');
  useEffect(() => {
    onNames(names.split('|'));
  }, [names, onNames]);
  return null;
}
