'use client';

import { useEffect, useState } from 'react';
import { openInstallSheet } from '@/components/shell/InstallPrompt';
import { Button } from '@/components/ui/Button';
import { SwitchRow } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { pushIsOn, pushSupport, turnPushOff, turnPushOn } from '@/lib/pwa/push';
import type { PushAvailability } from '@/lib/pwa/push-core';
import type { AppKind } from '@/lib/types';
import { useHydrated } from '@/lib/use-hydrated';

const DENIED = 'Notifications are blocked for this site. Allow them in your browser’s site settings, then try again.';

/** "Push notifications" row for Profile / Settings: on this device, for this app. */
export function PushSwitch({ app, note }: { app: AppKind; note: string }) {
  const toast = useToast();
  const hydrated = useHydrated();
  const [deniedNow, setDeniedNow] = useState(false);
  const avail: PushAvailability | null = !hydrated ? null : deniedNow ? 'denied' : pushSupport();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (avail === 'ask') void pushIsOn(app).then(setOn);
  }, [app, avail]);

  if (!avail || avail === 'unsupported') return null;
  if (avail === 'ios-install') {
    return (
      <div className="flex min-h-14 items-center gap-3 px-4 py-3">
        <span className="grow"><b className="block">Push notifications</b>
          <span className="text-sm text-mut">On iPhone, add this app to your Home Screen first (iOS 16.4 or later), then turn them on here.</span></span>
        <Button size="sm" variant="line" onClick={openInstallSheet}>How to</Button>
      </div>
    );
  }
  if (avail === 'denied') {
    return <div className="px-4 py-3"><b className="block">Push notifications</b><span className="text-sm text-mut">{DENIED}</span></div>;
  }
  return (
    <SwitchRow label="Push notifications" note={note} checked={on} disabled={busy} onChange={async (v) => {
      setBusy(true);
      if (v) {
        const r = await turnPushOn(app);
        setOn(r === 'on');
        if (r === 'denied') { setDeniedNow(true); toast({ text: DENIED }); }
        if (r === 'failed') toast({ text: 'Couldn’t turn on notifications. Try again.' });
      } else {
        await turnPushOff(app);
        setOn(false);
      }
      setBusy(false);
    }} />
  );
}

const askedKey = (app: AppKind) => `gp-push-asked-${app}`;

/**
 * One-time card after a user action (member: first check-in; staff: first sign-in).
 * Never asks the browser by itself — only when "Turn on" is tapped.
 */
export function PushAsk({ app, title, body }: { app: AppKind; title: string; body: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (localStorage.getItem(askedKey(app))) return;
    const a = pushSupport();
    if (a === 'ask') void pushIsOn(app).then((isOn) => setShow(!isOn));
  }, [app]);
  if (!show) return null;
  const done = () => { localStorage.setItem(askedKey(app), '1'); setShow(false); };
  return (
    <div role="region" aria-label={title} className="rounded-[22px] bg-card p-4 text-left shadow-[var(--shadow)]">
      <b className="block">{title}</b>
      <p className="mt-1 text-sm text-mut">{body}</p>
      <div className="mt-3 flex gap-2">
        <Button size="sm" onClick={async () => { await turnPushOn(app); done(); }}>Turn on</Button>
        <Button size="sm" variant="ghost" onClick={done}>Not now</Button>
      </div>
    </div>
  );
}
