'use client';

import { createContext, useContext } from 'react';
import { useRpc } from '@/lib/data/rpc';
import type { Session } from '@/lib/auth/backend';
import type { BranchScope } from '@/lib/portal/scope';
import type { AppKind } from '@/lib/types';

/** `app` picks the signed-in session (Gym admin portal or trainer app); `base` is that app's path prefix for links. */
export type Portal = BranchScope & { session: Session; slug: string; gymName: string; app: AppKind; base: string };
export const PortalContext = createContext<Portal | null>(null);

export function usePortal(): Portal {
  const p = useContext(PortalContext);
  if (!p) throw new Error('usePortal outside PortalShell');
  return p;
}

/** Portal page data through an RPC (see lib/data/rpc.ts). */
export function usePortalRpc<T>(fn: string | null, args: Record<string, unknown> = {}) {
  const app = useContext(PortalContext)?.app ?? 'admin';
  return useRpc<T>(app, fn, args);
}

/** The signed-in staff member's gym id (folder for uploads). */
export function useGymId(): string | null {
  const { session, slug } = usePortal();
  return session.contexts?.find((c) => c.slug === slug)?.gym_id ?? session.contexts?.[0]?.gym_id ?? null;
}
