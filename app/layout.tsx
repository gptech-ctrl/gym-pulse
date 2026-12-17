import type { Metadata, Viewport } from 'next';
import { BASE_PATH } from '@/lib/base-path';
import { headers } from 'next/headers';
import { Barlow_Condensed, Inter } from 'next/font/google';
import { getRequestApp, getRequestGym } from '@/lib/request-gym';
import { initialThemeScript, initialThemeScriptByPath } from '@/lib/theme';
import { env } from '@/lib/env';
import { buildStaticCsp } from '@/lib/csp';
import { ThemeSyncByPath } from '@/components/shell/ThemeSyncByPath';
import { ThemeSync } from '@/components/shell/ThemeSync';
import { ErrorReporter } from '@/components/shell/ErrorReporter';
import type { ThemePref } from '@/lib/types';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const barlow = Barlow_Condensed({ subsets: ['latin'], weight: ['700', '800'], variable: '--font-barlow', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'GymPulse', template: '%s · GymPulse' },
  description: 'Gym management for members, trainers and owners',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F3F4F7' },
    { media: '(prefers-color-scheme: dark)', color: '#0F1012' },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  if (env.staticSite) return <StaticRoot>{children}</StaticRoot>;
  const [app, gym, h] = await Promise.all([getRequestApp(), getRequestGym(), headers()]);
  const nonce = h.get('x-nonce') ?? undefined;
  const gymDefault: ThemePref =
    app === 'member' ? (gym?.memberTheme ?? 'light') : app === 'trainer' ? (gym?.trainerTheme ?? 'dark') : 'auto';
  return (
    <html lang="en-IN" className={`${inter.variable} ${barlow.variable}`} suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: initialThemeScript(app, gymDefault) }} />
      </head>
      <body>
        <ThemeSync app={app} gymDefault={gymDefault} />
        <ErrorReporter />
        {children}
      </body>
    </html>
  );
}

/**
 * GitHub Pages build: no server, so no request headers. The gym is fixed at build time, the theme script works out
 * the app from the path, and the security policy travels as a meta tag.
 */
async function StaticRoot({ children }: { children: React.ReactNode }) {
  const gym = await getRequestGym();
  const defaults = { member: gym?.memberTheme ?? 'light', trainer: gym?.trainerTheme ?? 'dark' } as const;
  return (
    <html lang="en-IN" className={`${inter.variable} ${barlow.variable}`} suppressHydrationWarning>
      <head>
        <meta httpEquiv="Content-Security-Policy" content={buildStaticCsp({ supabaseUrl: env.supabaseUrl, sentryDsn: env.sentryDsn })} />
        <script dangerouslySetInnerHTML={{ __html: initialThemeScriptByPath(defaults, BASE_PATH) }} />
      </head>
      <body>
        <ThemeSyncByPath defaults={defaults} />
        <ErrorReporter />
        {children}
      </body>
    </html>
  );
}
