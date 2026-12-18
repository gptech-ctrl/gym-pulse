'use client';

import { useEffect, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { themeStorageKey } from '@/lib/theme';

/** Light/dark for the public site; remembered on this device like the apps' own switch. */
export function ThemeSwitch() {
  const [dark, setDark] = useState<boolean | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the theme the head script already applied
  useEffect(() => setDark(document.documentElement.classList.contains('dark')), []);
  const flip = () => {
    const next = !document.documentElement.classList.contains('dark');
    document.documentElement.classList.toggle('dark', next);
    try { localStorage.setItem(themeStorageKey('site'), next ? 'dark' : 'light'); } catch { /* private mode: this visit only */ }
    setDark(next);
  };
  return (
    <button type="button" onClick={flip} disabled={dark === null} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      className="grid size-11 place-items-center rounded-xl hover:bg-fill">
      <Icon name={dark ? 'sun' : 'moon'} size={20} />
    </button>
  );
}
