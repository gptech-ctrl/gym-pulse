'use client';

import { useSyncExternalStore } from 'react';

const noop = () => () => {};
/** false during SSR and the hydration pass, true after: keeps submit buttons off until handlers exist. */
export function useHydrated(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}
