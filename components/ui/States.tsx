'use client';

import { useEffect, useState } from 'react';
import { withBase } from '@/lib/base-path';
import { cn } from '@/lib/cn';
import { explainLoad } from '@/lib/data/copy';
import { buttonClass } from './Button';

/** Nothing here yet: say why, then one next step (`action`). */
export function EmptyState({ title, body, action }: { title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="px-6 py-7 text-center text-mut">
      <div className="font-extrabold text-ink">{title}</div>
      {body && <div className="mt-1 text-sm">{body}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" data-skeleton="" className={cn('animate-pulse rounded-xl bg-fill', className)} />;
}

/** An action failed: the message (what happened and what to do), Try again, and optionally another way. */
export function ErrorState({ message, onRetry, other }: { message: string; onRetry?: () => void; other?: React.ReactNode }) {
  return (
    <div role="alert" className="rounded-2xl bg-redt px-4 py-3 text-sm font-semibold text-red">
      {message}
      {onRetry && (
        <button type="button" onClick={onRetry} className="ml-2 min-h-11 px-1 underline">Try again</button>
      )}
      {other && <span className="ml-2">{other}</span>}
    </div>
  );
}

/** A page couldn't load: what happened, how to fix it, Retry, and another way. */
export function LoadError({ code, onRetry, other }: { code: string; onRetry: () => void; other?: React.ReactNode }) {
  const e = explainLoad(code);
  return (
    <div role="alert" className="px-5 py-6 text-center">
      <div className="font-extrabold text-ink">{e.what}</div>
      <div className="mt-1 text-sm text-mut">{e.fix}</div>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className={buttonClass('primary', 'sm')} onClick={onRetry}>Retry</button>
        {other ?? <button type="button" className={buttonClass('line', 'sm')} onClick={() => location.reload()}>Reload the page</button>}
      </div>
    </div>
  );
}

/** The server refused this account: why, and a way back. */
export function NoAccessState({ home, who = 'the gym admin' }: { home: string; who?: string }) {
  return (
    <div role="alert" className="px-5 py-6 text-center">
      <div className="font-extrabold text-ink">Your account can&apos;t open this page</div>
      <div className="mt-1 text-sm text-mut">It needs a permission your role doesn&apos;t have. Ask {who} to give it to you if you need it.</div>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <a className={buttonClass('primary', 'sm')} href={withBase(home)}>Go to the home page</a>
      </div>
    </div>
  );
}

/** Seconds the request named `key` has been running, ticking once a second (0 when not running). */
export function useElapsed(key: string | undefined, running: boolean): number {
  const [t, setT] = useState<{ key?: string; n: number }>({ n: 0 });
  useEffect(() => {
    if (!running) return;
    const start = Date.now();
    const id = setInterval(() => setT({ key, n: Math.floor((Date.now() - start) / 1000) }), 1000);
    return () => clearInterval(id);
  }, [key, running]);
  return running && t.key === key ? t.n : 0;
}

export const SLOW_AFTER = 3;

/** Slow connection: real steps with the seconds so far, and the lighter option (the copy saved on this device). */
export function SlowNotice({ seconds, savedAt, onShowSaved }: { seconds: number; savedAt?: number; onShowSaved?: () => void }) {
  const step = (done: boolean, active: boolean, text: string) => (
    <li className="flex items-center gap-2">
      <span aria-hidden className={cn('grid h-5 w-5 place-items-center rounded-full text-[11px] font-black', done ? 'bg-grnt text-grn' : active ? 'animate-pulse bg-tint text-ink' : 'bg-fill text-mut')}>{done ? '✓' : '•'}</span>
      <span className={cn(active && 'font-bold')}>{text}</span>
    </li>
  );
  return (
    <div role="status" className="rounded-2xl bg-tint px-4 py-3 text-sm">
      <div className="font-extrabold">Slow connection</div>
      <ol className="mt-2 space-y-1">
        {step(true, false, 'Request sent')}
        {step(false, true, `Waiting for the gym's server (${seconds} s)`)}
        {step(false, false, 'Show the page')}
      </ol>
      {onShowSaved ? (
        <div className="mt-2">
          A copy from {savedAt ? new Date(savedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'your last visit'} is on this device.{' '}
          <button type="button" className="min-h-11 font-extrabold underline" onClick={onShowSaved}>Show saved copy</button>
        </div>
      ) : (
        <div className="mt-2 text-mut">Tip: mobile data is often faster than a busy Wi-Fi.</div>
      )}
    </div>
  );
}

/** A search with nothing found: likely fixes and other searches, never a dead end. */
export function NoResults({ query, fixes = [], others = [], tip }: {
  query: string;
  fixes?: { label: string; onClick: () => void }[];
  others?: { label: string; onClick: () => void }[];
  tip?: string;
}) {
  return (
    <div role="status" className="px-5 py-6 text-center">
      <div className="font-extrabold text-ink">Nothing matches “{query}”</div>
      {fixes.length > 0 && (
        <div className="mt-2 text-sm">
          Did you mean{' '}
          {fixes.map((f, i) => (
            <span key={f.label}>
              {i > 0 && ', '}
              <button type="button" className="min-h-11 font-extrabold underline" onClick={f.onClick}>{f.label}</button>
            </span>
          ))}
          ?
        </div>
      )}
      {others.length > 0 && (
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {others.map((o) => <button key={o.label} type="button" className={buttonClass('line', 'sm')} onClick={o.onClick}>{o.label}</button>)}
        </div>
      )}
      {tip && <div className="mt-2 text-sm text-mut">{tip}</div>}
    </div>
  );
}

/** Toast text for a finished action: what was done, then what happens next. */
export function doneText(done: string, next: string): React.ReactNode {
  return <><b>{done}</b> {next}</>;
}
