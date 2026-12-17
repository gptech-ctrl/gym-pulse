'use client';

import { useState } from 'react';
import { withBase } from '@/lib/base-path';
import { useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { hqRpc } from '@/lib/hq/rpc';
import { supabaseHq } from '@/lib/supabase/client';

/**
 * HQ sign-in: email and password, then the two-step code (HqAuthGate). There is no public password reset: a super
 * admin re-invites. Failed attempts on real admin emails are written to the audit log.
 */
export function HqSignIn() {
  const ended = useSearchParams().get('ended');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col justify-center gap-4 px-6">
      <div className="text-xs font-extrabold tracking-wider text-mut uppercase">GymPulse HQ</div>
      <h1 className="bc text-[40px] leading-[0.95]">Sign in</h1>
      {ended && <p role="status" className="m-0 rounded-xl bg-orat px-3 py-2 text-sm">{ended === 'idle' ? 'You were signed out after 30 minutes without use.' : 'Your 12-hour session ended. Sign in again.'}</p>}
      <form className="flex flex-col gap-3" noValidate onSubmit={async (e) => {
        e.preventDefault();
        if (!email.includes('@') || !password) return setErr('Enter your HQ email and password.');
        setBusy(true); setErr(null);
        const { error } = await supabaseHq().auth.signInWithPassword({ email: email.trim(), password });
        if (error) {
          setBusy(false);
          void hqRpc('hq_log_signin_failed', { p_email: email.trim() });
          return setErr(navigator.onLine ? 'That email and password don’t match an HQ account.' : "You're offline. Connect and try again.");
        }
        location.replace(withBase('/hq/'));
      }}>
        <Input label="Email" type="email" autoComplete="username" value={email} onChange={(e) => { setEmail(e.target.value); setErr(null); }} />
        <Input label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); setErr(null); }} />
        {err && <p role="alert" className="m-0 text-sm font-semibold text-red">{err}</p>}
        <Button type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
      </form>
      <p className="m-0 text-xs text-mut">Forgot your password? Ask a GymPulse super admin to invite you again.</p>
    </main>
  );
}
