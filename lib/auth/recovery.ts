/**
 * Turn whatever an auth e-mail link put in the URL into a session:
 * - #access_token=… (implicit links, e.g. invites and resets sent from Edge Functions)
 * - ?token_hash=…&type=… (token-hash e-mail templates)
 * - ?code=… (PKCE; the browser client usually exchanges it on start-up, so only exchange if it hasn't)
 */
export type RecoveryAuth = {
  getSession(): Promise<{ data: { session: unknown } }>;
  setSession(t: { access_token: string; refresh_token: string }): Promise<{ error: unknown }>;
  verifyOtp(p: { type: 'recovery' | 'invite' | 'magiclink' | 'email'; token_hash: string }): Promise<{ error: unknown }>;
  exchangeCodeForSession(code: string): Promise<{ error: unknown }>;
};

export async function consumeAuthRedirect(auth: RecoveryAuth, url: URL): Promise<'ok' | 'expired' | 'none'> {
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  const at = hash.get('access_token'), rt = hash.get('refresh_token');
  if (at && rt) return (await auth.setSession({ access_token: at, refresh_token: rt })).error ? 'expired' : 'ok';
  if (hash.get('error')) return 'expired';

  const th = url.searchParams.get('token_hash');
  if (th) {
    const type = (url.searchParams.get('type') ?? 'recovery') as 'recovery' | 'invite' | 'magiclink' | 'email';
    return (await auth.verifyOtp({ type, token_hash: th })).error ? 'expired' : 'ok';
  }

  const code = url.searchParams.get('code');
  if (code) {
    if ((await auth.getSession()).data.session) return 'ok';
    return (await auth.exchangeCodeForSession(code)).error ? 'expired' : 'ok';
  }
  return 'none';
}
