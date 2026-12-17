'use client';

import { useState } from 'react';
import { usePortal } from '@/components/portal/PortalContext';
import { callRpc, useRpc } from '@/lib/data/rpc';

type Announcement = { id: string; title: string; body: string | null; sent_at: string };

/** GymPulse announcements for the gym admin (last 60 days); Dismiss hides one for good. */
export function HqAnnouncementBanner() {
  const { session, slug } = usePortal();
  const q = useRpc<Announcement[]>('admin', session.role === 'owner' && !session.support ? 'gym_announcements' : null, { p_slug: slug });
  const [gone, setGone] = useState<string[]>([]);
  const a = (q.data ?? []).find((x) => !gone.includes(x.id));
  if (!a) return null;
  return (
    <section aria-label="GymPulse announcement" className="flex items-start justify-between gap-3 rounded-2xl bg-tint px-4 py-3 text-sm">
      <div className="min-w-0">
        <div className="text-[11px] font-extrabold tracking-wider text-mut uppercase">From GymPulse</div>
        <div className="font-bold">{a.title}</div>
        {a.body && <p className="m-0 mt-0.5 whitespace-pre-line text-ink2">{a.body}</p>}
      </div>
      <button type="button" className="shrink-0 rounded-xl px-2 py-1 text-sm font-bold underline"
        onClick={() => { setGone((g) => [...g, a.id]); void callRpc('admin', 'dismiss_announcement', { p_id: a.id }); }}>Dismiss</button>
    </section>
  );
}
