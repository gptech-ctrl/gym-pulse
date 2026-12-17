'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Segmented';
import { track } from '@/lib/analytics';
import { cn } from '@/lib/cn';
import { detectPlatform, isSnoozed, isStandalone, markInstalled, snooze, wasInstalled, type Platform } from '@/lib/pwa/install';
import type { AppKind } from '@/lib/types';

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
type Tab = 'android' | 'iphone' | 'computer';

export const OPEN_INSTALL_EVENT = 'gp:open-install';
/** Open the install sheet from anywhere (Profile → Install app, Settings → Apps & install). */
export function openInstallSheet() {
  window.dispatchEvent(new Event(OPEN_INSTALL_EVENT));
}

const tabFor = (p: Platform): Tab => (p === 'android' ? 'android' : p === 'desktop' ? 'computer' : 'iphone');

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="grid h-7 w-7 flex-none place-items-center rounded-full bg-tint text-sm font-extrabold">{n}</span>
      <span className="pt-0.5">{children}</span>
    </li>
  );
}

export function InstallPrompt({ app, appName }: { app: AppKind; appName: string }) {
  const [open, setOpen] = useState(false);
  const [platform, setPlatform] = useState<Platform>('desktop');
  const [tab, setTab] = useState<Tab>('computer');
  const [bip, setBip] = useState<BIPEvent | null>(null);

  useEffect(() => {
    const p = detectPlatform(navigator.userAgent, navigator.maxTouchPoints);
    const show = () => {
      setPlatform(p);
      setTab(tabFor(p));
      setOpen(true);
    };
    // "Install app" row works everywhere, even inside the installed app (staff helping a member at the desk).
    window.addEventListener(OPEN_INSTALL_EVENT, show);
    const auto = !isStandalone() && !wasInstalled(app);
    const t = auto ? setTimeout(() => !isSnoozed(app, Date.now()) && show(), 900) : undefined;
    const onBip = (e: Event) => {
      e.preventDefault();
      setBip(e as BIPEvent);
    };
    const onInstalled = () => {
      markInstalled(app);
      setOpen(false);
      track('pwa_installed', { app });
    };
    window.addEventListener('beforeinstallprompt', onBip);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      clearTimeout(t);
      window.removeEventListener('beforeinstallprompt', onBip);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener(OPEN_INSTALL_EVENT, show);
    };
  }, [app]);

  const later = useCallback(() => {
    snooze(app, Date.now());
    setOpen(false);
    track('pwa_install_snoozed', { app });
  }, [app]);

  const install = async () => {
    if (!bip) return;
    await bip.prompt();
    const { outcome } = await bip.userChoice;
    track('pwa_install_prompt', { app, outcome });
    setBip(null);
    if (outcome === 'accepted') {
      markInstalled(app);
      setOpen(false);
    }
  };

  if (!open) return null;

  const wrongBrowser = platform === 'in-app' || platform === 'ios-other-browser';

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-[rgba(10,11,13,.5)] min-[700px]:items-end min-[700px]:justify-end min-[700px]:bg-transparent min-[700px]:p-6" onClick={later}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-title"
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'w-full max-w-[520px] bg-card px-[18px] pt-3 pb-[calc(26px+env(safe-area-inset-bottom))] shadow-card',
          'rounded-t-[28px] min-[700px]:max-w-[400px] min-[700px]:rounded-[24px] min-[700px]:pb-5 min-[700px]:shadow-[0_20px_50px_rgba(0,0,0,.25)]',
        )}
      >
        <div className="mx-auto mb-2.5 h-[5px] w-10 rounded-[3px] bg-line min-[700px]:hidden" />
        <h2 id="install-title" className="bc text-[28px]">Install {appName}</h2>
        <p className="mt-1 text-sm text-mut">Opens instantly · Works offline · Reminders</p>

        <Segmented
          className="mt-4"
          ariaLabel="Device"
          value={tab}
          onChange={setTab}
          options={[{ value: 'android', label: 'Android' }, { value: 'iphone', label: 'iPhone' }, { value: 'computer', label: 'Computer' }]}
        />

        <div className="mt-4 text-[15px]">
          {wrongBrowser && tab === 'iphone' && (
            <p className="mb-3 rounded-2xl bg-orat px-3 py-2.5 text-sm font-semibold text-ora">
              Open this link in Safari first. Tap ••• or the share icon, then &ldquo;Open in Safari&rdquo;.
            </p>
          )}
          {wrongBrowser && tab === 'android' && (
            <p className="mb-3 rounded-2xl bg-orat px-3 py-2.5 text-sm font-semibold text-ora">
              Open this link in Chrome first. Tap ⋮ then &ldquo;Open in Chrome&rdquo;.
            </p>
          )}
          {tab === 'android' && (
            <ol className="m-0 list-none space-y-3 p-0">
              {bip ? <Step n={1}>Tap <b>Install</b> below.</Step> : <Step n={1}>Tap the <b>⋮</b> menu in Chrome.</Step>}
              {!bip && <Step n={2}>Tap <b>Install app</b> (or <b>Add to Home screen</b>).</Step>}
              <Step n={bip ? 2 : 3}>Open {appName} from your home screen.</Step>
            </ol>
          )}
          {tab === 'iphone' && (
            <ol className="m-0 list-none space-y-3 p-0">
              <Step n={1}>Tap the <b>Share</b> button <span aria-hidden="true">⬆︎</span> at the bottom of Safari.</Step>
              <Step n={2}>Scroll and tap <b>Add to Home Screen</b>.</Step>
              <Step n={3}>Tap <b>Add</b>. Open {appName} from your home screen.</Step>
            </ol>
          )}
          {tab === 'computer' && (
            <ol className="m-0 list-none space-y-3 p-0">
              {bip ? <Step n={1}>Click <b>Install</b> below.</Step> : <Step n={1}>In Chrome or Edge, click the <b>install icon</b> at the right end of the address bar.</Step>}
              <Step n={2}>Click <b>Install</b>. {appName} opens in its own window.</Step>
            </ol>
          )}
        </div>

        <div className="mt-5 flex flex-col gap-2">
          {bip && tab !== 'iphone' && <Button block onClick={install}>Install</Button>}
          <Button block variant="line" onClick={later}>Continue in browser</Button>
        </div>
      </div>
    </div>
  );
}
