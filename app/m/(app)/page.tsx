'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/auth/AuthGate';
import { Loaded } from '@/components/portal/Page';
import { useMemberRpc } from '@/components/member/data';
import { InboxBell } from '@/components/member/MemberHeader';
import type { MemberHome } from '@/components/member/home/types';
import type { MemberPt } from '@/components/member/pt/types';
import { Avatar } from '@/components/ui/Avatar';
import { buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/States';
import { Icon } from '@/components/ui/Icon';
import { StatusTag } from '@/components/ui/Tag';
import { cn } from '@/lib/cn';
import { dayLabel, whenLabel } from '@/lib/dates';
import { t } from '@/lib/i18n';

/**
 * Member Home.
 * States built: loading (skeleton shaped like the header, workout card, check-in row, streak and tiles),
 * error (LoadError with retry + "ask the desk"), offline (last copy + what still works), slow (seconds + saved copy),
 * session expired (shell), success n/a (no actions here), empty-ish (no workout today → inline next step).
 * Can't happen here:
 * - Whole-page empty: Home always has your streak, this week and membership tile, even on day one.
 * - No results: there is no search on Home.
 * - Form validation: Home has no form.
 * - Permission denied: every signed-in member can read their own Home (the RPC is scoped to them).
 */
export default function HomePage() {
  const router = useRouter();
  // Home-screen shortcut "Check in" (manifest): /m/?action=checkin opens the scanner.
  useEffect(() => {
    if (new URLSearchParams(location.search).get('action') === 'checkin') router.replace('/m/checkin/?scan=1');
  }, [router]);
  const q = useMemberRpc<MemberHome>('member_home');
  return (
    <Loaded q={q} home="/m/" skeleton={<HomeSkeleton />}
      offlineNote="Your workout, streak and membership below still open; check-in needs a connection (or ask the desk)."
      other={<Link href="/m/workout/" className="text-sm font-bold">Open today&apos;s workout</Link>}>
      {(h) => <Home h={h} />}
    </Loaded>
  );
}

function HomeSkeleton() {
  return (
    <>
      <div className="flex items-center gap-3"><Skeleton className="h-[46px] w-[46px] rounded-full" /><div className="grow space-y-1"><Skeleton className="h-3 w-24" /><Skeleton className="h-5 w-40" /></div></div>
      <Skeleton className="h-40 rounded-[26px]" />
      <Skeleton className="h-16 rounded-[22px]" />
      <Skeleton className="h-28 rounded-[22px]" />
      <div className="grid grid-cols-2 gap-3"><Skeleton className="h-28 rounded-[22px]" /><Skeleton className="h-28 rounded-[22px]" /></div>
    </>
  );
}

const W = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function Home({ h }: { h: MemberHome }) {
  const { session } = useAuth();
  const pt = useMemberRpc<MemberPt>('member_pt').data;
  const ms = h.membership;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <Link href="/m/profile/" className="no-underline"><Avatar name={session?.name ?? h.name} size={46} /><span className="sr-only">Profile</span></Link>
        <div className="min-w-0 grow">
          <div className="text-sm text-mut">{dayLabel(h.today)}{h.closed_note && <> · <span className="text-ora">{h.closed_note}</span></>}</div>
          <h1 className="m-0 text-[19px] font-bold">{t('home.hi', { name: h.first_name })}</h1>
        </div>
        <InboxBell unread={h.unread} />
      </div>

      {h.workout && (
        <Link href="/m/workout/" className="block rounded-[26px] bg-[var(--accent)] p-4 text-white no-underline">
          <div className="flex justify-between text-xs font-bold opacity-80"><span>TODAY&apos;S WORKOUT</span><span>{h.workout.done ? 'Done ✓' : `${h.workout.exercises} exercises`}</span></div>
          <div className="bc mt-2 text-[44px] uppercase leading-none">{h.workout.day_name}</div>
          <span className="mt-3 inline-block rounded-full bg-[#D4FF3A] px-4 py-2 text-sm font-extrabold text-[#101114]">{h.workout.done ? 'See summary' : 'Start'}</span>
        </Link>
      )}

      {!h.workout && (
        <Card className="flex items-center gap-3">
          <span className="grow text-sm"><b className="block">No workout for today</b><span className="text-mut">Your trainer hasn&apos;t sent one and you have no plan of your own yet.</span></span>
          <Link href="/m/workout/?view=own" className={buttonClass('line', 'sm')}>Build my plan</Link>
        </Card>
      )}

      <Link href={h.checked_in ? '/m/progress/' : '/m/checkin/'} className="flex items-center gap-3 rounded-[22px] bg-card p-3 no-underline shadow-[var(--shadow)]">
        <span className={cn('grid h-11 w-11 place-items-center rounded-xl text-[#101114]', h.checked_in ? 'bg-[#D4FF3A]' : 'bg-tint')}><Icon name={h.checked_in ? 'check' : 'qr'} size={22} /></span>
        <span className="grow"><b className="block text-ink">{t(h.checked_in ? 'home.checkedIn' : 'home.checkin')}</b>
          <span className="text-xs text-mut">{h.checked_in ? 'See your attendance' : 'Scan the QR code at the front desk'}</span></span>
      </Link>

      <Card>
        <div className="flex items-start justify-between">
          <div><span className="bc text-[30px]">{h.streak}</span> <b>{t('home.streak')}</b><div className="text-xs text-mut">{t('home.streakNote')}</div></div>
          <Link href="/m/progress/" className="text-sm font-bold text-mut no-underline">Progress ›</Link>
        </div>
        <ol aria-label="This week" className="m-0 mt-3 flex justify-between p-0">
          {h.week.map((d, i) => (
            <li key={d.day} className="flex list-none flex-col items-center gap-1" aria-label={`${dayLabel(d.day)}: ${d.done ? 'checked in' : d.closed ? 'closed' : 'no visit'}`}>
              <span className="text-xs text-mut">{W[i]}</span>
              <span className={cn('grid h-[34px] w-[34px] place-items-center rounded-full text-xs font-extrabold',
                d.done ? 'bg-[#D4FF3A] text-[#101114]' : d.closed ? 'bg-tile text-mut line-through' : 'bg-tile', d.day === h.today && 'ring-2 ring-vio')}>{Number(d.day.slice(8))}</span>
            </li>
          ))}
        </ol>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Link href="/m/membership/" className="rounded-[22px] bg-card p-4 no-underline shadow-[var(--shadow)]">
          <div className="flex items-start justify-between gap-1"><span className="bc text-[30px] text-ink">{Math.max(ms.days_left ?? 0, 0)}</span>{ms.status && <StatusTag status={ms.status} />}</div>
          <div className="text-sm font-bold text-ink">days left</div>
          <div className="text-xs text-mut">{ms.plan ?? 'No plan'}{ms.ends_on ? ` · ${dayLabel(ms.ends_on, { weekday: false })}` : ''}</div>
          {ms.can_renew && <span className={cn(buttonClass('primary', 'sm'), 'mt-2')}>Renew</span>}
        </Link>
        <Link href="/m/diet/" className="rounded-[22px] bg-card p-4 no-underline shadow-[var(--shadow)]">
          <span className="bc text-[30px] text-ink">{h.diet.meals_done}/{h.diet.meals_total || 4}</span>
          <div className="text-sm font-bold text-ink">meals ticked</div>
          <div className="text-xs text-mut">{h.diet.water} glasses of water</div>
        </Link>
      </div>

      {pt && (pt.total > 0 || pt.trainers.some((t) => t.assigned)) && (
        <Link href="/m/pt/" className="flex items-center gap-3 rounded-[22px] bg-card p-3 no-underline shadow-[var(--shadow)]">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-tint text-[#101114]"><Icon name="dumb" size={22} /></span>
          <span className="grow"><b className="block text-ink">PT sessions · {pt.balance} left</b>
            <span className="text-xs text-mut">{pt.upcoming[0] ? `Next: ${whenLabel(pt.upcoming[0].starts_at, pt.tz)}` : 'Book a session with your trainer'}</span></span>
        </Link>
      )}

      {h.announcement && (
        <Card><div className="text-xs font-bold text-mut">FROM THE GYM</div><b className="mt-1 block">{h.announcement.title}</b><p className="m-0 text-sm text-mut">{h.announcement.body}</p></Card>
      )}
      {h.event && (
        <Link href="/m/events/" className="block rounded-[22px] bg-viod p-4 text-white no-underline">
          <div className="text-xs font-bold uppercase">{h.event.kind ?? 'Event'} · {dayLabel(h.event.starts_on, { weekday: false })}</div>
          <div className="bc text-[28px] uppercase leading-tight">{h.event.name}</div>
          {h.event.description && <div className="text-xs opacity-90">{h.event.description}</div>}
        </Link>
      )}
    </div>
  );
}
