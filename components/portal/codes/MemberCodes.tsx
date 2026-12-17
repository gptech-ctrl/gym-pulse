'use client';

import { useDebounced } from '@/lib/states/debounce';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { NoResults, Skeleton, doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { portalActionError } from '@/components/portal/states';
import { suggestFixes } from '@/lib/states/search';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import type { MemberList } from '@/components/portal/members/types';
import { callRpc } from '@/lib/data/rpc';
import { errorCopy } from '@/lib/data/copy';
import { branchArg } from '@/lib/portal/scope';
import { NewCode } from './NewCode';

/** Find a member, then give/renew their app code or sign them out of their phones. */
export function MemberCodes({ title = 'Give or reset a code' }: { title?: string }) {
  const { branch, app, setBranch, base } = usePortal();
  const router = useRouter();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState<Record<string, string>>({});
  const q = useDebounced(search.trim());
  const list = usePortalRpc<MemberList>(q.length >= 2 ? 'portal_members' : null, { p_branch: branchArg(branch), p_filter: 'all', p_q: q, p_limit: 10, p_offset: 0 });
  const [known, setKnown] = useState<string[]>([]);
  const rows = list.data?.rows;
  if (rows && rows.length && !known.includes(rows[0]!.name)) setKnown((k) => [...new Set([...rows.map((r) => r.name), ...k])].slice(0, 200));
  const run = async (fn: string, id: string, done?: React.ReactNode) => {
    const r = await callRpc<string>(app, fn, { p_member: id });
    if (!r.ok) return r.error === 'signed_out' ? undefined : toast({ text: portalActionError(r.error, fn === 'issue_member_code' ? 'A new code' : 'Signing out phones') });
    if (done) toast({ text: done });
    if (fn === 'issue_member_code') setShown((s) => ({ ...s, [id]: r.data }));
    list.reload();
  };
  return (
    <Card className="space-y-2">
      <SectionLabel>{title}</SectionLabel>
      <Input aria-label="Find a member" type="search" placeholder="Name, member no. or phone" value={search} onChange={(e) => setSearch(e.target.value)} />
      <ul className="m-0 list-none divide-y divide-sep p-0">
        {q.length < 2 && <li className="py-2 text-sm text-mut">Type at least 2 letters of a name, member number or phone.</li>}
        {q.length >= 2 && list.loading && !list.data && Array.from({ length: 2 }, (_, i) => <li key={i} className="py-3"><Skeleton className="h-4 w-2/3" /></li>)}
        {q.length >= 2 && list.error && !list.data && list.error !== 'signed_out' && (
          <li className="py-2 text-sm text-red">{errorCopy(list.error)} <button type="button" className="min-h-11 font-semibold underline" onClick={list.reload}>Try again</button></li>
        )}
        {q.length >= 2 && list.data?.rows.length === 0 && (
          <li>
            <NoResults query={q}
              fixes={suggestFixes(q, known).map((f) => ({ label: f, onClick: () => setSearch(f) }))}
              others={[
                ...(branch !== 'all' ? [{ label: 'Search all branches', onClick: () => setBranch('all') }] : []),
                { label: 'Clear the search', onClick: () => setSearch('') },
                ...(app === 'admin' ? [{ label: 'Add a new member', onClick: () => router.push(`${base}/members/?add=1`) }] : []),
              ]}
              tip="Search by first name, member number (like IT-1001) or the last digits of the phone." />
          </li>
        )}
        {q.length >= 2 && list.data?.rows.map((m) => (
          <li key={m.id} className="py-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span><b>{m.name}</b> · {m.no} · {m.code_last2 ? `••••${m.code_last2} · ${m.devices ?? 0} phone${m.devices === 1 ? '' : 's'}` : 'No code'}</span>
              <span className="flex gap-2">
                <Button size="sm" variant="line" onClick={() => run('issue_member_code', m.id)}>{m.code_last2 ? 'New code' : 'Give code'}</Button>
                {!!m.devices && <Button size="sm" variant="ghost" onClick={() => run('reset_member_devices', m.id, doneText(`${m.name} signed out of their phones.`, 'They sign in again with their code.'))}>Sign out phones</Button>}
              </span>
            </div>
            {shown[m.id] && <NewCode code={shown[m.id]!} name={m.name} phone={m.phone} />}
          </li>
        ))}
      </ul>
    </Card>
  );
}
