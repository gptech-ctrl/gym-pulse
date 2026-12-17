import { GymOffline } from '@/components/shell/GymBound';

export const metadata = { title: 'Offline' };

/**
 * Shown by the service worker when a page that was never cached is opened offline.
 * States that can't happen here: everything but offline — it is the offline state, with a Try again button.
 */
export default function Offline() {
  return <GymOffline app="admin" />;
}
