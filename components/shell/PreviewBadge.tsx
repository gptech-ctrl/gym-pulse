'use client';

import { useEffect, useState } from 'react';
import { previewEnabled, previewState, type PreviewState } from '@/lib/states/preview';

/** Dev only: a corner badge while a ?state= preview is on, with a way to turn it off. */
export function PreviewBadge() {
  const [state, setState] = useState<PreviewState | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the address bar once, after hydration
  useEffect(() => setState(previewState()), []);
  if (!previewEnabled || !state) return null;
  const off = () => {
    const u = new URL(location.href);
    u.searchParams.set('state', 'off');
    location.replace(u);
  };
  return (
    <div className="fixed right-2 bottom-24 z-50 flex items-center gap-2 rounded-full bg-[#16181D] px-3 py-1 text-xs font-bold text-volt shadow-lg">
      Preview: {state}
      <button type="button" className="min-h-8 underline" onClick={off}>off</button>
    </div>
  );
}
