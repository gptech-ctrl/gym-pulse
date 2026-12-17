'use client';

/**
 * Members (§12): search + filters; the list only ever holds members this person may see.
 *
 * States that can't happen here:
 * - Form validation: there is no form, only a search box (any text is a valid search).
 * - Success: nothing is saved on this page.
 * - Offline actions: the page only reads; adding a member goes to its own page, which explains why it isn't queued.
 * Built: loading (list-shaped skeleton), slow, error, offline (saved list stays), empty (per filter), no results
 * (typo fixes + other searches), permission denied (Loaded → NoAccessState), session expired (shell).
 */
import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { Input } from '@/components/ui/Field';
import { StatusTag } from '@/components/ui/Tag';
import { EmptyState, NoResults, Skeleton } from '@/components/ui/States';
import { Loaded } from '@/components/portal/Page';
import { usePortal } from '@/components/portal/PortalContext';
import { useTrainerRpc } from '@/components/trainer/data';
import type { MemberRow } from '@/components/trainer/types';
import { dayLabel } from '@/lib/dates';
import { suggestFixes } from '@/lib/states/search';

type Filter = 'pt' | 'assigned' | 'all' | 'attention';
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'pt', label: 'My PT' }, { value: 'assigned', label: 'Assigned' }, { value: 'all', label: 'All gym' }, { value: 'attention', label: 'Needs attention' },
];
const WHY_EMPTY: Record<Filter, string> = {
  pt: 'None of your members have personal training with you yet.',
  assigned: 'No members are assigned to you yet. The desk assigns members to trainers.',
  all: 'This gym has no members you can see yet.',
  attention: 'Nobody needs a call or a check-in right now.',
};

const skeleton = (
  <div className="divide-y divide-sep overflow-hidden rounded-[20px] bg-card shadow-[var(--shadow)]">
    {Array.from({ length: 6 }, (_, i) => (
      <div key={i} className="flex min-h-16 items-center gap-3 px-4 py-2.5">
        <div className="grow space-y-1.5"><Skeleton className="h-4 w-40" /><Skeleton className="h-3 w-56" /></div>
        <Skeleton className="h-6 w-16 rounded-full" />
      </div>
    ))}
  </div>
);

export default function Page() {
  const { session } = usePortal();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState<Filter>('assigned');
  const [q, setQ] = useState('');
  const [byPhone, setByPhone] = useState(false);
  const term = q.trim();
  const searching = term.length >= 2;
  const canAdd = !!session.perms?.includes('members');
  const list = useTrainerRpc<MemberRow[]>('trainer_members', { p_filter: filter, p_q: searching ? term : null });
  // Names this person can see, for "did you mean" when a search finds nothing (only fetched while searching).
  const known = useTrainerRpc<MemberRow[]>(searching ? 'trainer_members' : null, { p_filter: 'all', p_q: null });

  const search = (s: string) => { setQ(s); input.current?.focus(); };
  const noResults = (rows: MemberRow[]) => {
    const names = (known.data ?? rows).map((m) => m.name);
    const others = [
      ...(filter !== 'all' ? [{ label: 'Search all gym', onClick: () => setFilter('all') }] : []),
      ...(!byPhone && !/\d{6,}/.test(term) ? [{ label: 'Search by phone', onClick: () => { setByPhone(true); search(''); } }] : []),
      { label: 'Show all members', onClick: () => { setFilter('all'); setByPhone(false); setQ(''); } },
      ...(canAdd ? [{ label: 'Add as new member', onClick: () => router.push('/t/members/new/') }] : []),
    ];
    return (
      <Card>
        <NoResults
          query={term}
          fixes={suggestFixes(term, names).map((f) => ({ label: f, onClick: () => search(f) }))}
          others={others}
          tip="Search works on name, member number (like IT-1001) or phone. You only see members you are allowed to."
        />
      </Card>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-2">
        <h1 className="bc text-[40px] leading-none uppercase">Members</h1>
        {canAdd && <Link href="/t/members/new/" className={buttonClass('primary', 'sm')}>+ Add</Link>}
      </div>
      <Input
        ref={input} type="search" aria-label="Search members" value={q} onChange={(e) => setQ(e.target.value)}
        placeholder={byPhone ? '10-digit phone number' : 'Name, number or phone'} inputMode={byPhone ? 'tel' : undefined}
        hint={term.length === 1 ? 'Type at least 2 letters to search.' : undefined}
      />
      <ChipGroup ariaLabel="Show" options={FILTERS} value={filter} onChange={setFilter} className="flex-nowrap overflow-x-auto pb-1" />
      <Loaded q={list} skeleton={skeleton} home="/t/" offlineNote="You can still open members from this list; searches need a connection.">
        {(rows) => rows.length === 0 ? (searching ? noResults(rows) : (
          <Card>
            <EmptyState
              title="No members here"
              body={WHY_EMPTY[filter]}
              action={filter !== 'all'
                ? <button type="button" className={buttonClass('primary', 'sm')} onClick={() => setFilter('all')}>Show all gym</button>
                : canAdd ? <Link href="/t/members/new/" className={buttonClass('primary', 'sm')}>Add a member</Link> : undefined}
            />
          </Card>
        )) : (
          <ul aria-label="Members" className="divide-y divide-sep overflow-hidden rounded-[20px] bg-card shadow-[var(--shadow)]">
            {rows.map((m) => (
              <li key={m.id}>
                <Link href={`/t/member/?id=${m.id}`} className="flex min-h-16 items-center gap-3 px-4 py-2.5 no-underline">
                  <div className="min-w-0 grow">
                    <div className="truncate font-bold">{m.name}</div>
                    <div className="truncate text-xs text-mut">{m.no} · {m.plan ?? 'No plan'}{m.last_visit ? ` · last visit ${dayLabel(m.last_visit)}` : ''}</div>
                  </div>
                  <StatusTag status={m.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Loaded>
    </div>
  );
}
