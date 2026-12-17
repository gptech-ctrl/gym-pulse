'use client';

import Link from 'next/link';
import { useAppBadge } from '@/lib/pwa/native';
import { Icon } from '@/components/ui/Icon';
import { THEME_CHANGE_EVENT, themeStorageKey } from '@/lib/theme';

/** Sub-page header: back, title, optional action on the right. */
export function TrainerHeader({ title, back = '/t/', right }: { title: string; back?: string; right?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <Link href={back} aria-label="Back" className="grid h-11 w-11 place-items-center rounded-full bg-card shadow-[var(--shadow)]"><Icon name="back" size={18} /></Link>
      <h1 className="m-0 flex-1 text-center text-lg font-bold">{title}</h1>
      <div className="flex min-w-11 justify-end">{right}</div>
    </div>
  );
}

/** Inbox bell with an unread badge. */
export function TrainerBell({ unread: raw }: { unread?: number }) {
  const unread = raw ?? 0;
  useAppBadge(raw);
  return (
    <Link href="/t/inbox/" aria-label={unread ? `Inbox, ${unread} unread` : 'Inbox'}
      className="relative grid h-11 w-11 place-items-center rounded-full bg-card shadow-[var(--shadow)]">
      <Icon name="bell" size={20} />
      {unread > 0 && <span data-testid="unread" className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-red px-1 text-[11px] font-extrabold text-white">{unread > 9 ? '9+' : unread}</span>}
    </Link>
  );
}

/** Light/dark flip for the header (Profile has the full Light / Dark / Auto choice). */
export function ThemeToggle() {
  const flip = () => {
    const dark = document.documentElement.classList.contains('dark');
    localStorage.setItem(themeStorageKey('trainer'), dark ? 'light' : 'dark');
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  };
  return (
    <button type="button" onClick={flip} aria-label="Switch light or dark theme" className="grid h-11 w-11 place-items-center rounded-full bg-card shadow-[var(--shadow)]">
      <Icon name="moon" size={20} className="dark:hidden" />
      <Icon name="sun" size={20} className="hidden dark:block" />
    </button>
  );
}
