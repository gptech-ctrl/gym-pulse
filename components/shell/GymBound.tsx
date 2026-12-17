'use client';
// The parts of each app that depend on the gym, reading it from GymProvider so the same pages work on a server
// host (gym from the address) and on the static site (gym from ?gym=).
import { useEffect } from 'react';
import { AuthGate, AuthPublic } from '@/components/auth/AuthGate';
import { MemberSignIn } from '@/components/auth/MemberSignIn';
import { MemberOffline } from '@/components/member/MemberOffline';
import { MemberShell } from '@/components/member/MemberShell';
import { Profile } from '@/components/member/profile/Profile';
import { PortalFrame } from '@/components/portal/PortalFrame';
import { GymNotFound } from '@/components/shell/GymNotFound';
import { GymPaused } from '@/components/shell/GymPaused';
import { useGym } from '@/components/shell/GymProvider';
import { OfflinePage } from '@/components/shell/OfflinePage';
import { PwaShell } from '@/components/shell/PwaShell';
import { TrainerProfile } from '@/components/trainer/profile/Profile';
import { TrainerShell } from '@/components/trainer/TrainerShell';
import { env } from '@/lib/env';
import { appColor, buildManifest } from '@/lib/pwa/manifest';
import type { AppKind } from '@/lib/types';

const ACCENT_FALLBACK = '#16181D';

function Loading() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col items-center justify-center px-6" aria-busy="true">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-line border-t-pri" role="status" aria-label="Loading" />
    </main>
  );
}

function CantLoad({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col justify-center gap-3 px-6 text-center">
      <h1 className="bc text-[34px] leading-[0.95]">Can&rsquo;t reach your gym</h1>
      <p className="text-ink2">Check your internet connection and try again.</p>
      <button type="button" onClick={retry} className="mx-auto mt-2 inline-flex min-h-[46px] items-center rounded-2xl bg-pri px-5 font-extrabold text-onpri">Try again</button>
    </main>
  );
}

/** Top of each app: gym not found / paused / loading, the gym's colour, and the install shell. */
export function GymRoot({ app, children }: { app: AppKind; children: React.ReactNode }) {
  const { gym, status, reload } = useGym();
  const name = gym ? buildManifest(app, gym).name! : 'GymPulse';
  useEffect(() => {
    if (env.staticSite && gym && !document.title.includes(gym.shortName)) document.title = name;
  }, [gym, name]);
  if (status === 'loading') return <Loading />;
  if (status === 'error') return <CantLoad retry={reload} />;
  if (!gym) return <GymNotFound />;
  return (
    <div style={{ ['--accent' as string]: gym ? appColor(app, gym) : ACCENT_FALLBACK }} data-app={app}>
      <PwaShell app={app} appName={name}>{app !== 'admin' && gym.access !== 'ok' ? <GymPaused gym={gym} kind={gym.access} /> : children}</PwaShell>
    </div>
  );
}

/** Signed-in part of an app. */
export function GymAppGate({ app, children }: { app: AppKind; children: React.ReactNode }) {
  const { gym } = useGym();
  if (!gym) return null; // GymRoot shows the not-found page
  const contact = { name: gym.name, phone: gym.phone, whatsapp: gym.whatsapp };
  const shell =
    app === 'member' ? <MemberShell>{children}</MemberShell>
    : app === 'trainer' ? <TrainerShell gymName={gym.name}>{children}</TrainerShell>
    : <PortalFrame gymName={gym.shortName}>{children}</PortalFrame>;
  return <AuthGate app={app} slug={gym.slug} gym={contact}>{shell}</AuthGate>;
}

/** Signed-out part of an app (sign-in, reset, register). */
export function GymPublicGate({ app, children }: { app: AppKind; children: React.ReactNode }) {
  const { gym } = useGym();
  if (!gym) return null;
  return <AuthPublic app={app} slug={gym.slug}>{children}</AuthPublic>;
}

export function GymMemberSignIn() {
  const { gym } = useGym();
  return gym ? <MemberSignIn gymShort={gym.shortName} /> : null;
}

export function GymProfile({ app }: { app: 'member' | 'trainer' }) {
  const { gym } = useGym();
  return app === 'member' ? <Profile themeDefault={gym?.memberTheme ?? 'auto'} /> : <TrainerProfile themeDefault={gym?.trainerTheme ?? 'auto'} />;
}

export function GymOffline({ app }: { app: AppKind }) {
  const { gym } = useGym();
  const name = gym ? buildManifest(app, gym).name! : 'the app';
  return app === 'member' ? <MemberOffline appName={name} /> : <OfflinePage appName={name} />;
}
