'use client';

import { useEffect, useState } from 'react';
import { withBase } from '@/lib/base-path';
import { useRouter } from 'next/navigation';
import { AuthFrame, FormError } from './AuthFrame';
import { useAuth } from './AuthGate';
import { authErrorCopy } from '@/lib/auth/copy';
import { getAuthBackend } from '@/lib/auth/session';
import { env } from '@/lib/env';
import { consumeAuthRedirect } from '@/lib/auth/recovery';
import { APP_PATH } from '@/lib/types';
import { isStrongPassword } from '@/supabase/functions/_shared/password.ts';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { useHydrated } from '@/lib/use-hydrated';
import { doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';

type Field = 'password' | 'again';
const FIELD: Record<string, Field> = { weak_password: 'password', same_password: 'password' };

/**
 * Set a new password: after an emailed reset link (token in the URL), or forced at first sign-in (?first=1).
 *
 * States that can't happen here: empty / no results (one form, no list or search), loading skeleton / slow saved copy
 * (nothing is loaded except the link check, which runs in the background), offline queueing (a password is never
 * saved to send later — it must be set while connected; the typed fields are kept).
 * Built: per-field errors (new password rules, repeat must match), expired link (what happened + a way to get a new
 * link), save errors (offline / server) with what to do, success (toast + straight into the app), session expired
 * is the same as an expired link.
 */
export function ResetPassword({ first }: { first: boolean }) {
  const { app, refresh } = useAuth();
  const router = useRouter();
  const hydrated = useHydrated();
  const toast = useToast();
  const [error, setError] = useState('');
  const [field, setField] = useState<{ name: Field; msg: string } | null>(null);
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!env.configured) return;
    import('@/lib/supabase/client').then(async ({ supabaseBrowser }) => {
      const r = await consumeAuthRedirect(supabaseBrowser(app).auth, new URL(location.href));
      if (r === 'expired') setExpired(true);
      if (r === 'ok') {
        history.replaceState(null, '', location.pathname + (first ? '?first=1' : '')); // drop tokens from the URL
        refresh();
      }
    });
  }, [app, first, refresh]);

  return (
    <AuthFrame title={first ? 'Choose your password' : 'Set a new password'}>
      <p className="text-sm text-mut">
        {first ? 'The gym admin set a temporary password for you. Choose your own to continue.' : 'At least 8 characters, not only numbers.'}
      </p>
      <form
        className="flex flex-col gap-3"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const pw = String(f.get('password') ?? '');
          const again = String(f.get('again') ?? '');
          setError('');
          if (!isStrongPassword(pw)) return setField({ name: 'password', msg: authErrorCopy('weak_password') });
          if (pw !== again) return setField({ name: 'again', msg: "The two passwords don't match. Type the same password in both boxes." });
          setField(null);
          setBusy(true);
          const r = await getAuthBackend().changePassword(app, pw);
          setBusy(false);
          if (!r.ok) {
            if (FIELD[r.error]) return setField({ name: FIELD[r.error]!, msg: authErrorCopy(r.error) });
            if (r.error === 'signed_out' || r.error === 'expired') return setExpired(true);
            return setError(r.error === 'offline' ? "You're offline. Connect to Wi-Fi or mobile data, then tap Save password again — what you typed is kept." : authErrorCopy(r.error));
          }
          toast({ text: doneText('Password saved.', 'Use it the next time you sign in.') });
          refresh();
          router.replace(`/${APP_PATH[app]}/`);
        }}
      >
        <Input label="New password" name="password" type="password" autoComplete="new-password" error={field?.name === 'password' ? field.msg : undefined} />
        <Input label="Repeat password" name="again" type="password" autoComplete="new-password" error={field?.name === 'again' ? field.msg : undefined} />
        {expired && (
          <FormError>
            This link has expired or was already used. <a className="underline" href={withBase(`/${APP_PATH[app]}/forgot/`)}>Ask for a new link</a>, or sign in with your current password.
          </FormError>
        )}
        {error && <FormError>{error}</FormError>}
        <Button type="submit" block disabled={busy || !hydrated}>Save password</Button>
      </form>
    </AuthFrame>
  );
}
