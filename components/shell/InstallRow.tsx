'use client';

import { openInstallSheet } from '@/components/shell/InstallPrompt';

/** "Install app" row, always available from Profile / Settings. */
export function InstallRow() {
  return (
    <button type="button" onClick={openInstallSheet} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left">
      <span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-xl bg-tint">⬇︎</span>
      <span className="grow font-bold">Install app</span>
      <span aria-hidden="true" className="text-mut">›</span>
    </button>
  );
}
