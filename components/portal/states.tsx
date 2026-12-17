'use client';

import { useCallback, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/States';
import { errorCopy, fieldOf } from '@/lib/data/copy';

/*
 * Owner-portal state helpers: skeletons shaped like the real pages, the offline wording for actions that are
 * deliberately not queued, and per-field error state for forms.
 */

/** A table: a header line, then rows. */
export function TableSkeleton({ rows = 6, filters = false }: { rows?: number; filters?: boolean }) {
  return (
    <>
      {filters && <Skeleton className="h-11 w-full max-w-[520px]" />}
      <Card pad={false} className="space-y-0 overflow-hidden">
        <div className="flex gap-4 border-b border-sep px-4 py-3">
          <Skeleton className="h-3 w-1/4" /><Skeleton className="h-3 w-1/6" /><Skeleton className="h-3 w-1/6" /><Skeleton className="h-3 w-1/6" />
        </div>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-sep px-4 py-3 last:border-0">
            <div className="w-1/4 space-y-1.5"><Skeleton className="h-3.5 w-full" /><Skeleton className="h-2.5 w-2/3" /></div>
            <Skeleton className="h-3 w-1/6" /><Skeleton className="h-3 w-1/6" /><Skeleton className="h-5 w-16 rounded-full" />
          </div>
        ))}
      </Card>
    </>
  );
}

/** Stat tiles, then a chart block (dashboards and reports). */
export function StatsSkeleton({ tiles = 4, chart = true }: { tiles?: number; chart?: boolean }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Array.from({ length: tiles }, (_, i) => <Skeleton key={i} className="h-[92px] rounded-2xl" />)}
      </div>
      {chart && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]">
          <Skeleton className="h-56 rounded-2xl" />
          <Skeleton className="h-56 rounded-2xl" />
        </div>
      )}
    </>
  );
}

/** A grid of cards (approvals, events, plans, branches). */
export function CardsSkeleton({ cards = 4, lines = 3 }: { cards?: number; lines?: number }) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {Array.from({ length: cards }, (_, i) => (
        <Card key={i} className="space-y-2">
          <div className="flex justify-between"><Skeleton className="h-4 w-1/3" /><Skeleton className="h-5 w-16 rounded-full" /></div>
          {Array.from({ length: lines }, (_, j) => <Skeleton key={j} className={j === lines - 1 ? 'h-3 w-1/2' : 'h-3 w-full'} />)}
        </Card>
      ))}
    </div>
  );
}

/** A form: labelled fields, then a button. */
export function FormSkeleton({ fields = 4 }: { fields?: number }) {
  return (
    <Card className="space-y-4">
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="space-y-1.5"><Skeleton className="h-3 w-24" /><Skeleton className="h-[46px] w-full rounded-[14px]" /></div>
      ))}
      <Skeleton className="h-[46px] w-40 rounded-2xl" />
    </Card>
  );
}

/** A list of rows inside one card (activity, payments, feedback). */
export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <Card pad={false}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-3 border-b border-sep px-4 py-3 last:border-0">
          <div className="w-2/3 space-y-1.5"><Skeleton className="h-3.5 w-full" /><Skeleton className="h-2.5 w-1/2" /></div>
          <Skeleton className="h-3 w-12" />
        </div>
      ))}
    </Card>
  );
}

/**
 * Offline copy for portal actions. They are not saved for later on purpose: money, members and staff changes
 * must be checked by the server at the moment they happen (receipt numbers, balances, who is allowed).
 */
export function portalActionError(code: string, what = 'This change'): string {
  if (code === 'offline') {
    return `You're offline. ${what} isn't saved for later, because the server has to check it when it happens. Connect to Wi-Fi or mobile data and try again — what you typed is still here.`;
  }
  return errorCopy(code);
}

/** Field-level errors for a form: `set` a message under one field, or `fromServer` to place a server code. */
export function useFieldErrors<K extends string>() {
  const [errors, setErrors] = useState<Partial<Record<K, string>>>({});
  const set = useCallback((field: K, msg: string | undefined) => setErrors((e) => ({ ...e, [field]: msg })), []);
  const clear = useCallback(() => setErrors({}), []);
  /** Puts a server error under its field (via fieldOf, or `map` for page-specific codes); false if it isn't a field error. */
  const fromServer = useCallback((code: string, map: Partial<Record<string, K>> = {}) => {
    const f = (map[code] ?? fieldOf(code)) as K | undefined;
    if (!f) return false;
    setErrors((e) => ({ ...e, [f]: errorCopy(code) }));
    return true;
  }, []);
  return { errors, set, clear, fromServer, setErrors, has: Object.values(errors).some(Boolean) };
}
