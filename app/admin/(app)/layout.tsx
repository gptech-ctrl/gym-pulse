import { GymAppGate } from '@/components/shell/GymBound';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <GymAppGate app="admin">{children}</GymAppGate>;
}
