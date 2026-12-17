'use client';

import { useDebounced } from '@/lib/states/debounce';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { BranchChips, Loaded, PageGate, PageHeader } from '@/components/portal/Page';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { MemberForm } from '@/components/portal/members/MemberForm';
import { MemberPanel } from '@/components/portal/members/MemberPanel';
import { FILTERS, type Filter, type MemberList, type MemberRow } from '@/components/portal/members/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { Input } from '@/components/ui/Field';
import { EmptyState, NoResults } from '@/components/ui/States';
import { Table } from '@/components/ui/Table';
import { StatusTag } from '@/components/ui/Tag';
import { formatINR } from '@/lib/money';
import { can } from '@/lib/portal/perms';
import { branchArg } from '@/lib/portal/scope';
import { TableSkeleton } from '@/components/portal/states';
import { suggestFixes } from '@/lib/states/search';

const PAGE = 20;
const day = (iso: string | null) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—');

/**
 * Members. Built: loading (table skeleton), slow, error, offline, permission, session expired (Loaded); empty (no
 * members yet → Add member); no results (typo fixes from names already loaded, all statuses, all branches, add new);
 * validation and success live in the Add/Edit form and the member panel.
 */
export default function MembersPage() {
  return <PageGate perm="members"><Suspense><Members /></Suspense></PageGate>;
}

function Members() {
  const { session, branch, setBranch } = usePortal();
  const router = useRouter();
  const params = useSearchParams();
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(params.get('member'));
  const [adding, setAdding] = useState(params.get('add') === '1');
  const list = usePortalRpc<MemberList>('portal_members', { p_branch: branchArg(branch), p_filter: filter, p_q: q || null, p_limit: PAGE, p_offset: page * PAGE });
  const money = can(session, 'collect') || can(session, 'reports');
  // Names from the last page that had rows, for "did you mean" when a search finds nothing.
  const [known, setKnown] = useState<string[]>([]);
  const rows = list.data?.rows;
  if (rows && rows.length && rows[0]!.name !== known[0]) setKnown(rows.map((r) => r.name));

  return (
    <>
      <PageHeader eyebrow="Members" title="Members" actions={can(session, 'members') && <Button size="sm" onClick={() => setAdding(true)}>Add member</Button>} />
      <BranchChips />
      <Input aria-label="Search members" type="search" placeholder="Search name, member no. or phone" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} />
      <ChipGroup ariaLabel="Status" value={filter} onChange={(f) => { setFilter(f); setPage(0); }} options={FILTERS} />
      <Loaded q={list} skeleton={<TableSkeleton rows={8} />} home="/admin/" offlineNote="You can look members up in this list; adding, editing and collecting need a connection.">{(d) => (
        <Card pad={false}>
          {d.rows.length === 0 ? (
            q || filter !== 'all' ? (
              <NoResults
                query={q || FILTERS.find((f) => f.value === filter)?.label || filter}
                fixes={suggestFixes(q, known).map((w) => ({ label: w, onClick: () => { setSearch(w); setPage(0); } }))}
                others={[
                  ...(filter !== 'all' ? [{ label: 'All statuses', onClick: () => { setFilter('all'); setPage(0); } }] : []),
                  ...(branch !== 'all' && (session.branches?.length ?? 0) > 1 ? [{ label: 'Search all branches', onClick: () => setBranch('all') }] : []),
                  ...(q ? [{ label: 'Clear search', onClick: () => setSearch('') }] : []),
                  ...(can(session, 'members') ? [{ label: 'Add as a new member', onClick: () => setAdding(true) }] : []),
                ]}
                tip="Search works on name, member number (like IT-1001) or any part of the phone number."
              />
            ) : (
              <EmptyState title="No members yet" body="Members you add here can sign in to the member app and check in with the QR code." action={can(session, 'members') ? <Button size="sm" onClick={() => setAdding(true)}>Add your first member</Button> : undefined} />
            )
          ) : (
            <Table<MemberRow> caption="Members" rows={d.rows} rowKey={(r) => r.id} onRowClick={(r) => setOpen(r.id)}
              cardBelow={(r) => (
                <button type="button" className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left">
                  <span><b>{r.name}</b><span className="block text-xs text-mut">{r.no} · {r.plan ?? 'No plan'} · till {day(r.ends_on)}</span></span>
                  <StatusTag status={r.status} />
                </button>
              )}
              columns={[
                { key: 'name', header: 'Member', cell: (r) => <button type="button" className="text-left"><b>{r.name}</b><span className="block text-xs text-mut">{r.no} · {r.phone}</span></button> },
                { key: 'plan', header: 'Plan', cell: (r) => r.plan ?? '—' },
                { key: 'ends', header: 'Valid till', cell: (r) => day(r.ends_on) },
                { key: 'status', header: 'Status', cell: (r) => <StatusTag status={r.status} /> },
                ...(money ? [{ key: 'bal', header: 'Balance', numeric: true, cell: (r: MemberRow) => (r.balance_paise ? formatINR(r.balance_paise) : '—') }] : []),
                { key: 'trainer', header: 'Trainer', cell: (r) => r.trainer ?? '—' },
                ...(session.branches && session.branches.length > 1 ? [{ key: 'branch', header: 'Branch', cell: (r: MemberRow) => r.branch }] : []),
              ]} />
          )}
          <div className="flex items-center justify-between gap-2 px-4 py-3 text-sm text-mut">
            <span>{d.total} member{d.total === 1 ? '' : 's'}</span>
            {d.total > PAGE && (
              <span className="flex gap-2">
                <Button size="sm" variant="line" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
                <Button size="sm" variant="line" disabled={(page + 1) * PAGE >= d.total} onClick={() => setPage(page + 1)}>Next</Button>
              </span>
            )}
          </div>
        </Card>
      )}</Loaded>
      {open && <MemberPanel id={open} onClose={() => setOpen(null)} onChanged={list.reload} />}
      {adding && (
        <MemberForm open onClose={() => setAdding(false)} onSaved={({ id, planId }) => {
          setAdding(false);
          list.reload();
          if (planId && can(session, 'collect')) router.push(`/admin/collect/?member=${id}&plan=${planId}`);
          else setOpen(id);
        }} />
      )}
    </>
  );
}
