import type { Metadata, Viewport } from 'next';
import { HqPwa } from '@/components/hq/HqPwa';
import { withBase } from '@/lib/base-path';

export const metadata: Metadata = {
  title: { default: 'GymPulse HQ', template: '%s · GymPulse HQ' },
  description: 'GymPulse super admin console',
  manifest: withBase('/hq/manifest.webmanifest'),
  robots: { index: false, follow: false },
  icons: { icon: [{ url: withBase('/icons/hq/192.png'), sizes: '192x192', type: 'image/png' }], apple: [{ url: withBase('/icons/hq/180.png'), sizes: '180x180' }] },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#101114' };

/** The HQ console (SUPER-ADMIN-AND-REPORTS §2): no gym, its own installable app scoped to /hq/. */
export default function HqLayout({ children }: { children: React.ReactNode }) {
  return <div data-app="hq" style={{ ['--accent' as string]: '#D4FF3A' }}><HqPwa />{children}</div>;
}
