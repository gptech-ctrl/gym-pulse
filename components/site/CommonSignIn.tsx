'use client';

import { useEffect, useState } from 'react';
import { AuthFrame, FormError, LegalLinks, NotConnected } from '@/components/auth/AuthFrame';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { env } from '@/lib/env';
import { BASE_PATH, withBase } from '@/lib/base-path';
import { fetchGymPublic, rememberSlug, storedSlug } from '@/lib/static-gym';
import { gymCodeFrom, signinTarget, type AppKey } from '@/lib/site/signin';
import { useHydrated } from '@/lib/use-hydrated';

const WHO: { app: AppKey; label: string; hint: string }[] = [
  { app: 'm', label: 'Member', hint: 'Your workouts, check-in QR and membership' },
  { app: 't', label: 'Trainer or front desk', hint: 'Members, plans, check-ins and fees' },
  { app: 'admin', label: 'Gym admin', hint: 'The portal for running the gym' },
];

/**
 * One sign-in address for every gym (/signin/). The gym still has to be known — accounts belong to a gym — so
 * it asks who you are and your gym's code (or its link), checks the gym exists, and opens that gym's sign-in.
 * It never looks a gym up from a phone number: that would tell anyone which gym a number belongs to.
 * States: checking (button busy), gym not found, offline/network error (typed values kept).
 */
export function CommonSignIn() {
  return env.configured ? <Form /> : <NotConnected />;
}

function Form() {
  const hydrated = useHydrated();
  const [app, setApp] = useState<AppKey>('m');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the gym this phone used last, after hydration
  useEffect(() => setCode((c) => c || storedSlug() || ''), []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const slug = gymCodeFrom(code, env.rootDomain);
    if (!slug) {
      setError('Type your gym’s code — the word after ?gym= in your gym’s link, for example irontemple.');
      return;
    }
    setBusy(true);
    try {
      const gym = await fetchGymPublic(slug);
      if (!gym) {
        setError(`No gym with the code “${slug}”. Check the code with your gym, or open the link your gym shared.`);
        return;
      }
      rememberSlug(slug);
      location.assign(signinTarget(app, slug, { staticSite: env.staticSite, hostname: location.hostname, rootDomain: env.rootDomain, basePath: BASE_PATH }));
    } catch {
      setError(navigator.onLine ? 'Couldn’t check your gym right now. Try again in a moment.' : 'You’re offline. Connect to Wi-Fi or mobile data and tap Continue again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame eyebrow="GymPulse" title="Sign in">
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-[13px] font-semibold text-mut">I am a</legend>
          {WHO.map((w) => (
            <label key={w.app} className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-3 ${app === w.app ? 'border-pri' : 'border-line'}`}>
              <input type="radio" name="who" value={w.app} checked={app === w.app} onChange={() => setApp(w.app)} className="mt-1" />
              <span>
                <span className="block font-extrabold">{w.label}</span>
                <span className="block text-sm text-mut">{w.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <Input
          label="Gym code or link"
          hint="Ask your gym, or paste the link they shared. This phone remembers it."
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
        />
        {error && <FormError>{error}</FormError>}
        <Button type="submit" block disabled={!hydrated || busy}>{busy ? 'Checking…' : 'Continue'}</Button>
      </form>
      <p className="text-center text-sm text-mut">
        Run a gym? <a href={withBase('/register/')} className="underline">Register your gym</a> · <a href={withBase('/')} className="underline">About GymPulse</a>
      </p>
      <LegalLinks />
    </AuthFrame>
  );
}
