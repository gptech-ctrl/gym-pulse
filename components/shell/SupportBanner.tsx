'use client';

import { useEffect } from 'react';
import { withBase } from '@/lib/base-path';
import { usePathname } from 'next/navigation';
import type { Session } from '@/lib/auth/backend';
import { timeLabel } from '@/lib/dates';
import { hqRpc } from '@/lib/hq/rpc';
import { setSupportView } from '@/lib/supabase/client';

/** Shown while GymPulse support views a gym (read-only, 30 minutes); each page opened is written to the audit log. */
export function SupportBanner({ session }: { session: Session }) {
  const path = usePathname();
  const on = !!session.support;
  useEffect(() => {
    if (on) void hqRpc('hq_support_page', { p_path: path });
  }, [on, path]);
  if (!on) return null;
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-skyt px-4 py-3 text-sm">
      <span><b className="text-sky">GymPulse support view.</b> Read-only{session.supportExpiresAt ? ` · ends at ${timeLabel(session.supportExpiresAt)}` : ''}. The gym sees this visit in its Activity log.</span>
      <button type="button" className="shrink-0 font-bold underline" onClick={async () => {
        await hqRpc('hq_end_support');
        setSupportView(false);
        location.replace(withBase('/hq/gyms/'));
      }}>End support view</button>
    </div>
  );
}
