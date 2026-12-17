'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { withBase } from '@/lib/base-path';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/States';
import { hqCan, type HqPerm, type HqRole } from '@/lib/hq/perms';
import { HQ_EXPIRED_EVENT, hqRpc } from '@/lib/hq/rpc';
import { HQ_IDLE_MS, hqSessionState } from '@/lib/hq/session';
import { supabaseHq } from '@/lib/supabase/client';
import { hqErrorCopy } from '@/lib/hq/copy';

export type HqMe = { role: HqRole; name: string; email: string; expires_at: string | null };
type Ctx = { me: HqMe; can: (p: HqPerm) => boolean; signOut: () => Promise<void> };
const HqContext = createContext<Ctx | null>(null);

export function useHq(): Ctx {
  const c = useContext(HqContext);
  if (!c) throw new Error('useHq outside HqAuthGate');
  return c;
}
export const useHqCan = (p: HqPerm) => useHq().can(p);

export async function hqSignOut(reason?: 'idle' | 'expired') {
  await hqRpc('hq_session_end').catch(() => undefined);
  await supabaseHq().auth.signOut({ scope: 'local' }).catch(() => undefined);
  location.replace(withBase(`/hq/signin/${reason ? `?ended=${reason}` : ''}`));
}

type Step = { kind: 'loading' } | { kind: 'enroll' } | { kind: 'challenge'; factorId: string } | { kind: 'ready'; me: HqMe } | { kind: 'denied' };

/**
 * The console's guard (SUPER-ADMIN-AND-REPORTS §2.1): signed in with email + password, then the two-step code.
 * No page shows until an authenticator is set up and the code checked (aal2); the session then lasts 12 hours,
 * or 30 minutes without use.
 */
export function HqAuthGate({ children }: { children: React.ReactNode }) {
  const [step, setStep] = useState<Step>({ kind: 'loading' });

  const decide = useCallback(async () => {
    const auth = supabaseHq().auth;
    const { data: s } = await auth.getSession();
    if (!s.session) return location.replace(withBase('/hq/signin/'));
    const { data: aal } = await auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.currentLevel !== 'aal2') {
      const { data: f } = await auth.mfa.listFactors();
      const totp = f?.totp?.find((x) => x.status === 'verified');
      return setStep(totp ? { kind: 'challenge', factorId: totp.id } : { kind: 'enroll' });
    }
    const r = await hqRpc<HqMe>('hq_session_begin');
    if (!r.ok) return setStep({ kind: 'denied' });
    setStep({ kind: 'ready', me: r.data });
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- decide() is async: it sets state after awaiting Auth
    void decide();
  }, [decide]);

  if (step.kind === 'loading') return <div className="mx-auto max-w-[520px] space-y-3 px-4 pt-16" aria-busy="true" aria-label="Loading"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-24" /></div>;
  if (step.kind === 'enroll') return <Enroll onDone={decide} />;
  if (step.kind === 'challenge') return <Challenge factorId={step.factorId} onDone={decide} />;
  if (step.kind === 'denied') return <Denied />;
  return <Ready me={step.me}>{children}</Ready>;
}

function Ready({ me, children }: { me: HqMe; children: React.ReactNode }) {
  const can = useCallback((p: HqPerm) => hqCan(me.role, p), [me.role]);
  const signOut = useCallback(() => hqSignOut(), []);
  const started = useRef(0);
  const last = useRef(0);
  const [warn, setWarn] = useState(false);

  useEffect(() => {
    started.current = Date.now();
    last.current = Date.now();
    const touch = () => { last.current = Date.now(); };
    const events = ['pointerdown', 'keydown', 'scroll'] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const expires = me.expires_at ? new Date(me.expires_at).getTime() : started.current + 12 * 3600_000;
    let lastPing = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      const st = now > expires ? 'expired' : hqSessionState({ startedAt: started.current, lastActive: last.current }, now);
      if (st === 'idle' || st === 'expired') { clearInterval(timer); void hqSignOut(st); return; }
      setWarn(st === 'warn');
      // Tell the database the session is in use (its own 30-minute idle check), at most every 5 minutes.
      if (now - lastPing > 5 * 60_000 && now - last.current < HQ_IDLE_MS) { lastPing = now; void hqRpc('hq_touch'); }
    }, 15_000);
    const expired = () => void hqSignOut('expired');
    window.addEventListener(HQ_EXPIRED_EVENT, expired);
    return () => { clearInterval(timer); events.forEach((e) => window.removeEventListener(e, touch)); window.removeEventListener(HQ_EXPIRED_EVENT, expired); };
  }, [me.expires_at]);

  return (
    <HqContext.Provider value={{ me, can, signOut }}>
      {warn && (
        <div role="alert" className="fixed inset-x-0 top-0 z-50 bg-ora px-4 py-2 text-center text-sm font-bold text-white">
          You&apos;ll be signed out in 2 minutes for inactivity. Move the mouse or press a key to stay signed in.
        </div>
      )}
      {children}
    </HqContext.Provider>
  );
}

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col justify-center gap-4 px-6">
      <div className="text-xs font-extrabold tracking-wider text-mut uppercase">GymPulse HQ</div>
      <h1 className="bc text-[36px] leading-[0.95]">{title}</h1>
      {children}
    </main>
  );
}

function CodeForm({ onCode, button }: { onCode: (code: string) => Promise<string | null>; button: string }) {
  const [code, setCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className="flex flex-col gap-3" noValidate onSubmit={async (e) => {
      e.preventDefault();
      if (!/^\d{6}$/.test(code)) return setErr('Enter the 6-digit code from your authenticator app.');
      setBusy(true);
      const bad = await onCode(code);
      setBusy(false);
      if (bad) { setErr(bad); setCode(''); }
    }}>
      <Input label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} error={err ?? undefined}
        onChange={(e) => { setCode(e.target.value.replace(/\D/g, '')); setErr(null); }} />
      <Button type="submit" disabled={busy}>{busy ? 'Checking…' : button}</Button>
    </form>
  );
}

function Enroll({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    void supabaseHq().auth.mfa.enroll({ factorType: 'totp', issuer: 'GymPulse HQ', friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}` }).then(({ data, error }) => {
      if (error || !data) return setErr("Couldn't start the two-step setup. Reload the page to try again.");
      setF({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    });
  }, []);
  return (
    <Frame title="Set up two-step sign-in">
      <p className="m-0 text-ink2">The HQ console always asks for a code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…). Scan the code, then enter the 6 digits it shows.</p>
      {err && <p role="alert" className="m-0 text-sm font-semibold text-red">{err}</p>}
      {f && (
        <Card className="flex flex-col items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- a data: URI from Supabase Auth */}
          <img src={f.qr} alt="QR code for your authenticator app" width={180} height={180} className="rounded-lg bg-white p-2" />
          <div className="text-xs text-mut">Can&apos;t scan? Type this key:</div>
          <code data-testid="totp-secret" className="text-sm font-bold break-all">{f.secret}</code>
        </Card>
      )}
      {f && <CodeForm button="Turn on two-step sign-in" onCode={async (code) => {
        const { error } = await supabaseHq().auth.mfa.challengeAndVerify({ factorId: f.id, code });
        if (error) return 'That code is not right. Codes change every 30 seconds — enter the newest one.';
        onDone();
        return null;
      }} />}
    </Frame>
  );
}

function Challenge({ factorId, onDone }: { factorId: string; onDone: () => void }) {
  return (
    <Frame title="Enter your code">
      <p className="m-0 text-ink2">Open your authenticator app and enter the 6-digit code for GymPulse HQ.</p>
      <CodeForm button="Continue" onCode={async (code) => {
        const { error } = await supabaseHq().auth.mfa.challengeAndVerify({ factorId, code });
        if (error) return 'That code is not right. Codes change every 30 seconds — enter the newest one.';
        onDone();
        return null;
      }} />
      <button type="button" className="self-start text-sm font-bold underline" onClick={() => void hqSignOut()}>Use another account</button>
    </Frame>
  );
}

function Denied() {
  return (
    <Frame title="No HQ access">
      <p className="m-0 text-ink2">{hqErrorCopy('hq_denied')} This account isn&apos;t an active GymPulse HQ admin.</p>
      <Button variant="line" onClick={() => void hqSignOut()}>Sign out</Button>
    </Frame>
  );
}
