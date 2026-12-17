import type { StaffContext } from './backend';
import type { AppKind } from '@/lib/types';

/**
 * Show "Choose where to go" when there is a real choice: roles in more than one gym, or (portal) an owner or
 * manager with several branches, who may pick all branches, one branch, or the front desk view.
 */
export function needsChooser(app: AppKind, slug: string, contexts: StaffContext[]): boolean {
  if (contexts.length > 1) return true;
  const here = contexts.find((c) => c.slug === slug);
  return app === 'admin' && !!here && (here.role === 'owner' || here.role === 'manager') && here.branch_ids.length > 1;
}
