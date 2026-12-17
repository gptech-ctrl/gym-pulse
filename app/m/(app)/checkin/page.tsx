'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { siteOrigin } from '@/lib/base-path';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { QrScanner } from '@/components/pwa/QrScanner';
import { Button } from '@/components/ui/Button';
import { parseCheckinQr } from '@/lib/pwa/qr';
import { memberCall } from '@/components/member/data';
import { bigTitle } from '@/components/member/MemberHeader';
import { PushAsk } from '@/components/shell/PushSwitch';
import { buttonClass } from '@/components/ui/Button';
import { SLOW_AFTER, Skeleton, useElapsed } from '@/components/ui/States';
import { errorCopy } from '@/lib/data/copy';
import { t, type MsgKey } from '@/lib/i18n';

const ERR: Record<string, [MsgKey, string]> = {
  bad_token: ['checkin.badToken', 'Scan the QR code at your gym’s front desk.'],
  gym_closed: ['checkin.closed', 'Your streak is safe — closed days never break it.'],
  inactive: ['checkin.inactive', 'Renew at the front desk to check in again.'],
  frozen: ['checkin.frozen', 'Ask the front desk to end the freeze early if you’re back.'],
};

/**
 * Check-in.
 * States built: loading (skeleton while checking in), slow (seconds + "ask the desk" as the lighter way),
 * error (what went wrong + Try again + ask the desk), offline (not queued — a check-in must happen now —
 * so it says why and offers the desk), permission denied (camera: why, how to allow, ask the desk — in QrScanner),
 * validation (a code that isn't your gym's check-in QR, shown under the camera), success (streak + next: today's workout),
 * session expired (shell; the QR link is the return address).
 * Can't happen here:
 * - Empty: the page is an action, not a list — with no code it shows the scan prompt instead.
 * - No results: there is no search.
 * - Offline queueing: a check-in records the time you're at the gym; replaying it later would log the wrong visit.
 */
export default function CheckinPage() {
  return <Suspense fallback={<Skeleton className="h-40" />}><Checkin /></Suspense>;
}

/** /m/checkin/?t=<branch token>: the printed QR opens this page; checks in once and shows the streak. */
function Checkin() {
  const params = useSearchParams();
  const token = params.get('t');
  const router = useRouter();
  const [scan, setScan] = useState(params.get('scan') === '1');
  const [answer, setAnswer] = useState<{ key: string; res: { ok: true; already: boolean; streak: number } | { ok: false; error: string } } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const sent = useRef<string | null>(null);
  useEffect(() => {
    const key = `${token}:${attempt}`;
    if (!token || sent.current === key) return;
    sent.current = key;
    memberCall<{ already: boolean; streak: number }>('check_in_qr', { p_token: token })
      .then((r) => setAnswer({ key, res: r.ok ? { ok: true, ...r.data } : { ok: false, error: r.error } }));
  }, [token, attempt]);
  // Only the answer for this code and attempt counts (a new scan or Try again starts fresh).
  const res = answer?.key === `${token}:${attempt}` ? answer.res : null;
  const seconds = useElapsed(`checkin:${token}:${attempt}`, !!token && !res);
  const retry = () => setAttempt((n) => n + 1);

  const scanner = (
    <QrScanner open={scan} onClose={() => setScan(false)} title="Scan to check in" why="The camera reads the check-in QR code at the front desk."
      onCode={(text) => {
        const r = parseCheckinQr(text, siteOrigin());
        if (!r.ok) return r.why === 'foreign' ? 'This isn’t your gym’s check-in code. Scan the QR at your own gym’s front desk.' : 'That’s not a check-in code. Scan the one at the front desk.';
        setScan(false);
        router.replace(`/m/checkin/?t=${encodeURIComponent(r.token)}`);
        return null;
      }} />
  );

  if (!token) {
    return (
      <>
        <Result title={t('checkin.noCode')} tone="info"
          body={<>Scan the QR code at the front desk to check in.<Button block className="mt-4" onClick={() => setScan(true)}>Scan QR code</Button>
            <div className="mt-2 text-sm">Camera not working? Ask the desk to check you in.</div></>} />
        {scanner}
      </>
    );
  }
  if (!res) {
    return (
      <div aria-busy="true" aria-label="Checking in" className="space-y-3 pt-10">
        {seconds >= SLOW_AFTER && (
          <div role="status" className="rounded-2xl bg-tint px-4 py-3 text-sm">
            <b>Slow connection</b> — still checking you in ({seconds} s). Keep this page open; if it takes too long, ask the desk to check you in.
          </div>
        )}
        <Skeleton className="mx-auto h-20 w-20 rounded-full" /><Skeleton className="h-16" /><Skeleton className="h-24" />
      </div>
    );
  }
  if (res.ok) {
    return <Result title={t(res.already ? 'checkin.already' : 'checkin.done')} tone="ok"
      body={<><span className="bc text-[44px] leading-none">{res.streak}</span> <b>{t('home.streak')}</b><div className="text-sm text-mut">{t('home.streakNote')}</div>
        <div className="mt-2 text-sm">Next: open today&apos;s workout and log your sets as you go.</div>
        <Link href="/m/workout/" className={`${buttonClass('line', undefined, true)} mt-3`}>Open today&apos;s workout</Link></>} />;
  }
  const e = ERR[res.error];
  if (res.error === 'offline') {
    return <Result title="You’re offline" tone="bad"
      body={<>A check-in records that you&apos;re here right now, so it can&apos;t be saved and sent later. Connect to Wi-Fi or mobile data and try again — or ask the desk to check you in.
        <Button block className="mt-4" onClick={retry}>Try again</Button></>} />;
  }
  return <Result title={e ? t(e[0]) : 'Check-in didn’t work'} tone="bad"
    body={<>{e ? e[1] : errorCopy(res.error)}
      {!e && res.error !== 'signed_out' && <><Button block className="mt-4" onClick={retry}>Try again</Button><div className="mt-2 text-sm">Or ask the desk to check you in.</div></>}
      {res.error === 'bad_token' && <><Button block variant="line" className="mt-4" onClick={() => { router.replace('/m/checkin/'); setScan(true); }}>Scan again</Button></>}</>} />;
}

function Result({ title, body, tone }: { title: string; body: React.ReactNode; tone: 'ok' | 'bad' | 'info' }) {
  return (
    <div className="flex flex-col items-center gap-4 pt-14 text-center">
      <span aria-hidden className={`grid h-20 w-20 place-items-center rounded-full text-3xl font-extrabold ${tone === 'ok' ? 'bg-[#D4FF3A] text-[#101114]' : tone === 'bad' ? 'bg-orat text-ora' : 'bg-tile'}`}>
        {tone === 'ok' ? '✓' : tone === 'bad' ? '!' : '⌁'}
      </span>
      <h1 className={bigTitle}>{title}</h1>
      <div className="text-mut">{body}</div>
      {tone === 'ok' && <PushAsk app="member" title="Get reminders on this phone" body="Fee reminders, new plans from your trainer and gym news. You can turn them off any time in Profile." />}
      <Link href="/m/" className={buttonClass('primary', undefined, true)}>Go to Home</Link>
    </div>
  );
}
