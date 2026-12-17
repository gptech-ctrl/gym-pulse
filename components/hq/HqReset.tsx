'use client';

import { useEffect, useState } from 'react';
import { withBase } from '@/lib/base-path';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { consumeAuthRedirect } from '@/lib/auth/recovery';
import { supabaseHq } from '@/lib/supabase/client';
import { isStrongPassword } from '@/supabase/functions/_shared/password.ts';

/** HQ invite / reset link → choose a password (12+ characters), then the console asks for two-step setup. */
export function HqReset() {
  const [link, setLink] = useState<'checking' | 'ok' | 'expired'>('checking');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void consumeAuthRedirect(supabaseHq().auth as never, new URL(location.href)).then(async (r) => {
      const has = !!(await supabaseHq().auth.getSession()).data.session;
      setLink(r === 'expired' || (r === 'none' && !has) ? 'expired' : 'ok');
    });
  }, []);

  return (
    <main className="mx-auto max-w-[440px] space-y-4 px-4 pt-16">
      <div className="text-sm font-bold text-mut">GymPulse HQ</div>
      <h1 className="m-0 text-2xl font-extrabold">Choose your password</h1>
      {link === 'expired' ? (
        <p role="alert" className="m-0 font-semibold text-red">This link has expired or was already used. Ask a super admin to send a new invite.</p>
      ) : (
        <Card>
          <form className="space-y-3" onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const pw = String(f.get('password') ?? ''), again = String(f.get('again') ?? '');
            if (pw.length < 12 || !isStrongPassword(pw)) return setErr('Use at least 12 characters, not only numbers.');
            if (pw !== again) return setErr("The two passwords don't match.");
            setBusy(true);
            setErr(null);
            const { error } = await supabaseHq().auth.updateUser({ password: pw });
            setBusy(false);
            if (error) return setErr(navigator.onLine ? 'That password was not accepted. Try a different one.' : "You're offline. Connect and try again — what you typed is kept.");
            location.replace(new URL(withBase('/hq/'), location.origin).href);
          }}>
            <Input label="New password" name="password" type="password" autoComplete="new-password" disabled={link !== 'ok'} />
            <Input label="Repeat password" name="again" type="password" autoComplete="new-password" disabled={link !== 'ok'} />
            {err && <p role="alert" className="m-0 text-sm font-semibold text-red">{err}</p>}
            <Button type="submit" disabled={busy || link !== 'ok'}>{busy ? 'Saving…' : 'Save password'}</Button>
            <p className="m-0 text-xs text-mut">Next you’ll set up two-step sign-in with an authenticator app.</p>
          </form>
        </Card>
      )}
    </main>
  );
}
