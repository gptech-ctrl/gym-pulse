'use client';

import { useEffect, useState } from 'react';
import { withBase } from '@/lib/base-path';

/** Phone-first column for sign-in screens: safe areas, big condensed heading. */
export function AuthFrame({ eyebrow, title, children }: { eyebrow?: string; title: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col gap-4 px-5 pt-[max(44px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))]">
      {eyebrow && <div className="text-xs font-bold tracking-wide text-mut uppercase">{eyebrow}</div>}
      <h1 className="bc text-[40px] leading-[0.95]">{title}</h1>
      {children}
    </main>
  );
}

/** On a sign-in page reached because the session expired: what happened and what was kept. */
export function ExpiredNotice() {
  const [show, setShow] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the address bar once, after hydration
  useEffect(() => setShow(new URLSearchParams(location.search).get('expired') === '1'), []);
  if (!show) return null;
  return (
    <div role="status" className="rounded-2xl bg-tint px-4 py-3 text-sm font-semibold">
      For your security you were signed out because your session expired. Sign in again to carry on — you&apos;ll go back to the
      page you were on, anything you typed there is filled back in, and changes saved offline are still waiting to send.
    </div>
  );
}

export function FormError({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="text-sm font-semibold text-red">
      {children}
    </div>
  );
}

/** Privacy and terms, under every sign-in form. */
export function LegalLinks() {
  return (
    <p className="text-center text-xs text-mut">
      <a href={withBase('/privacy/')} className="underline">Privacy policy</a> · <a href={withBase('/terms/')} className="underline">Terms</a>
    </p>
  );
}

/** Shown instead of a sign-in form when no Supabase project is configured (see docs/DEPLOY.md). */
export function NotConnected() {
  return (
    <AuthFrame title="Not connected yet">
      <p className="text-ink2">This app isn&apos;t connected to its database yet. If you run this gym, finish setup using the deploy guide.</p>
    </AuthFrame>
  );
}
