'use client';

import { useState } from 'react';
import { withBase } from '@/lib/base-path';
import { AuthFrame, FormError } from './AuthFrame';
import { useAuth } from './AuthGate';
import { authErrorCopy } from '@/lib/auth/copy';
import { getAuthBackend } from '@/lib/auth/session';
import { normalizePhone } from '@/lib/phone';
import { APP_PATH } from '@/lib/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { useHydrated } from '@/lib/use-hydrated';

/**
 * Forgot password (all three apps' /forgot pages).
 *
 * States that can't happen here: loading/slow/empty/offline-saved-copy (nothing is loaded — it's one field),
 * no results (no search), permission denied (it's a public page), session expired (nobody is signed in).
 * Built: per-field error under Email (how to fix it), send errors (offline / too many tries / server) with what to do,
 * busy button while sending, success (what happens next and how long the link works). The typed email is kept.
 */
export function ForgotPassword() {
  const { app, slug } = useAuth();
  const hydrated = useHydrated();
  const [fieldError, setFieldError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  return (
    <AuthFrame title="Reset password">
      <a className="text-sm font-bold" href={withBase(`/${APP_PATH[app]}/signin/`)}>‹ Back to sign in</a>
      {sent ? (
        <Card className="space-y-1 bg-grnt">
          <div className="font-bold">If that email has an account, a reset link is on its way.</div>
          <div className="text-sm">Open it on this phone within 1 hour to choose a new password. Not there in a few minutes? Check spam, or come back and send it again.</div>
        </Card>
      ) : (
        <form
          className="flex flex-col gap-3"
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            const email = String(new FormData(e.currentTarget).get('email') ?? '').trim();
            setError('');
            if (!email.includes('@')) {
              return setFieldError(normalizePhone(email)
                ? "Phone-only accounts can't reset by email. Ask the gym admin to reset it."
                : email ? 'That doesn’t look like an email address. Check it has an @, like name@example.com.' : 'Enter your email address.');
            }
            setFieldError('');
            setBusy(true);
            const r = await getAuthBackend().forgotPassword(app, slug, email);
            setBusy(false);
            if (r.ok) setSent(true);
            else setError(r.error === 'offline' ? "You're offline. Connect to Wi-Fi or mobile data, then send again — your email is kept." : authErrorCopy(r.error));
          }}
        >
          <p className="text-sm text-mut">We&apos;ll email you a link to set a new password.</p>
          <Input label="Email" name="email" type="email" autoComplete="email" error={fieldError || undefined} onChange={() => fieldError && setFieldError('')} />
          {error && <FormError>{error}</FormError>}
          <Button type="submit" block disabled={!hydrated || busy}>{busy ? 'Sending…' : 'Send reset link'}</Button>
        </form>
      )}
      <Card className="bg-tile text-sm shadow-none">Only use a mobile number? Ask the gym admin to reset your password from Staff &amp; roles.</Card>
    </AuthFrame>
  );
}
