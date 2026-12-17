'use client';

import { HqAuthGate } from '@/components/hq/HqAuthGate';
import { HqShell } from '@/components/hq/HqShell';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <HqAuthGate><HqShell>{children}</HqShell></HqAuthGate>;
}
