'use client';

import { useSyncExternalStore } from 'react';

const subscribe = (cb: () => void) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => { window.removeEventListener('online', cb); window.removeEventListener('offline', cb); };
};

/** True while the browser says it has a connection (always true on the server). */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

/**
 * Offline, for an action that is NOT saved to send later: why it isn't queued, and what to do instead.
 * Shown only while offline; what the person typed stays in the form.
 */
export function NotQueued({ why, instead }: { why: string; instead: string }) {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="rounded-xl bg-orat px-3 py-2 text-sm font-semibold text-ora">
      You&apos;re offline. {why} {instead}
    </div>
  );
}
