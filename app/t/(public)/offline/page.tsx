import { GymOffline } from '@/components/shell/GymBound';

export const metadata = { title: 'Offline' };

/**
 * Trainer offline fallback (served by the service worker for pages never opened on this phone).
 * This page IS the offline state: what happened, that opened pages still work, and Try again.
 * States that can't happen: loading/slow/empty/no results/form/success/permission/session expiry — it loads nothing,
 * has no list, search or form, needs no sign-in, and is self-contained so it renders with no network at all.
 */
export default function Offline() {
  return <GymOffline app="trainer" />;
}
