'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from '@/components/ui/Icon';
import { cn } from '@/lib/cn';
import { t, type MsgKey } from '@/lib/i18n';

const TABS: { href: string; key: MsgKey; icon: IconName }[] = [
  { href: '/m/', key: 'nav.home', icon: 'home' },
  { href: '/m/workout/', key: 'nav.workout', icon: 'dumb' },
  { href: '/m/diet/', key: 'nav.diet', icon: 'leaf' },
  { href: '/m/progress/', key: 'nav.progress', icon: 'chart' },
  { href: '/m/profile/', key: 'nav.profile', icon: 'user' },
];
/** Sub-pages light up the tab they belong to (prototype TABOF). */
const PARENT: Record<string, string> = {
  plan: '/m/workout/', lifts: '/m/progress/', membership: '/m/profile/', feedback: '/m/profile/',
  events: '/m/', inbox: '/m/', checkin: '/m/',
};

export function activeTab(path: string): string {
  const seg = path.split('/')[2] ?? '';
  if (!seg) return '/m/';
  return PARENT[seg] ?? `/m/${seg}/`;
}

/** Fixed bottom nav (§11): never scrolls with the page; padded for the home indicator. */
export function BottomNav() {
  const active = activeTab(usePathname());
  return (
    <nav aria-label={t('nav.tabs')}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-sep bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur print:hidden">
      <ul className="mx-auto flex h-[var(--nav-h)] max-w-[520px] items-stretch justify-around">
        {TABS.map((tab) => {
          const on = tab.href === active;
          return (
            <li key={tab.href} className="flex flex-1">
              <Link href={tab.href} aria-current={on ? 'page' : undefined}
                className={cn('flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-bold no-underline', on ? 'text-ink' : 'text-mut')}>
                <span className={cn('grid h-7 w-12 place-items-center rounded-full', on && 'bg-tint')}><Icon name={tab.icon} size={20} /></span>
                {t(tab.key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
