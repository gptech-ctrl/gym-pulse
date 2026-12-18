'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { callRpc } from '@/lib/data/rpc';
import { env } from '@/lib/env';
import { readSiteInfo, type SiteInfo } from '@/lib/site/plans';

/** Live plans, trial length, sign-ups switch and support contact (site_info), loaded once for the whole home page. */
type State = { info: SiteInfo; status: 'loading' | 'ready' | 'error' };
const fallback = readSiteInfo(null);
const Ctx = createContext<State>({ info: fallback, status: 'loading' });

export function SiteInfoProvider({ children }: { children: React.ReactNode }) {
  const [s, setS] = useState<State>({ info: fallback, status: env.configured ? 'loading' : 'error' });
  useEffect(() => {
    if (!env.configured) return;
    let alive = true;
    callRpc<unknown>('admin', 'site_info', {}, { read: true }).then((r) => {
      if (alive) setS(r.ok ? { info: readSiteInfo(r.data), status: 'ready' } : { info: fallback, status: 'error' });
    });
    return () => { alive = false; };
  }, []);
  return <Ctx.Provider value={s}>{children}</Ctx.Provider>;
}

export const useSiteInfo = () => useContext(Ctx);

/** Trial length: the platform setting once loaded, 14 until then. */
export function TrialDays() {
  return <>{useSiteInfo().info.trialDays}</>;
}
