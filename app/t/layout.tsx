import type { Viewport } from 'next';
import { GymRoot } from '@/components/shell/GymBound';
import { GymProvider } from '@/components/shell/GymProvider';
import { appColor } from '@/lib/pwa/manifest';
import { appMetadata } from '@/lib/pwa/app-metadata';
import { getRequestGym } from '@/lib/request-gym';

export const generateMetadata = () => appMetadata('trainer');

/** Status bar = the gym's colour for this app (spec §5 branding, §10.6). */
export async function generateViewport(): Promise<Viewport> {
  const gym = await getRequestGym();
  return { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: gym ? appColor('trainer', gym) : '#16181D' };
}

/** A server host knows the gym from the address; the static site works it out in the browser (GymProvider). */
export default async function Layout({ children }: { children: React.ReactNode }) {
  const gym = await getRequestGym();
  return (
    <GymProvider initial={gym}>
      <GymRoot app="trainer">{children}</GymRoot>
    </GymProvider>
  );
}
