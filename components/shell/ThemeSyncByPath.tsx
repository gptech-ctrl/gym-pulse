'use client';

import { usePathname } from 'next/navigation';
import { appFromPath } from '@/lib/tenant';
import type { ThemePref } from '@/lib/types';
import { ThemeSync } from './ThemeSync';

/** Static host: no server to say which app a page belongs to, so it comes from the path. */
export function ThemeSyncByPath({ defaults }: { defaults: { member: ThemePref; trainer: ThemePref } }) {
  const app = appFromPath(usePathname() ?? '/');
  const gymDefault: ThemePref = app === 'member' ? defaults.member : app === 'trainer' ? defaults.trainer : 'auto';
  return <ThemeSync app={app === 'hq' ? 'site' : app} gymDefault={gymDefault} />;
}
