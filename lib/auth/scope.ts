import type { AppKind } from '@/lib/types';

/** Where a staff member chose to work after signing in ("Owner · all branches", "Front desk view"…). */
export type Scope = { gymSlug: string; branchId: string | null; view: 'full' | 'desk' };

const key = (app: AppKind) => `gp-scope-${app}`;

export function saveScope(app: AppKind, s: Scope) {
  localStorage.setItem(key(app), JSON.stringify(s));
}

export function loadScope(app: AppKind): Scope | null {
  try {
    return JSON.parse(localStorage.getItem(key(app)) ?? 'null') as Scope | null;
  } catch {
    return null;
  }
}
