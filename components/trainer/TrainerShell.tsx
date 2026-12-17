'use client';

import { usePathname } from 'next/navigation';
import { useAuth } from '@/components/auth/AuthGate';
import { PortalContext } from '@/components/portal/PortalContext';
import { TrainerNav } from './TrainerNav';
import { useChecklistSync } from './outbox';

const noop = () => {};

/**
 * Trainer app frame: fixed bottom nav (trainer or housekeeping tabs) and a PortalContext so the shared
 * portal forms (add member, collect, codes) run here against the trainer session and /t/ links.
 */
export function TrainerShell({ gymName, children }: { gymName: string; children: React.ReactNode }) {
  const { session, slug } = useAuth();
  const s = session!;
  const path = usePathname();
  useChecklistSync(s.userId);
  const bare = path.startsWith('/t/choose');
  return (
    <PortalContext.Provider value={{ branch: 'all', view: 'full', setBranch: noop, session: s, slug, gymName, app: 'trainer', base: '/t' }}>
      {bare ? children : (
        <>
          <main className="mx-auto max-w-[520px] px-4 pt-[max(16px,env(safe-area-inset-top))] pb-[calc(var(--nav-h)+24px+env(safe-area-inset-bottom))]">{children}</main>
          <TrainerNav role={s.role} />
        </>
      )}
    </PortalContext.Provider>
  );
}
