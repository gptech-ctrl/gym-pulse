'use client';

import { useEffect } from 'react';
import { ToastProvider, useToast } from '@/components/ui/Toast';
import { InstallPrompt } from '@/components/shell/InstallPrompt';
import { registerServiceWorker } from '@/lib/pwa/register';
import type { AppKind } from '@/lib/types';

/** Forms can set this while the user is typing so we never reload mid-form. */
export function setFormDirty(dirty: boolean) {
  (window as unknown as { __gpDirty?: boolean }).__gpDirty = dirty;
}

function UpdateWatcher({ app }: { app: AppKind }) {
  const toast = useToast();
  useEffect(() => {
    registerServiceWorker(app, (apply) => {
      toast(
        {
          text: 'New version ready',
          action: {
            label: 'Reload',
            onClick: () => {
              // Never reload in the middle of a form.
              if ((window as unknown as { __gpDirty?: boolean }).__gpDirty || document.querySelector('form[data-dirty="true"]')) {
                toast({ text: 'Finish or save your form first, then tap Reload.' });
              } else apply();
            },
          },
        },
        0,
      );
    }).catch(() => {});
  }, [app, toast]);
  return null;
}

/** Wraps every page of an app: worker registration, update toast, install sheet. */
export function PwaShell({ app, appName, children }: { app: AppKind; appName: string; children: React.ReactNode }) {
  return (
    <ToastProvider>
      <UpdateWatcher app={app} />
      {children}
      <InstallPrompt app={app} appName={appName} />
    </ToastProvider>
  );
}
