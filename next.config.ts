import type { NextConfig } from 'next';

// GitHub Pages build (scripts/build-pages.mjs): plain files in out/, no server, so no response headers.
const staticSite = process.env.NEXT_PUBLIC_STATIC_SITE === '1';
// GitHub Pages serves a repository not named <owner>.github.io under /<repo>/ (set by scripts/build-pages.mjs).
const basePath = staticSite ? (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/+$/, '') : '';

const nextConfig: NextConfig = {
  ...(staticSite ? { output: 'export' as const } : {}),
  ...(basePath ? { basePath } : {}),
  typedRoutes: false,
  // PWA scopes are /m/, /t/, /admin/ — pages must live inside them, so URLs end in a slash.
  trailingSlash: true,
  poweredByHeader: false,
  ...(staticSite ? {} : { headers }),
};

async function headers() {
  const apps = ['m', 't', 'admin'];
  return [
    // Every response. The Content Security Policy is set per request in proxy.ts (it carries a nonce).
    {
      source: '/:path*',
      headers: [
        { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
        // Camera for QR check-in; nothing else a gym app needs.
        {
          key: 'Permissions-Policy',
          value: 'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
        },
      ],
    },
    // The apps are behind sign-in: keep them out of search results.
    ...apps.map((app) => ({
      source: `/${app}/:path*`,
      headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
    })),
    ...apps.map((app) => ({
      source: `/${app}/sw.js`,
      headers: [
        { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
        { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
      ],
    })),
  ];
}

export default nextConfig;
