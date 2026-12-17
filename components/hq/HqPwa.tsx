'use client';

import { useEffect } from 'react';

/** Registers the console's own worker (/hq/sw.js, scope /hq/): offline page and installability. */
export function HqPwa() {
  useEffect(() => {
    if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/hq/sw.js', { scope: '/hq/' }).catch(() => undefined);
  }, []);
  return null;
}
