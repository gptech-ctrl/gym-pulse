'use client';

import { useDebounced } from '@/lib/states/debounce';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Input } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { StatusTag } from '@/components/ui/Tag';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import type { MemberList } from '@/components/portal/members/types';
import { branchArg } from '@/lib/portal/scope';
import { NoResults, Skeleton } from '@/components/ui/States';
import { errorCopy } from '@/lib/data/copy';
import { suggestFixes } from '@/lib/states/search';

/** Search modal: pick one member in the current branch scope. */
export function MemberPicker({ onPick, onClose }: { onPick: (id: string) => void; onClose: () => void }) {
  const { branch, setBranch, base } = usePortal();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const list = usePortalRpc<MemberList>(q.length >= 2 ? 'portal_members' : null, { p_branch: branchArg(branch), p_filter: 'all', p_q: q, p_limit: 20, p_offset: 0 });
  // Names seen in earlier results, so a typo can be matched to a real member ("Did you mean…").
  const [known, setKnown] = useState<string[]>([]);
  const rows = list.data?.rows;
  if (rows && rows.length && !known.includes(rows[0]!.name)) setKnown((k) => [...new Set([...rows.map((r) => r.name), ...k])].slice(0, 200));
  return (
    <Modal open onClose={onClose} title="Choose member">
      <Input aria-label="Search members" type="search" autoFocus placeholder="Name, member no. or phone" value={search} onChange={(e) => setSearch(e.target.value)} />
      <ul className="m-0 mt-2 max-h-[50vh] list-none divide-y divide-sep overflow-y-auto p-0">
        {q.length < 2 && <li className="py-3 text-sm text-mut">Type at least 2 letters.</li>}
        {q.length >= 2 && list.loading && !list.data && Array.from({ length: 3 }, (_, i) => <li key={i} className="py-3"><Skeleton className="h-4 w-2/3" /></li>)}
        {q.length >= 2 && list.error && !list.data && <li className="py-3 text-sm text-red">{errorCopy(list.error)} <button type="button" className="min-h-11 underline" onClick={list.reload}>Retry</button></li>}
        {q.length >= 2 && list.data?.rows.length === 0 && (
          <li>
            <NoResults
              query={q}
              fixes={suggestFixes(q, known).map((f) => ({ label: f, onClick: () => setSearch(f) }))}
              others={[
                ...(branch !== 'all' ? [{ label: 'Search all branches', onClick: () => setBranch('all') }] : []),
                { label: 'Add a new member', onClick: () => router.push(`${base}/members/?add=1`) },
              ]}
              tip="Search by first name, member number (like IT-1001) or the last digits of the phone."
            />
          </li>
        )}
        {q.length >= 2 && list.data?.rows.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => onPick(r.id)} className="flex min-h-12 w-full items-center justify-between gap-2 py-2 text-left">
              <span><b>{r.name}</b><span className="block text-xs text-mut">{r.no} · {r.phone}</span></span>
              <StatusTag status={r.status} />
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
