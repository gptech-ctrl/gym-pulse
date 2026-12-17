'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/components/auth/AuthGate';
import { BottomNav } from './BottomNav';
import { useOutboxSync } from './outbox';

/** Member app frame: first-time members go to /m/welcome/ first; every other page gets the fixed bottom nav. */
export function MemberShell({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const path = usePathname();
  const router = useRouter();
  useOutboxSync(session?.userId ?? null);
  const onWelcome = path.startsWith('/m/welcome');
  const mustWelcome = !!session?.firstTime && !onWelcome;
  useEffect(() => { if (mustWelcome) router.replace('/m/welcome/'); }, [mustWelcome, router]);
  if (mustWelcome) return null;
  return (
    <>
      <main className="mx-auto max-w-[520px] px-4 pt-[max(16px,env(safe-area-inset-top))] pb-[calc(var(--nav-h)+24px+env(safe-area-inset-bottom))]">{children}</main>
      {!onWelcome && <BottomNav />}
    </>
  );
}
