'use client';

import Link from 'next/link';
import { useAppBadge } from '@/lib/pwa/native';
import { Icon } from '@/components/ui/Icon';
import { t } from '@/lib/i18n';

/** Sub-page header: back, title, optional action on the right. */
export function MemberHeader({ title, back = '/m/', right }: { title: string; back?: string; right?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <Link href={back} aria-label={t('common.back')} className="grid h-11 w-11 place-items-center rounded-full bg-card shadow-[var(--shadow)]"><Icon name="back" size={18} /></Link>
      <h1 className="m-0 flex-1 text-center text-lg font-bold">{title}</h1>
      <div className="flex min-w-11 justify-end">{right}</div>
    </div>
  );
}

/** Inbox bell with an unread badge. */
export function InboxBell({ unread: raw }: { unread?: number }) {
  const unread = raw ?? 0;
  useAppBadge(raw);
  return (
    <Link href="/m/inbox/" aria-label={unread ? `${t('common.inbox')}, ${unread} unread` : t('common.inbox')}
      className="relative grid h-11 w-11 place-items-center rounded-full bg-card shadow-[var(--shadow)]">
      <Icon name="bell" size={20} />
      {unread > 0 && <span data-testid="unread" className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-red px-1 text-[11px] font-extrabold text-white">{unread > 9 ? '9+' : unread}</span>}
    </Link>
  );
}

export const bigTitle = 'bc uppercase text-[40px] leading-none';
