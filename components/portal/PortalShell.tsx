'use client';

import { useState } from 'react';
import { withBase } from '@/lib/base-path';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/components/auth/AuthGate';
import { ThemeSwitch } from '@/components/shell/ThemeSwitch';
import { Icon } from '@/components/ui/Icon';
import { signOut } from '@/lib/auth/session';
import { cn } from '@/lib/cn';
import { navFor, visibleNav, type NavGroup } from '@/lib/portal/nav';
import { useBranchScope } from '@/lib/portal/scope';
import { PortalContext } from './PortalContext';
import { HqAnnouncementBanner } from './HqAnnouncementBanner';
import { StatusBanner } from './status/StatusBanner';
import { SupportBanner } from '@/components/shell/SupportBanner';

const GROUPS: NavGroup[] = ['DAILY', 'MEMBERS', 'TEAM', 'BUSINESS'];

/** Owner portal frame: dark sidebar ≥900px; top bar + drawer below (spec §5). */
export function PortalShell({ gymName, children }: { gymName: string; children: React.ReactNode }) {
  const { session, slug } = useAuth();
  const s = session!;
  const branches = s.branches ?? [];
  const scope = useBranchScope(slug, branches);
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  const branchLabel = scope.branch === 'all' ? 'All branches' : (branches.find((b) => b.id === scope.branch)?.name ?? '');
  const sidebar = (
    <Sidebar
      gymName={gymName}
      branchLabel={branchLabel}
      items={visibleNav(s.perms ?? [], s.role!, scope.view, s.features)}
      active={navFor(pathname)?.key}
      counts={s.counts}
      canTrainerApp={s.role === 'owner' || s.role === 'manager'}
      onNavigate={() => setOpen(false)}
    />
  );

  return (
    <PortalContext.Provider value={{ ...scope, session: s, slug, gymName, app: 'admin', base: '/admin' }}>
      <div className="min-h-dvh min-[900px]:grid min-[900px]:grid-cols-[230px_minmax(0,1fr)] print:block">
        <div className="hidden min-[900px]:block print:hidden">{sidebar}</div>
        <header className="sticky top-0 z-30 flex items-center gap-3 bg-[#16181D] px-4 pt-[max(10px,env(safe-area-inset-top))] pb-2.5 text-white min-[900px]:hidden print:hidden">
          <button type="button" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)} className="grid size-11 place-items-center rounded-xl bg-white/10">
            <Icon name="list" size={20} />
          </button>
          <div className="min-w-0">
            <div className="bc truncate text-xl leading-none">{gymName}</div>
            <div className="truncate text-xs text-[#D4FF3A]">{branchLabel}</div>
          </div>
        </header>
        {open && (
          <div className="fixed inset-0 z-40 min-[900px]:hidden" role="dialog" aria-modal="true" aria-label="Menu">
            <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
            <div className="absolute inset-y-0 left-0 w-[280px] max-w-[85vw] shadow-2xl">{sidebar}</div>
          </div>
        )}
        <main className="mx-auto flex w-full max-w-[1360px] flex-col gap-4 px-[clamp(14px,3vw,34px)] pt-6 pb-[max(40px,env(safe-area-inset-bottom))]">
          <SupportBanner session={s} />
          <StatusBanner session={s} />
          <HqAnnouncementBanner />
          {children}
        </main>
      </div>
    </PortalContext.Provider>
  );
}

function Sidebar({ gymName, branchLabel, items, active, counts, canTrainerApp, onNavigate }: {
  gymName: string; branchLabel: string; items: ReturnType<typeof visibleNav>; active?: string;
  counts?: { approvals: number; feedback: number }; canTrainerApp: boolean; onNavigate: () => void;
}) {
  const { app } = useAuth();
  const link = 'flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold';
  return (
    <nav aria-label="Main" className="flex h-dvh flex-col gap-px overflow-y-auto bg-[#16181D] px-2.5 pt-[max(16px,env(safe-area-inset-top))] pb-4 text-[#C9CBD1] min-[900px]:sticky min-[900px]:top-0">
      <div className="flex items-center gap-2.5 px-2.5 pb-3">
        <span className="grid size-9 place-items-center rounded-[10px] bg-[#D4FF3A] text-[#101114]"><Icon name="dumb" size={20} stroke={2.4} /></span>
        <div className="min-w-0">
          <div className="bc truncate text-[22px] leading-none text-white">{gymName}</div>
          <div className="truncate text-xs text-[#D4FF3A]">{branchLabel}</div>
        </div>
      </div>
      {GROUPS.map((g) => {
        const list = items.filter((i) => i.group === g);
        if (!list.length) return null;
        return (
          <div key={g} className="flex flex-col gap-px">
            <div className="px-3 pt-3 pb-1 text-[11px] font-extrabold tracking-wider text-[#80838B]">{g}</div>
            {list.map((i) => {
              const n = i.badge ? (counts?.[i.badge] ?? 0) : 0;
              return (
                <Link key={i.key} href={i.href} onClick={onNavigate} aria-current={active === i.key ? 'page' : undefined} className={cn(link, active === i.key ? 'bg-[#D4FF3A] text-[#101114]' : 'hover:bg-white/5')}>
                  <Icon name={i.icon} />
                  <span>{i.label}</span>
                  {n > 0 && <span aria-label={`${n} open`} className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-[#FF5C5C] px-1.5 text-[11px] font-extrabold text-white">{n}</span>}
                </Link>
              );
            })}
          </div>
        );
      })}
      <div className="mt-3 border-t border-white/10 pt-3" />
      <Link href="/admin/profile/" onClick={onNavigate} aria-current={active === 'profile' ? 'page' : undefined} className={cn(link, 'hover:bg-white/5')}><Icon name="user" /><span>My profile</span></Link>
      {canTrainerApp && <a href={withBase('/t/')} className={cn(link, 'hover:bg-white/5')}><Icon name="users" /><span>Trainer app</span></a>}
      <button type="button" className={cn(link, 'text-left text-[#FF6B6B] hover:bg-white/5')} onClick={async () => { await signOut(app); location.replace(withBase('/admin/signin/')); }}>
        <Icon name="x" /><span>Sign out</span>
      </button>
      {/* The sidebar is dark in both themes, so the switch uses dark colours here (AA contrast). */}
      <div className="mt-2.5 px-1.5" style={{ ['--fill' as string]: '#2a2c32', ['--card' as string]: '#3b3e45' }}><ThemeSwitch app="admin" gymDefault="auto" /></div>
    </nav>
  );
}
