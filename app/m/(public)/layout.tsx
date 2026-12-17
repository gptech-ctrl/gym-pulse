import { GymPublicGate } from '@/components/shell/GymBound';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <GymPublicGate app="member">{children}</GymPublicGate>;
}
