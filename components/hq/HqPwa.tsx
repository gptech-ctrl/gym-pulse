'use client';

import { useEffect } from 'react';
import { withBase } from '@/lib/base-path';

/** Registers the console's own worker (/hq/sw.js, scope /hq/): offline page and installability. */
export function HqPwa() {
  useEffect(() => {
    if ('serviceWorker' in navigator) void navigator.serviceWorker.register(withBase('/hq/sw.js'), { scope: withBase('/hq/') }).catch(() => undefined);
  }, []);
  return null;
}
