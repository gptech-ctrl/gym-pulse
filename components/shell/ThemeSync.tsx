'use client';

import { useEffect } from 'react';
import { resolveTheme, themeStorageKey, isThemePref, THEME_CHANGE_EVENT } from '@/lib/theme';
import type { AppKind, ThemePref } from '@/lib/types';

/** Always mounted: keeps html.dark in step with the stored choice and, in Auto, with the system. */
export function ThemeSync({ app, gymDefault }: { app: AppKind | 'site'; gymDefault: ThemePref }) {
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const v = localStorage.getItem(themeStorageKey(app));
      const pref = isThemePref(v) ? v : gymDefault;
      document.documentElement.classList.toggle('dark', resolveTheme(pref, mq.matches) === 'dark');
    };
    apply();
    mq.addEventListener('change', apply);
    window.addEventListener(THEME_CHANGE_EVENT, apply);
    window.addEventListener('storage', apply);
    return () => {
      mq.removeEventListener('change', apply);
      window.removeEventListener(THEME_CHANGE_EVENT, apply);
      window.removeEventListener('storage', apply);
    };
  }, [app, gymDefault]);
  return null;
}
