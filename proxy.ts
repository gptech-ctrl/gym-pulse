import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { env } from '@/lib/env';
import { appFromPath, isValidSlug, resolveSlug } from '@/lib/tenant';
import { getGymPublic } from '@/lib/gym-public';
import { buildCsp } from '@/lib/csp';

export const GYM_HEADER = 'x-gym-slug';
export const GYM_COOKIE = 'gym';
export const APP_HEADER = 'x-gp-app';
export const NONCE_HEADER = 'x-nonce';

export async function proxy(req: NextRequest) {
  // hq.<root> serves the HQ console, which lives under /hq/.
  const hostname = (req.headers.get('host') ?? '').split(':')[0]!.toLowerCase();
  if (env.rootDomain && hostname === `hq.${env.rootDomain}` && !req.nextUrl.pathname.startsWith('/hq')) {
    const url = req.nextUrl.clone();
    url.pathname = `/hq${req.nextUrl.pathname === '/' ? '/' : req.nextUrl.pathname}`;
    return NextResponse.redirect(url);
  }
  const searchGym = req.nextUrl.searchParams.get('gym');
  const slug = resolveSlug({
    host: req.headers.get('host') ?? '',
    rootDomain: env.rootDomain,
    devSlug: env.devGymSlug,
    searchGym,
    cookieGym: req.cookies.get(GYM_COOKIE)?.value,
  });

  const headers = new Headers(req.headers);
  headers.delete(GYM_HEADER); // never trust a client-sent value
  if (slug) headers.set(GYM_HEADER, slug);
  headers.set(APP_HEADER, appFromPath(req.nextUrl.pathname));

  // A fresh nonce per request: Next reads it from the request's CSP header and stamps it on its own scripts.
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp({ nonce, supabaseUrl: env.supabaseUrl, sentryDsn: env.sentryDsn, https: req.nextUrl.protocol === 'https:',
    dev: process.env.NODE_ENV === 'development' });
  headers.set(NONCE_HEADER, nonce);
  headers.set('content-security-policy', csp);

  const res = NextResponse.next({ request: { headers } });
  res.headers.set('content-security-policy', csp);
  if (slug && isValidSlug(searchGym) && searchGym === slug && (await getGymPublic(slug))) {
    res.cookies.set(GYM_COOKIE, slug, { path: '/', sameSite: 'lax', secure: req.nextUrl.protocol === 'https:', maxAge: 60 * 60 * 24 * 365 });
  }
  const app = appFromPath(req.nextUrl.pathname);
  if (env.configured && app !== 'site') await refreshSupabaseSession(req, res, app);
  return res;
}

/** Keeps the app's Supabase auth cookie (sb-gp-{app}) fresh; the browser client reads it. */
async function refreshSupabaseSession(req: NextRequest, res: NextResponse, app: string) {
  const supabase = createServerClient(env.supabaseUrl!, env.supabaseKey!, {
    cookieOptions: { name: `sb-gp-${app}` },
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => list.forEach(({ name, value, options }) => res.cookies.set(name, value, options)),
    },
  });
  await supabase.auth.getUser().catch(() => undefined);
}

export const config = {
  // Image files skip the proxy, except the app icons: they are drawn for the gym the proxy works out.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|webp|woff2?)$).*)', '/icons/:path*'],
};
