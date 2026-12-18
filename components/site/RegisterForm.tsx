'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { BASE_PATH, siteOrigin, withBase } from '@/lib/base-path';
import { FormError, NotConnected } from '@/components/auth/AuthFrame';
import { Button, buttonClass } from '@/components/ui/Button';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { Input } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Segmented } from '@/components/ui/Segmented';
import { G } from '@/components/site/home/Mockups';
import { SiteInfoProvider, useSiteInfo } from '@/components/site/home/SiteInfo';
import { env } from '@/lib/env';
import { normalizePhone } from '@/lib/phone';
import { invokeFn } from '@/lib/auth/supabase-backend';
import { callRpc } from '@/lib/data/rpc';
import { gymAppLinks } from '@/lib/portal/share';
import { bestFitPlan, planPrice, type Cycle } from '@/lib/site/plans';
import { gymAddress, passwordStrength, portalUrl, slugify } from '@/lib/site/register';
import { useHydrated } from '@/lib/use-hydrated';
import { isStrongPassword } from '@/supabase/functions/_shared/password.ts';
import { useFieldErrors } from '@/components/portal/states';
import { errorCopy } from '@/lib/data/copy';

const addressOf = (slug: string) => gymAddress(slug, { staticSite: env.staticSite, rootDomain: env.rootDomain, basePath: BASE_PATH });

type Check = 'idle' | 'checking' | 'free' | 'taken' | 'invalid';
type Field = 'gym_name' | 'slug' | 'city' | 'owner_name' | 'phone' | 'email' | 'password';
const STEPS = ['Your gym', 'Owner account', 'Choose plan', 'Ready'] as const;
const BRANCHES = [{ value: '1', label: '1' }, { value: '2', label: '2' }, { value: '3', label: '3' }, { value: '10', label: '4–10' }];
const MEMBERS = [{ value: '49', label: 'Under 50' }, { value: '200', label: '50–200' }, { value: '500', label: '200–500' }, { value: '1000', label: '500+' }];
const BAR = ['#FF5C5C', '#FF8A5B', '#B6E83A', '#6FBF2A'];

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
 * Register your gym: four steps (gym, owner account, plan, ready), full screen on phones and a card with the steps
 * beside it on larger screens. A plan picked on the home page (?plan=&cycle=) starts chosen.
 * States: checking the address; each step's own validation under its fields; sign-ups paused (HQ switch); plans
 * not loaded (the gym is still created, on the default plan); offline and server errors keep everything typed.
 * Branches and members today only suggest the best-fit plan; they aren't saved.
 */
export function RegisterForm() {
  if (!env.configured) return <NotConnected />;
  return <SiteInfoProvider><Suspense><Wizard /></Suspense></SiteInfoProvider>;
}

function Wizard() {
  const hydrated = useHydrated();
  const params = useSearchParams();
  const { info, status: infoStatus } = useSiteInfo();
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [check, setCheck] = useState<Check>('idle');
  const [city, setCity] = useState('');
  const [branches, setBranches] = useState('1');
  const [members, setMembers] = useState('200');
  const [owner, setOwner] = useState({ owner_name: '', phone: '', email: '', password: '' });
  const [planId, setPlanId] = useState<string | null>(params.get('plan'));
  const [cycle, setCycle] = useState<Cycle>(params.get('cycle') === 'monthly' ? 'monthly' : 'yearly');
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState('');
  const fe = useFieldErrors<Field>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ slug: string; name: string } | null>(null);

  const address = slugEdited ? slug : slugify(name);
  const fit = bestFitPlan(info.plans, Number(branches), Number(members));
  const chosen = info.plans.find((p) => p.id === planId) ?? (infoStatus === 'ready' ? fit : null);

  useEffect(() => {
    if (!address) return;
    let alive = true;
    const t = setTimeout(async () => {
      if (!/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(address)) return alive && setCheck('invalid');
      if (alive) setCheck('checking');
      const r = await callRpc<boolean>('admin', 'slug_available', { p_slug: address });
      if (alive) setCheck(!r.ok ? 'idle' : r.data ? 'free' : 'taken');
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [address]);

  // Each new step (not the first one, on page load) starts with its heading focused, so it's read out.
  const [moved, setMoved] = useState(false);
  useEffect(() => { if (moved) document.getElementById('reg-step')?.focus(); }, [step, moved]);

  const go = (n: number) => { setError(''); setMoved(true); setStep(n); };

  function next1() {
    fe.clear();
    let bad = false;
    const no = (k: Field, m: string) => { fe.set(k, m); bad = true; };
    if (name.trim().length < 2) no('gym_name', "Enter your gym's name — at least 2 letters.");
    if (check === 'taken' || check === 'invalid' || !address) no('slug', check === 'taken' ? 'That address is taken. Add your area, like irontemple-kochi.' : 'Choose a web address: 3–30 small letters, numbers or hyphens.');
    if (city.trim().length < 2) no('city', 'Enter the city or area, like Kochi.');
    if (!bad) go(2);
  }

  function next2() {
    fe.clear();
    let bad = false;
    const no = (k: Field, m: string) => { fe.set(k, m); bad = true; };
    const digits = owner.phone.replace(/\D/g, '');
    if (owner.owner_name.trim().length < 2) no('owner_name', 'Enter your name — at least 2 letters.');
    if (!normalizePhone(owner.phone)) no('phone', `Enter your 10-digit mobile number, without +91${digits ? ` (you typed ${digits.length} digits)` : ''}.`);
    if (!/^\S+@\S+\.\S+$/.test(owner.email.trim())) no('email', 'Enter your email address, like you@example.com.');
    if (!isStrongPassword(owner.password)) no('password', ERRORS.weak_password!);
    if (!bad) go(3);
  }

  async function create() {
    setError('');
    if (!agree) return setError('Please agree to the terms and privacy policy.');
    if (!navigator.onLine) return setError(ERRORS.offline!);
    setBusy(true);
    const r = await invokeFn<{ slug: string }>('admin', 'register-gym', {
      gym_name: name.trim(), slug: address, city: city.trim(),
      owner_name: owner.owner_name.trim(), phone: owner.phone.trim(), email: owner.email.trim(), password: owner.password,
      ...(chosen ? { plan_id: chosen.id, cycle } : {}),
    });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'slug_taken') { setCheck('taken'); go(1); return fe.set('slug', ERRORS.slug_taken!); }
      if (r.error === 'email_exists') { go(2); return fe.set('email', ERRORS.email_exists!); }
      if (r.error === 'weak_password') { go(2); return fe.set('password', ERRORS.weak_password!); }
      return setError(ERRORS[r.error] ?? errorCopy(r.error));
    }
    setDone({ slug: r.slug, name: name.trim() });
    go(4);
  }

  const checkText: Record<Check, string> = {
    idle: '', checking: 'Checking…', free: `${addressOf(address)} is free`, taken: `${addressOf(address)} is taken. Try another.`,
    invalid: 'Use 3–30 small letters, numbers or hyphens.',
  };
  const strength = passwordStrength(owner.password);
  const tooSmall = chosen && Number(branches) > chosen.max_branches;

  let body: React.ReactNode;
  // Fields appear once the page can respond, so nothing typed during a slow load is wiped.
  if (!hydrated) {
    body = <p role="status" className="m-0 text-mut">Loading…</p>;
  } else if (!info.allowSignups && !done) {
    body = (
      <>
        <h2 id="reg-step" tabIndex={-1} className="m-0 text-[22px] font-bold outline-none">Sign-ups are paused for a short while</h2>
        <p className="m-0 text-mut">We’re onboarding gyms in batches. Leave your details and we’ll call you.</p>
        <Link href="/#contact" className={buttonClass('primary')}>Contact us</Link>
      </>
    );
  } else if (step === 1) {
    body = (
      <>
        <h2 id="reg-step" tabIndex={-1} className="m-0 text-[22px] font-bold outline-none">Tell us about your gym</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Gym name" value={name} error={fe.errors.gym_name} onChange={(e) => { setName(e.target.value); fe.set('gym_name', undefined); }} autoComplete="organization" />
          <Input label="City or area" value={city} error={fe.errors.city} onChange={(e) => { setCity(e.target.value); fe.set('city', undefined); }} autoComplete="address-level2" />
        </div>
        <div className="flex flex-col gap-[5px]">
          <Input
            label="Web address" value={address}
            onChange={(e) => { setSlugEdited(true); fe.set('slug', undefined); setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '')); }}
            aria-describedby="slug-status" aria-invalid={check === 'taken' || check === 'invalid'}
            hint={`Members open it as ${addressOf('yourgym')}`} error={fe.errors.slug}
          />
          <div id="slug-status" aria-live="polite" className={check === 'free' ? 'text-[13px] font-semibold text-grn' : 'text-[13px] font-semibold text-red'}>
            {address ? checkText[check] : ''}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5"><span className="text-[13px] font-semibold text-mut">Branches</span>
            <ChipGroup ariaLabel="Branches" value={branches} onChange={setBranches} options={BRANCHES} /></div>
          <div className="flex flex-col gap-1.5"><span className="text-[13px] font-semibold text-mut">Members today</span>
            <ChipGroup ariaLabel="Members today" value={members} onChange={setMembers} options={MEMBERS} /></div>
        </div>
        <p className="m-0 text-xs text-mut">Branches and members only help us suggest a plan.</p>
        {fe.has && <FormError>Check the highlighted fields above.</FormError>}
        <div className="flex gap-3">
          <Link href="/" className={buttonClass('line')}>Cancel</Link><span className="grow" />
          <Button onClick={next1}>Continue</Button>
        </div>
      </>
    );
  } else if (step === 2) {
    const set = (k: keyof typeof owner, f: Field) => (e: React.ChangeEvent<HTMLInputElement>) => { setOwner({ ...owner, [k]: e.target.value }); fe.set(f, undefined); };
    body = (
      <>
        <h2 id="reg-step" tabIndex={-1} className="m-0 text-[22px] font-bold outline-none">Your owner account</h2>
        <p className="m-0 text-sm text-mut">You’ll sign in to the Gym admin portal with this. You can add staff later.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Your name" value={owner.owner_name} onChange={set('owner_name', 'owner_name')} error={fe.errors.owner_name} autoComplete="name" />
          <Input label="Mobile number" value={owner.phone} onChange={set('phone', 'phone')} error={fe.errors.phone} inputMode="tel" autoComplete="tel" />
        </div>
        <Input label="Email" type="email" value={owner.email} onChange={set('email', 'email')} error={fe.errors.email} autoComplete="email" hint="For signing in and your invoices" />
        <Input label="Password" type="password" value={owner.password} onChange={set('password', 'password')} error={fe.errors.password} autoComplete="new-password" hint="At least 8 characters, not only numbers" />
        <div className="flex gap-1.5" role="meter" aria-label="Password strength" aria-valuemin={0} aria-valuemax={4} aria-valuenow={strength}>
          {[1, 2, 3, 4].map((i) => <span key={i} className="h-1.5 flex-1 rounded-[3px]" style={{ background: strength >= i ? BAR[strength - 1] : 'var(--fill)' }} />)}
        </div>
        {fe.has && <FormError>Check the highlighted fields above.</FormError>}
        <div className="flex gap-3">
          <Button variant="line" onClick={() => go(1)}>Back</Button><span className="grow" />
          <Button onClick={next2}>Continue</Button>
        </div>
      </>
    );
  } else if (step === 3) {
    body = (
      <>
        <h2 id="reg-step" tabIndex={-1} className="m-0 text-[22px] font-bold outline-none">Choose a plan</h2>
        <p className="m-0 text-sm text-mut">Free for {info.trialDays} days. You only pay after the trial if you want to carry on.</p>
        <div className="w-[260px]"><Segmented ariaLabel="Billing" value={cycle} onChange={setCycle} options={[{ value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]} /></div>
        {infoStatus === 'loading' && <p role="status" className="m-0 text-sm text-mut">Loading plans…</p>}
        {infoStatus === 'error' && <p className="m-0 text-sm text-mut">Plans couldn’t be loaded. Your gym will start its free trial on our standard plan, and you can change plan later.</p>}
        <div role="radiogroup" aria-label="Plan" className="grid gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]">
          {info.plans.map((p) => {
            const on = chosen?.id === p.id, pr = planPrice(p, cycle);
            return (
              <button key={p.id} type="button" role="radio" aria-checked={on} onClick={() => setPlanId(p.id)}
                className={`flex flex-col gap-1 rounded-[18px] border-2 p-3.5 text-left ${on ? 'border-[#7C5CFF] bg-viot' : 'border-line'}`}>
                <span className="flex items-center justify-between gap-2"><b className="text-lg">{p.name}</b>
                  {fit?.id === p.id && <span className="rounded-full bg-viod px-2 py-0.5 text-xs font-bold text-white">Best fit</span>}</span>
                <span className="bc text-[28px]">{pr.main}<span className="font-sans text-sm font-normal text-mut normal-case"> /{cycle === 'yearly' ? 'yr' : 'mo'}</span></span>
                <span className="text-xs text-mut">{p.max_branches} branch{p.max_branches > 1 ? 'es' : ''} · {p.max_members.toLocaleString('en-IN')} members · {p.max_staff} staff</span>
              </button>
            );
          })}
        </div>
        {tooSmall && (
          <div className="rounded-[18px] bg-orat p-3.5 text-sm">
            You said {BRANCHES.find((b) => b.value === branches)?.label} branches; {chosen.name} allows {chosen.max_branches}. Pick a bigger plan or add branches later.
          </div>
        )}
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="size-5 accent-[var(--vio)]" />
          <span>I agree to the <a className="font-bold underline" href={withBase('/terms/')}>terms</a> and <a className="font-bold underline" href={withBase('/privacy/')}>privacy policy</a></span>
        </label>
        {error && <FormError>{error}</FormError>}
        <div className="flex gap-3">
          <Button variant="line" onClick={() => go(2)} disabled={busy}>Back</Button><span className="grow" />
          <Button onClick={create} disabled={busy}>{busy ? 'Setting up your gym…' : 'Create my gym'}</Button>
        </div>
      </>
    );
  } else if (done) {
    const links = gymAppLinks(done.slug, { staticSite: env.staticSite, rootDomain: env.rootDomain, site: siteOrigin() });
    body = (
      <>
        <div className="flex flex-col items-center gap-3.5 py-2.5 text-center">
          <span className="grid size-[84px] place-items-center rounded-full text-[#101114]" style={{ background: G.l }}><Icon name="check" size={38} /></span>
          <h2 id="reg-step" tabIndex={-1} className="bc m-0 text-4xl outline-none">{done.name} is ready!</h2>
          <span className="text-mut">Sign in to your Gym admin portal with <b>{owner.email.trim()}</b> and your password. Your free trial runs for {info.trialDays} days.</span>
        </div>
        <div className="flex flex-col gap-2 rounded-[22px] bg-tile p-4">
          <span className="text-xs font-bold text-mut">YOUR APPS</span>
          {links.map((l) => (
            <div key={l.key} className="flex flex-wrap justify-between gap-x-3 text-sm">
              <span>{l.key === 'member' ? 'Member app (share with members)' : l.label}</span><b className="break-all">{l.url.replace(/^https?:\/\//, '')}</b>
            </div>
          ))}
        </div>
        <b className="text-sm">Next steps</b>
        <ol className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
          {['Add your plans and fees', 'Set member ID formats for each branch', 'Add trainers and staff', 'Share your gym link and give members their codes'].map((t, i) => (
            <li key={t} className="flex items-center gap-2.5"><span className="grid size-6 flex-none place-items-center rounded-full bg-tint font-extrabold">{i + 1}</span>{t}</li>
          ))}
        </ol>
        <a className={buttonClass('primary')} href={withBase(portalUrl(done.slug, location.hostname, env.rootDomain, env.staticSite))}>Open gym admin portal</a>
      </>
    );
  }

  const shown = !info.allowSignups && !done ? 0 : step;
  return (
    <main className="min-h-dvh bg-bg p-0 sm:grid sm:place-items-center sm:p-4">
      <div className="grid w-full overflow-hidden bg-card sm:max-w-[980px] sm:rounded-[28px] sm:shadow-card md:grid-cols-[300px_1fr]">
        <aside className="flex flex-col gap-[18px] reg-side p-5 pt-[max(20px,env(safe-area-inset-top))] text-white md:p-7">
          <Link href="/" className="flex items-center gap-2.5 text-white no-underline">
            <i className="grid size-[38px] place-items-center rounded-xl bg-volt text-[#101114]"><Icon name="dumb" size={20} stroke={2.4} /></i>
            <span className="bc text-[22px]">GymPulse</span>
          </Link>
          <h1 className="bc m-0 text-[30px] leading-none">Register your gym</h1>
          <ol aria-label="Steps" className="m-0 flex list-none flex-wrap gap-2.5 p-0 md:flex-col md:gap-3.5">
            {STEPS.map((s, i) => {
              const n = i + 1, state = n === shown ? 'on' : n < shown ? 'done' : '';
              return (
                <li key={s} aria-current={state === 'on' ? 'step' : undefined} className={`flex items-center gap-3 ${state ? '' : 'opacity-55'}`}>
                  <span className={`grid size-[30px] place-items-center rounded-full border-2 text-[13px] font-extrabold ${state === 'on' ? 'border-volt bg-volt text-[#101114]' : state === 'done' ? 'border-white bg-white text-[#101114]' : 'border-white'}`}>
                    {state === 'done' ? '✓' : n}
                  </span>
                  <b className="max-md:sr-only">{s}</b>
                </li>
              );
            })}
          </ol>
          <div className="mt-auto hidden text-[13px] opacity-80 md:block">{info.trialDays}-day free trial · no card needed · cancel any time</div>
        </aside>
        <div className="flex flex-col gap-3.5 p-5 pb-[max(20px,env(safe-area-inset-bottom))] md:p-7">{body}</div>
      </div>
    </main>
  );
}
