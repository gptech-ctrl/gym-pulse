'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Icon, type IconName } from '@/components/ui/Icon';
import { ToastProvider } from '@/components/ui/Toast';
import { cn } from '@/lib/cn';
import { HQ_ROLE_LABEL, type HqPerm } from '@/lib/hq/perms';
import { useHq } from './HqAuthGate';

const NAV: { href: string; label: string; icon: IconName; perm: HqPerm }[] = [
  { href: '/hq/', label: 'Overview', icon: 'home', perm: 'gyms.view' },
  { href: '/hq/gyms/', label: 'Gyms', icon: 'build', perm: 'gyms.view' },
  { href: '/hq/billing/', label: 'Billing', icon: 'rupee', perm: 'gyms.view' },
  { href: '/hq/usage/', label: 'Usage', icon: 'users', perm: 'gyms.view' },
  { href: '/hq/tickets/', label: 'Support tickets', icon: 'chat', perm: 'support' },
  { href: '/hq/announcements/', label: 'Announcements', icon: 'mega', perm: 'gyms.view' },
  { href: '/hq/admins/', label: 'HQ admins', icon: 'key', perm: 'admins' },
  { href: '/hq/audit/', label: 'Audit', icon: 'list', perm: 'audit' },
  { href: '/hq/settings/', label: 'Settings', icon: 'gear', perm: 'gyms.view' },
];

/** The HQ console frame: dark sidebar (desktop-first), drawer on small screens. */
export function HqShell({ children }: { children: React.ReactNode }) {
  const { me, can, signOut } = useHq();
  const path = usePathname() ?? '/hq/';
  const [open, setOpen] = useState(false);
  const active = NAV.filter((n) => (n.href === '/hq/' ? path === '/hq/' || path === '/hq' : path.startsWith(n.href))).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const nav = (
    <nav aria-label="HQ" className="flex h-dvh flex-col gap-px overflow-y-auto bg-[#101114] px-2.5 pt-4 pb-4 text-[#C9CBD1] min-[900px]:sticky min-[900px]:top-0">
      <div className="px-2.5 pb-3">
        <div className="bc text-[22px] leading-none text-white">GymPulse HQ</div>
        <div className="truncate text-xs text-[#D4FF3A]">{me.name} · {HQ_ROLE_LABEL[me.role]}</div>
      </div>
      {NAV.filter((n) => can(n.perm)).map((n) => (
        <Link key={n.href} href={n.href} onClick={() => setOpen(false)} aria-current={active === n.href ? 'page' : undefined}
          className={cn('flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold', active === n.href ? 'bg-[#D4FF3A] text-[#101114]' : 'hover:bg-white/5')}>
          <Icon name={n.icon} /><span>{n.label}</span>
        </Link>
      ))}
      <div className="mt-3 border-t border-white/10 pt-3" />
      <button type="button" className="flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-semibold text-[#FF6B6B] hover:bg-white/5" onClick={() => void signOut()}>
        <Icon name="x" /><span>Sign out</span>
      </button>
    </nav>
  );
  return (
    <ToastProvider>
      <div className="min-h-dvh min-[900px]:grid min-[900px]:grid-cols-[230px_minmax(0,1fr)]">
        <div className="hidden min-[900px]:block">{nav}</div>
        <header className="sticky top-0 z-30 flex items-center gap-3 bg-[#101114] px-4 py-2.5 text-white min-[900px]:hidden">
          <button type="button" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)} className="grid size-11 place-items-center rounded-xl bg-white/10"><Icon name="list" size={20} /></button>
          <div className="bc text-xl leading-none">GymPulse HQ</div>
        </header>
        {open && (
          <div className="fixed inset-0 z-40 min-[900px]:hidden" role="dialog" aria-modal="true" aria-label="Menu">
            <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
            <div className="absolute inset-y-0 left-0 w-[280px] max-w-[85vw]">{nav}</div>
          </div>
        )}
        <main className="mx-auto flex w-full max-w-[1360px] flex-col gap-4 px-[clamp(14px,3vw,34px)] pt-6 pb-10">{children}</main>
      </div>
    </ToastProvider>
  );
}

/** A button the role can't use: shown greyed, with why, never hidden (SUPER-ADMIN-AND-REPORTS §2.7). */
export function roleTitle(allowed: boolean): string | undefined {
  return allowed ? undefined : "Your HQ role can't do this";
}
