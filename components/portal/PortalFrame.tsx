'use client';

import { usePathname } from 'next/navigation';
import { PortalShell } from './PortalShell';

/** Every signed-in portal page gets the shell, except the "Choose where to go" step. */
export function PortalFrame({ gymName, children }: { gymName: string; children: React.ReactNode }) {
  if (usePathname().startsWith('/admin/choose')) return <>{children}</>;
  return <PortalShell gymName={gymName}>{children}</PortalShell>;
}
