'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { env } from '@/lib/env';
import { cachedGym, currentStaticSlug, fetchGymPublic, rememberSlug } from '@/lib/static-gym';
import type { GymPublic } from '@/lib/types';

export type GymState = { gym: GymPublic | null; status: 'loading' | 'ready' | 'missing' | 'error'; reload: () => void };

const Ctx = createContext<GymState>({ gym: null, status: 'missing', reload: () => {} });

export function useGym(): GymState {
  return useContext(Ctx);
}

/**
 * The gym this page belongs to. A server host knows it from the address and passes it in (`initial`); the static
 * site (GitHub Pages) works it out in the browser from ?gym= or the gym this phone used last, then loads its
 * branding. The last copy is kept on the phone so pages open offline and without a blank screen.
 */
export function GymProvider({ initial, children }: { initial: GymPublic | null; children: React.ReactNode }) {
  const fromServer = !env.staticSite;
  const [state, setState] = useState<Omit<GymState, 'reload'>>(
    fromServer ? { gym: initial, status: initial ? 'ready' : 'missing' } : { gym: null, status: 'loading' },
  );
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (fromServer) return;
    let live = true;
    const set = (v: Omit<GymState, 'reload'>) => {
      if (live) setState(v);
    };
    (async () => {
      const slug = currentStaticSlug();
      if (!slug) return set({ gym: null, status: 'missing' });
      const cached = cachedGym(slug);
      if (cached) set({ gym: cached, status: 'ready' });
      try {
        const g = await fetchGymPublic(slug);
        if (g) rememberSlug(slug);
        set({ gym: g, status: g ? 'ready' : 'missing' });
      } catch {
        if (!cached) set({ gym: null, status: 'error' });
      }
    })();
    return () => {
      live = false;
    };
  }, [fromServer, tick]);

  return <Ctx.Provider value={{ ...state, reload }}>{children}</Ctx.Provider>;
}
