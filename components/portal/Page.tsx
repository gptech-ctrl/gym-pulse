'use client';

import { useState } from 'react';
import type { PermKey } from '@/lib/portal/perms';
import { can, isDeskRole } from '@/lib/portal/perms';
import { cn } from '@/lib/cn';
import { chipClass } from '@/components/ui/ChipGroup';
import { Card } from '@/components/ui/Card';
import { EmptyState, LoadError, NoAccessState, SLOW_AFTER, Skeleton, SlowNotice, useElapsed } from '@/components/ui/States';
import { usePortal } from './PortalContext';

/** Page title block: small eyebrow, big condensed title, actions on the right. */
export function PageHeader({ eyebrow, title, actions }: { eyebrow?: string; title: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        {eyebrow && <div className="text-xs font-bold text-mut">{eyebrow}</div>}
        <h1 className="bc text-[40px] leading-none uppercase">{title}</h1>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Branch filter chips: each branch + All branches (only when the user has more than one). */
export function BranchChips() {
  const { session, branch, setBranch } = usePortal();
  const branches = session.branches ?? [];
  if (branches.length < 2) return null;
  const opts = [...branches.map((b) => ({ value: b.id, label: b.name })), { value: 'all', label: 'All branches' }];
  return (
    <div role="radiogroup" aria-label="Branch" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
      {opts.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={branch === o.value} className={chipClass(branch === o.value)} onClick={() => setBranch(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Route guard for a portal page (the RPCs refuse anyway). */
export function PageGate({ perm, deskOnly, children }: { perm?: PermKey; deskOnly?: boolean; children: React.ReactNode }) {
  const { session } = usePortal();
  if ((perm && !can(session, perm)) || (deskOnly && !isDeskRole(session.role))) return <NoAccess />;
  return <>{children}</>;
}

export function NoAccess() {
  const { base } = usePortal();
  return (
    <Card className="mt-6">
      <NoAccessState home={base.endsWith('/') ? base : `${base}/`} />
    </Card>
  );
}

type Q<T> = { data?: T; error?: string; loading: boolean; offline: boolean; savedAt?: number; reload: () => void; requestKey?: string; saved?: () => { data: T; savedAt?: number } | undefined };

export type EmptySpec<T> = {
  /** True when the loaded data has nothing to show. */
  when: (d: T) => boolean;
  title: string;
  /** Why it's empty (can use the loaded data, e.g. the trainer's name). */
  body: string | ((d: T) => string);
  /** The one next step (a button or link). */
  action?: React.ReactNode;
};

const time = (t: number) => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

/**
 * Every load state of a page, from one useRpc answer:
 * loading → a skeleton in the page's shape (`skeleton`: a count of blocks, or your own shape);
 * slow (after 3 s) → steps with the seconds so far, and "Show saved copy" when this device has one;
 * empty → why, and one next step (`empty`); error → what happened, how to fix it, Retry and another way (`other`);
 * offline → the saved copy stays, with a note on what still works (`offlineNote`);
 * permission denied → why, and a way back home; session expired → handed to the shell (it keeps what was typed).
 */
export function Loaded<T>({ q, children, skeleton = 3, empty, offlineNote, other, home }: {
  q: Q<T>;
  children: (d: T) => React.ReactNode;
  skeleton?: number | React.ReactNode;
  empty?: EmptySpec<T>;
  offlineNote?: string;
  other?: React.ReactNode;
  home?: string;
}) {
  const [savedShown, setSavedShown] = useState<{ data: T; savedAt?: number } | null>(null);
  const waiting = q.data === undefined && !q.error;
  const seconds = useElapsed(q.requestKey ?? 'load', waiting);
  const saved = waiting && seconds >= SLOW_AFTER ? q.saved?.() : undefined;
  const shown = q.data !== undefined ? q.data : waiting ? savedShown?.data : undefined;

  if (q.error === 'forbidden' && q.data === undefined) return <Card><NoAccessState home={home ?? '/'} /></Card>;
  if (q.error === 'signed_out') {
    return <Card><div role="status" className="px-5 py-6 text-center text-sm text-mut">Your session expired. Taking you to sign-in — you&apos;ll come back here, and anything you typed is kept.</div></Card>;
  }
  return (
    <>
      {q.offline && q.data !== undefined && (
        <div role="status" className="rounded-xl bg-orat px-3 py-2 text-sm font-semibold text-ora">
          You&apos;re offline — showing what was last loaded{q.savedAt ? ` at ${time(q.savedAt)}` : ''}. {offlineNote ?? 'Reading still works; changes need a connection.'}
          <button type="button" className="ml-1 min-h-11 underline" onClick={q.reload}>Retry</button>
        </div>
      )}
      {waiting && savedShown && (
        <div role="status" className="rounded-xl bg-tint px-3 py-2 text-sm font-semibold">
          Slow connection — showing the copy saved {savedShown.savedAt ? `at ${time(savedShown.savedAt)}` : 'on this device'} while the latest loads ({seconds} s).
        </div>
      )}
      {shown !== undefined ? (
        empty && empty.when(shown) ? (
          <Card><EmptyState title={empty.title} body={typeof empty.body === 'function' ? empty.body(shown) : empty.body} action={empty.action} /></Card>
        ) : (
          children(shown)
        )
      ) : q.error ? (
        <Card><LoadError code={q.error} onRetry={q.reload} other={other} /></Card>
      ) : (
        <div className="space-y-3" aria-busy="true" aria-label="Loading">
          {seconds >= SLOW_AFTER && (
            <SlowNotice seconds={seconds} savedAt={saved?.savedAt} onShowSaved={saved ? () => setSavedShown(saved) : undefined} />
          )}
          {typeof skeleton === 'number'
            ? Array.from({ length: skeleton }, (_, i) => <Skeleton key={i} className={cn('h-24', i === 0 && 'h-16')} />)
            : skeleton}
        </div>
      )}
    </>
  );
}
