'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from '@/components/ui/Icon';
import { cn } from '@/lib/cn';

type Tab = { href: string; label: string; icon: IconName };
const TRAINER: Tab[] = [
  { href: '/t/', label: 'Today', icon: 'home' },
  { href: '/t/members/', label: 'Members', icon: 'users' },
  { href: '/t/plans/', label: 'Plans', icon: 'clip' },
  { href: '/t/events/', label: 'Events', icon: 'cal' },
  { href: '/t/profile/', label: 'Profile', icon: 'user' },
];
const HOUSEKEEPING: Tab[] = [
  { href: '/t/', label: 'Today', icon: 'home' },
  { href: '/t/issues/', label: 'Issues', icon: 'build' },
  { href: '/t/inbox/', label: 'Inbox', icon: 'inbox' },
  { href: '/t/profile/', label: 'Profile', icon: 'user' },
];
/** Sub-pages light up the tab they belong to. */
const PARENT: Record<string, string> = {
  member: '/t/members/', checklist: '/t/', collect: '/t/', receipt: '/t/', codes: '/t/', inbox: '/t/', earnings: '/t/profile/', leave: '/t/profile/',
};

export function tabsFor(role: string | undefined): Tab[] {
  return role === 'housekeeping' ? HOUSEKEEPING : TRAINER;
}

export function activeTrainerTab(path: string, role: string | undefined): string {
  const seg = path.split('/')[2] ?? '';
  if (!seg) return '/t/';
  const own = `/t/${seg}/`;
  if (tabsFor(role).some((t) => t.href === own)) return own;
  return PARENT[seg] ?? '/t/';
}

/** Fixed bottom nav: never scrolls with the page; padded for the home indicator. */
export function TrainerNav({ role }: { role: string | undefined }) {
  const active = activeTrainerTab(usePathname(), role);
  return (
    <nav aria-label="Tabs" className="fixed inset-x-0 bottom-0 z-30 border-t border-sep bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur print:hidden">
      <ul className="mx-auto flex h-[var(--nav-h)] max-w-[520px] items-stretch justify-around">
        {tabsFor(role).map((tab) => {
          const on = tab.href === active;
          return (
            <li key={tab.href} className="flex flex-1">
              <Link href={tab.href} aria-current={on ? 'page' : undefined}
                className={cn('flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-bold no-underline', on ? 'text-ink' : 'text-mut')}>
                <span className={cn('grid h-7 w-12 place-items-center rounded-full', on && 'bg-tint')}><Icon name={tab.icon} size={20} /></span>
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
