'use client';

import { useEffect } from 'react';
import { appPathname } from '@/lib/base-path';
import { useToast } from '@/components/ui/Toast';
import { clearDraft, restoreFields, takeDraft } from '@/lib/states/drafts';

/**
 * After signing in again on the page where the session expired: fill back what was typed there (same account
 * only). Waits up to 10 s for the form to appear, since pages load their data first.
 */
export function DraftRestorer({ userId }: { userId: string }) {
  const toast = useToast();
  useEffect(() => {
    const path = `${appPathname()}${location.search}`; // same key expireSession saved it under
    const d = takeDraft(localStorage, path, userId);
    if (!d) return;
    let tries = 0;
    const t = setInterval(() => {
      tries++;
      const root = document.querySelector('main') ?? document.body;
      const n = restoreFields(root, d.fields);
      if (n > 0 || tries > 33) {
        clearInterval(t);
        clearDraft(localStorage);
        if (n > 0) toast({ text: <><b>Welcome back.</b> We filled in what you typed before your session expired. Check it and save.</> }, 7000);
      }
    }, 300);
    return () => clearInterval(t);
  }, [userId, toast]);
  return null;
}
