import { GymOffline } from '@/components/shell/GymBound';

export const metadata = { title: 'Offline' };

/** Member offline fallback (states and what can't happen: see MemberOffline). */
export default function Offline() {
  return <GymOffline app="member" />;
}
