'use client';

import { useState } from 'react';
import { withBase } from '@/lib/base-path';
import { useRouter } from 'next/navigation';
import { AuthFrame, ExpiredNotice, FormError, LegalLinks, NotConnected } from './AuthFrame';
import { nextFromLocation, nextParam } from '@/lib/states/expiry';
import { env } from '@/lib/env';
import { useAuth } from './AuthGate';
import { authErrorCopy } from '@/lib/auth/copy';
import { getAuthBackend, rememberStay } from '@/lib/auth/session';
import { needsChooser } from '@/lib/auth/choose';
import { normalizePhone } from '@/lib/phone';
import { APP_PATH } from '@/lib/types';
import { Card } from '@/components/ui/Card';
import { InstallRow } from '@/components/shell/InstallRow';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Segmented';
import { useHydrated } from '@/lib/use-hydrated';

type StaffProps = { title: string; initialPhone?: string };

export function StaffSignIn(props: StaffProps) {
  return env.configured ? <StaffSignInForm {...props} /> : <NotConnected />;
}

function StaffSignInForm({ title, initialPhone }: StaffProps) {
  const { app, slug, refresh } = useAuth();
  const router = useRouter();
  const base = `/${APP_PATH[app]}/`;
  const [mode, setMode] = useState<'phone' | 'email'>('phone');
  const hydrated = useHydrated();
  const [error, setError] = useState('');
  const [fieldErr, setFieldErr] = useState<{ identifier?: string; password?: string }>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const identifier = String(f.get('identifier') ?? '').trim();
    const password = String(f.get('password') ?? '');
    const stay = f.get('stay') === 'on';
    const errs = {
      identifier:
        mode === 'phone' && !normalizePhone(identifier)
          ? identifier ? 'Enter all 10 digits of your mobile number, without +91.' : 'Enter the mobile number the gym admin set up for you.'
          : mode === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(identifier)
            ? identifier ? 'That email looks incomplete. It should look like name@example.com.' : 'Enter your email address.'
            : undefined,
      password: password ? undefined : 'Enter your password. Forgot it? Use the link below.',
    };
    setFieldErr(errs);
    setError('');
    if (errs.identifier || errs.password) return;
    setBusy(true);
    const r = await getAuthBackend().staffSignIn(app, slug, identifier, password);
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'wrong_password') return setFieldErr({ password: `${authErrorCopy(r.error)} Check the password, or use "Forgot password?" below.` });
      return setError(authErrorCopy(r.error));
    }
    rememberStay(app, stay);
    refresh();
    if (r.must_change_password) router.replace(`${base}reset/?first=1`);
    else if (needsChooser(app, slug, r.contexts)) router.replace(`${base}choose/${nextParam(base, nextFromLocation(app))}`);
    else router.replace(nextFromLocation(app));
  }

  return (
    <AuthFrame title={title}>
      <ExpiredNotice />
      <p className="text-sm text-mut">Use the mobile number or email and the password the gym admin set up.</p>
      <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
        <Segmented
          ariaLabel="Sign in with"
          value={mode}
          onChange={(v) => {
            setMode(v);
            setError('');
            setFieldErr({});
          }}
          options={[{ value: 'phone', label: 'Mobile' }, { value: 'email', label: 'Email' }]}
        />
        {mode === 'phone' ? (
          <Input key="phone" label="Mobile number" name="identifier" inputMode="tel" autoComplete="username" defaultValue={initialPhone?.replace(/^\+91/, '')} error={fieldErr.identifier} />
        ) : (
          <Input key="email" label="Email" name="identifier" type="email" autoComplete="username" error={fieldErr.identifier} />
        )}
        <Input label="Password" name="password" type="password" autoComplete="current-password" error={fieldErr.password} />
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
          <input type="checkbox" name="stay" className="size-5 accent-[var(--vio)]" defaultChecked />
          Stay signed in for 30 days
        </label>
        {error && <FormError>{error}</FormError>}
        <Button type="submit" block disabled={busy || !hydrated}>{busy ? 'Signing in…' : 'Sign in'}</Button>
      </form>
      <a className="flex min-h-11 items-center justify-center text-sm font-bold underline" href={withBase(`${base}forgot/`)}>Forgot password?</a>
      <a className="text-center text-sm text-mut" href={withBase('/m/signin/')}>Member? Sign in with your gym code ›</a>
      {app === 'admin' && <a className="text-center text-sm text-mut" href={withBase('/register/')}>New gym? Register your gym · 14-day free trial</a>}
      <Card pad={false}><InstallRow /></Card>
      <LegalLinks />
    </AuthFrame>
  );
}
