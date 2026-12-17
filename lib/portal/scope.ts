'use client';

import { useCallback, useState } from 'react';
import type { Branch } from '@/lib/auth/backend';
import { loadScope, saveScope } from '@/lib/auth/scope';

export type BranchScope = { branch: string | 'all'; view: 'full' | 'desk'; setBranch: (b: string | 'all') => void };

/** Pick a valid branch: the saved one if still allowed, else All (several branches) or the only one. */
export function resolveBranch(saved: string | null | undefined, branches: Branch[]): string | 'all' {
  if (saved && branches.some((b) => b.id === saved)) return saved;
  return branches.length === 1 ? branches[0]!.id : 'all';
}

/** Branch filter shared by every portal page, seeded from the "Choose where to go" screen. */
export function useBranchScope(slug: string, branches: Branch[]): BranchScope {
  // Mounted only on the client, after the session is known (AuthGate), so localStorage is available.
  const [saved, setSaved] = useState(() => (typeof window === 'undefined' ? null : loadScope('admin')));
  const view = saved?.view ?? 'full';
  const branch = resolveBranch(saved?.branchId, branches);
  const setBranch = useCallback(
    (b: string | 'all') => {
      const next = { gymSlug: slug, branchId: b === 'all' ? null : b, view };
      saveScope('admin', next);
      setSaved(next);
    },
    [slug, view],
  );
  return { branch, view, setBranch };
}

/** RPC argument for the filter: null = every branch the caller may see. */
export const branchArg = (b: string | 'all') => (b === 'all' ? null : b);
