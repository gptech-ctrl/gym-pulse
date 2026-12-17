'use client';

import { useEffect, useState } from 'react';
import { BASE_PATH, withBase } from '@/lib/base-path';
import Link from 'next/link';
import { AuthFrame, FormError, NotConnected } from '@/components/auth/AuthFrame';
import { Button, buttonClass } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { Card } from '@/components/ui/Card';
import { env } from '@/lib/env';
import { normalizePhone } from '@/lib/phone';
import { invokeFn } from '@/lib/auth/supabase-backend';
import { callRpc } from '@/lib/data/rpc';
import { gymAddress, portalUrl, slugify } from '@/lib/site/register';
import { useHydrated } from '@/lib/use-hydrated';
import { isStrongPassword } from '@/supabase/functions/_shared/password.ts';
import { useFieldErrors } from '@/components/portal/states';
import { errorCopy } from '@/lib/data/copy';

const addressOf = (slug: string) => gymAddress(slug, { staticSite: env.staticSite, rootDomain: env.rootDomain, basePath: BASE_PATH });

type Check = 'idle' | 'checking' | 'free' | 'taken' | 'invalid';

const ERRORS: Record<string, string> = {
  slug_taken: 'That web address was just taken. Try another.',
  signups_closed: "GymPulse isn't taking new sign-ups online right now. Call or email us and we'll set your gym up.",
  email_exists: 'This email already has a GymPulse account. Sign in instead, or use another email.',
  weak_password: 'Use at least 8 characters, not only numbers.',
  rate_limited: 'Too many tries from this network. Wait an hour and try again.',
  invalid: 'Some details were turned down. Check the highlighted fields and try again.',
  offline: "You're offline. Your gym isn't created yet, because the web address has to be checked first. Connect to Wi-Fi or mobile data and tap Create again — what you typed is still here.",
  server: 'Our server had a problem creating your gym. Nothing was charged and nothing was created. Wait a minute and tap Create again.',
};

/**
 * Gym sign-up (public site).
 * States that can't happen here:
 * - Loading / slow / empty: there's nothing to load before the form; the only wait is the web-address check
 *   ("Checking…") and the Create button ("Setting up your gym…").
 * - No results: there's no search.
 * - Permission denied / session expired: nobody is signed in yet.
 * Validation shows under each field; typed values stay through errors and offline (the form isn't cleared).
 * Success shows the new web address and the next step (open the portal).
 */
export function RegisterForm() {
  return env.configured ? <Form /> : <NotConnected />;
}

function Form() {
  const hydrated = useHydrated();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [check, setCheck] = useState<Check>('idle');
  const [error, setError] = useState('');
  const fe = useFieldErrors<'gym_name' | 'slug' | 'city' | 'owner_name' | 'phone' | 'email' | 'password'>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const address = slugEdited ? slug : slugify(name);

  useEffect(() => {
    if (!address) return;
    let alive = true;
    const t = setTimeout(async () => {
      if (!/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(address)) return alive && setCheck('invalid');
      if (alive) setCheck('checking');
      const r = await callRpc<boolean>('admin', 'slug_available', { p_slug: address });
      if (alive) setCheck(!r.ok ? 'idle' : r.data ? 'free' : 'taken');
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [address]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = {
      gym_name: name.trim(),
      slug: address,
      city: String(f.get('city') ?? '').trim(),
      owner_name: String(f.get('owner_name') ?? '').trim(),
      phone: String(f.get('phone') ?? '').trim(),
      email: String(f.get('email') ?? '').trim(),
      password: String(f.get('password') ?? ''),
    };
    fe.clear();
    setError('');
    let bad = false;
    const no = (k: Parameters<typeof fe.set>[0], m: string) => { fe.set(k, m); bad = true; };
    if (body.gym_name.length < 2) no('gym_name', "Enter your gym's name — at least 2 letters.");
    if (check === 'taken' || check === 'invalid' || !address) no('slug', check === 'taken' ? 'That address is taken. Add your area, like irontemple-kochi.' : 'Choose a web address: 3–30 small letters, numbers or hyphens.');
    if (body.city.length < 2) no('city', 'Enter the city or area, like Kochi.');
    if (body.owner_name.length < 2) no('owner_name', 'Enter your name — at least 2 letters.');
    if (!normalizePhone(body.phone)) no('phone', `Enter your 10-digit mobile number, without +91${body.phone.replace(/\D/g, '') ? ` (you typed ${body.phone.replace(/\D/g, '').length} digits)` : ''}.`);
    if (!/^\S+@\S+\.\S+$/.test(body.email)) no('email', 'Enter your email address, like you@example.com.');
    if (!isStrongPassword(body.password)) no('password', ERRORS.weak_password!);
    if (bad) return;
    if (f.get('agree') !== 'on') return setError('Please agree to the terms and privacy policy.');
    if (!navigator.onLine) return setError(ERRORS.offline!);
    setBusy(true);
    const r = await invokeFn<{ slug: string }>('admin', 'register-gym', body);
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'slug_taken') { setCheck('taken'); return fe.set('slug', ERRORS.slug_taken!); }
      if (r.error === 'email_exists') return fe.set('email', ERRORS.email_exists!);
      if (r.error === 'weak_password') return fe.set('password', ERRORS.weak_password!);
      return setError(ERRORS[r.error] ?? errorCopy(r.error));
    }
    setDone(r.slug);
  }

  if (done) {
    return (
      <AuthFrame eyebrow="Welcome to GymPulse" title="Your gym account is ready">
        <p className="text-ink2">
          Sign in to your Gym admin portal with your email and password to set up your branches, plans and staff. Members and trainers can
          sign in straight away during your free trial: add them from the portal. Questions? Write to support@gympulse.app.
        </p>
        <Card>
          <div className="text-sm text-mut">Your gym&apos;s web address</div>
          <div className="text-lg font-bold break-all">{addressOf(done)}</div>
        </Card>
        <a className={buttonClass('primary', undefined, true)} href={withBase(portalUrl(done, location.hostname, env.rootDomain, env.staticSite))}>Open your portal</a>
      </AuthFrame>
    );
  }

  const status: Record<Check, string> = {
    idle: '',
    checking: 'Checking…',
    free: `${addressOf(address)} is free`,
    taken: `${addressOf(address)} is taken. Try another.`,
    invalid: 'Use 3–30 small letters, numbers or hyphens.',
  };

  return (
    <AuthFrame eyebrow="For gym owners" title="Register your gym">
      <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
        <Input label="Gym name" name="gym_name" value={name} error={fe.errors.gym_name} onChange={(e) => { setName(e.target.value); fe.set('gym_name', undefined); }} autoComplete="organization" />
        <div className="flex flex-col gap-[5px]">
          <Input
            label="Web address"
            name="slug"
            value={address}
            onChange={(e) => {
              setSlugEdited(true);
              fe.set('slug', undefined);
              setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
            }}
            aria-describedby="slug-status"
            aria-invalid={check === 'taken' || check === 'invalid'}
            hint={`Members open it as ${addressOf('yourgym')}`}
            error={fe.errors.slug}
          />
          <div id="slug-status" aria-live="polite" className={check === 'free' ? 'text-[13px] font-semibold text-grn' : 'text-[13px] font-semibold text-red'}>
            {address ? status[check] : ''}
          </div>
        </div>
        <Input label="City or area" name="city" autoComplete="address-level2" error={fe.errors.city} onChange={() => fe.set('city', undefined)} />
        <Input label="Your name" name="owner_name" autoComplete="name" error={fe.errors.owner_name} onChange={() => fe.set('owner_name', undefined)} />
        <Input label="Mobile number" name="phone" inputMode="tel" autoComplete="tel" error={fe.errors.phone} onChange={() => fe.set('phone', undefined)} />
        <Input label="Email" name="email" type="email" autoComplete="email" error={fe.errors.email} onChange={() => fe.set('email', undefined)} />
        <Input label="Password" name="password" type="password" autoComplete="new-password" hint="At least 8 characters, not only numbers" error={fe.errors.password} onChange={() => fe.set('password', undefined)} />
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" name="agree" className="size-5 accent-[var(--vio)]" />
          <span>
            I agree to the <a className="font-bold underline" href={withBase('/terms/')}>terms</a> and <a className="font-bold underline" href={withBase('/privacy/')}>privacy policy</a>
          </span>
        </label>
        {fe.has && <FormError>Check the highlighted fields above.</FormError>}
        {error && <FormError>{error}</FormError>}
        <Button type="submit" block disabled={busy || !hydrated}>{busy ? 'Setting up your gym…' : 'Create gym account'}</Button>
      </form>
      <Link className="text-center text-sm text-mut" href="/">‹ Back to GymPulse</Link>
    </AuthFrame>
  );
}
