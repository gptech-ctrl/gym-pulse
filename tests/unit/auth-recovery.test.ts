import { describe, expect, it } from 'vitest';
import { consumeAuthRedirect, type RecoveryAuth } from '@/lib/auth/recovery';

function fakeAuth(opts: { session?: boolean; exchangeError?: boolean } = {}) {
  const calls: string[] = [];
  let session = !!opts.session;
  const auth: RecoveryAuth = {
    async getSession() {
      calls.push('getSession');
      return { data: { session: session ? {} : null } };
    },
    async setSession(t) {
      calls.push(`setSession:${t.access_token}`);
      session = true;
      return { error: null };
    },
    async verifyOtp(p) {
      calls.push(`verifyOtp:${p.type}:${p.token_hash}`);
      session = true;
      return { error: null };
    },
    async exchangeCodeForSession(code) {
      calls.push(`exchange:${code}`);
      if (opts.exchangeError) return { error: new Error('verifier missing') };
      session = true;
      return { error: null };
    },
  };
  return { auth, calls };
}

describe('consumeAuthRedirect', () => {
  it('implicit links (invite / admin reset e-mails): tokens in the hash → setSession', async () => {
    const f = fakeAuth();
    expect(await consumeAuthRedirect(f.auth, new URL('https://g.test/t/reset/#access_token=AT&refresh_token=RT&type=invite'))).toBe('ok');
    expect(f.calls).toContain('setSession:AT');
  });
  it('token_hash links → verifyOtp with the link type', async () => {
    const f = fakeAuth();
    expect(await consumeAuthRedirect(f.auth, new URL('https://g.test/t/reset/?token_hash=TH&type=recovery'))).toBe('ok');
    expect(f.calls).toContain('verifyOtp:recovery:TH');
  });
  it('PKCE ?code already exchanged by the client on start-up → ok without a second exchange', async () => {
    const f = fakeAuth({ session: true });
    expect(await consumeAuthRedirect(f.auth, new URL('https://g.test/admin/reset/?code=C1'))).toBe('ok');
    expect(f.calls.some((c) => c.startsWith('exchange'))).toBe(false);
  });
  it('PKCE ?code not yet exchanged → exchange; failure → expired', async () => {
    expect(await consumeAuthRedirect(fakeAuth().auth, new URL('https://g.test/admin/reset/?code=C1'))).toBe('ok');
    expect(await consumeAuthRedirect(fakeAuth({ exchangeError: true }).auth, new URL('https://g.test/admin/reset/?code=C1'))).toBe('expired');
  });
  it('nothing in the URL → none', async () => {
    expect(await consumeAuthRedirect(fakeAuth().auth, new URL('https://g.test/admin/reset/?first=1'))).toBe('none');
  });
});
