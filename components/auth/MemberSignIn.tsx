'use client';

import { useState } from 'react';
import { withBase } from '@/lib/base-path';
import { useRouter } from 'next/navigation';
import { AuthFrame, ExpiredNotice, FormError, LegalLinks, NotConnected } from './AuthFrame';
import { nextFromLocation } from '@/lib/states/expiry';
import { env } from '@/lib/env';
import { useAuth } from './AuthGate';
import { authErrorCopy } from '@/lib/auth/copy';
import { getAuthBackend } from '@/lib/auth/session';
import { normalizePhone } from '@/lib/phone';
import { InstallRow } from '@/components/shell/InstallRow';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Overlay';
import { useHydrated } from '@/lib/use-hydrated';
import { REQUEST_SENT } from '@/supabase/functions/_shared/messages.ts';

type Stage =
  | { k: 'form' }
  | { k: 'expired'; endsOn?: string; phone?: string; whatsapp?: string }
  | { k: 'device'; limit: number; requested: boolean }
  | { k: 'choose' };

type Props = { gymShort: string; graceDays?: number };

export function MemberSignIn(props: Props) {
  return env.configured ? <MemberSignInForm {...props} /> : <NotConnected />;
}

function MemberSignInForm({ gymShort }: Props) {
  const { slug, refresh } = useAuth();
  const router = useRouter();
  const hydrated = useHydrated();
  const [phone, setPhone] = useState(''); // kept after submit for "Ask to reset" and "Open trainer app"
  const [error, setError] = useState('');
  const [fieldErr, setFieldErr] = useState<{ phone?: string; code?: string }>({});
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<Stage>({ k: 'form' });
  const [askOpen, setAskOpen] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Read the form, not state: a fast typist (or a slow phone) can type before React hydrates.
    const f = new FormData(e.currentTarget);
    const phone = String(f.get('phone') ?? '');
    const code = String(f.get('code') ?? '').replace(/\D/g, '');
    setPhone(phone);
    const digits = phone.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
    const errs = {
      phone: normalizePhone(phone) ? undefined : !digits ? 'Enter the mobile number the gym has for you.' : `Enter all 10 digits of your mobile number, without +91 (you typed ${digits.length}).`,
      code: /^\d{6}$/.test(code) ? undefined : !code ? 'Enter the 6-digit code from the front desk.' : `The gym code is 6 digits, numbers only (you typed ${code.length}).`,
    };
    setFieldErr(errs);
    setError('');
    if (errs.phone || errs.code) return;
    setBusy(true);
    const r = await getAuthBackend().memberSignIn(slug, phone, code);
    setBusy(false);
    if (r.ok) {
      refresh();
      if (r.also_staff) setStage({ k: 'choose' });
      else router.replace(nextFromLocation('member'));
      return;
    }
    const d = r.detail ?? {};
    if (r.error === 'expired') setStage({ k: 'expired', endsOn: d.ends_on as string, phone: d.gym_phone as string, whatsapp: d.whatsapp as string });
    else if (r.error === 'device_limit') setStage({ k: 'device', limit: Number(d.limit ?? 2), requested: false });
    else if (r.error === 'wrong_code') setFieldErr({ code: `${authErrorCopy(r.error)} Codes are 6 digits; ask for a new one below if yours doesn't work.` });
    else setError(authErrorCopy(r.error));
  }

  if (stage.k === 'expired') {
    const wa = stage.whatsapp?.replace(/\D/g, '');
    return (
      <AuthFrame title="Membership ended">
        <p className="text-mut">{authErrorCopy('expired', { ends_on: stage.endsOn })}</p>
        <p className="text-sm text-mut">Your history and plans are saved.</p>
        {stage.phone && <a className={buttonClass('soft', undefined, true)} href={`tel:${stage.phone}`}>Call the gym</a>}
        {wa && <a className={buttonClass('whatsapp', undefined, true)} href={`https://wa.me/${wa}`}>WhatsApp the gym</a>}
        <Button variant="line" block onClick={() => setStage({ k: 'form' })}>Back</Button>
      </AuthFrame>
    );
  }

  if (stage.k === 'device') {
    return (
      <AuthFrame title={`Already on ${stage.limit} phones`}>
        <p className="text-mut">{authErrorCopy('device_limit', { limit: stage.limit })}</p>
        <p className="text-sm text-mut">Sign out on one of them, or ask the gym to reset your phones.</p>
        {stage.requested ? (
          <Card className="bg-grnt">{REQUEST_SENT}</Card>
        ) : (
          <Button
            block
            onClick={async () => {
              await getAuthBackend().requestCode(slug, phone);
              setStage({ ...stage, requested: true });
            }}
          >
            Ask to reset my phones
          </Button>
        )}
        <Button variant="line" block onClick={() => setStage({ k: 'form' })}>Back</Button>
      </AuthFrame>
    );
  }

  if (stage.k === 'choose') {
    return (
      <AuthFrame title="Open as">
        <p className="text-mut">You&apos;re a member and on the team here. Switch any time.</p>
        <Button block onClick={() => router.replace(nextFromLocation('member'))}>Open as member · my workouts, diet, payments</Button>
        <a className={buttonClass('soft', undefined, true)} href={withBase(`/t/signin/?phone=${encodeURIComponent(normalizePhone(phone) ?? phone)}`)}>
          Open trainer app · sign in with your password
        </a>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title={<>Welcome to<br />{gymShort}</>}>
      <ExpiredNotice />
      <p className="text-sm text-mut">Sign in with your mobile number and the 6-digit code the gym gave you. No SMS needed.</p>
      <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
        <Input label="Mobile number" name="phone" inputMode="tel" autoComplete="tel" defaultValue={phone} error={fieldErr.phone} />
        <Input
          label="Gym code"
          hint="6 digits"
          error={fieldErr.code}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          name="code"
          className="tracking-[.3em]"
        />
        {error && <FormError>{error}</FormError>}
        <Button type="submit" block disabled={busy || !hydrated}>{busy ? 'Signing in…' : 'Sign in'}</Button>
      </form>
      <p className="text-center text-xs text-mut">You stay signed in on this phone.</p>
      <Button variant="ghost" onClick={() => setAskOpen(true)}>Don&apos;t have a code? Ask the gym</Button>
      <a className="text-center text-sm font-bold" href={withBase('/t/signin/')}>Trainer or staff? Sign in with a password ›</a>
      <Card pad={false}><InstallRow /></Card>
      <LegalLinks />
      <AskForCode open={askOpen} onClose={() => setAskOpen(false)} initialPhone={phone} />
    </AuthFrame>
  );
}

function AskForCode({ open, onClose, initialPhone }: { open: boolean; onClose: () => void; initialPhone: string }) {
  const { slug } = useAuth();
  const [state, setState] = useState<'form' | 'sent'>('form');
  const [error, setError] = useState('');
  return (
    <Sheet open={open} onClose={onClose} title="Ask the gym for a code">
      {state === 'sent' ? (
        <div className="flex flex-col gap-3">
          <Card className="bg-grnt">{REQUEST_SENT}</Card>
          <p className="text-sm text-mut">The front desk or your trainer will check it&apos;s you, then send the code on WhatsApp.</p>
          <Button block onClick={onClose}>Done</Button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const phone = String(f.get('phone') ?? '');
            const name = String(f.get('name') ?? '').trim();
            if (!normalizePhone(phone)) return setError('Enter your 10-digit mobile number.');
            const r = await getAuthBackend().requestCode(slug, phone, name || undefined);
            if (r.ok) setState('sent');
            else setError(authErrorCopy(r.error));
          }}
        >
          <Input label="Mobile number" name="phone" inputMode="tel" defaultValue={initialPhone} />
          <Input label="Your name" name="name" hint="Optional" />
          {error && <FormError>{error}</FormError>}
          <Button type="submit" block>Send request</Button>
        </form>
      )}
    </Sheet>
  );
}
