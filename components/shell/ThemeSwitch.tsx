'use client';

import { useSyncExternalStore } from 'react';
import { Segmented } from '@/components/ui/Segmented';
import { isThemePref, themeStorageKey, THEME_CHANGE_EVENT } from '@/lib/theme';
import type { AppKind, ThemePref } from '@/lib/types';

function subscribe(cb: () => void) {
  window.addEventListener('storage', cb);
  window.addEventListener(THEME_CHANGE_EVENT, cb);
  return () => {
    window.removeEventListener('storage', cb);
    window.removeEventListener(THEME_CHANGE_EVENT, cb);
  };
}

/** Light / Dark / Auto. Writes the choice; ThemeSync (in the root layout) applies it. */
export function ThemeSwitch({ app, gymDefault, onChange }: { app: AppKind | 'site'; gymDefault: ThemePref; onChange?: (v: ThemePref) => void }) {
  const key = themeStorageKey(app);
  const pref = useSyncExternalStore(
    subscribe,
    () => {
      const v = localStorage.getItem(key);
      return isThemePref(v) ? v : gymDefault;
    },
    () => gymDefault,
  );
  return (
    <Segmented
      ariaLabel="Theme"
      value={pref}
      options={[
        { value: 'light', label: 'Light' },
        { value: 'dark', label: 'Dark' },
        { value: 'auto', label: 'Auto' },
      ]}
      onChange={(v) => {
        localStorage.setItem(key, v);
        window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
        onChange?.(v);
      }}
    />
  );
}
