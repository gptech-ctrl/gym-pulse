'use client';

import type { ReactNode } from 'react';
import { useToast } from '@/components/ui/Toast';
import { doneText } from '@/components/ui/States';
import { callRpc } from '@/lib/data/rpc';
import { portalActionError } from '@/components/portal/states';

/**
 * A settings write with a toast; resolves true on success.
 * - `ok` is the success toast (use doneText to say what happens next).
 * - `copy` gives page-specific wording for server codes.
 * - `onError` can place a code under a form field; return true to skip the toast.
 * Offline is never queued: settings change how the whole gym works, so the toast says to reconnect.
 * On 'signed_out' nothing is shown here; the shell keeps what was typed and asks to sign in again.
 */
export function useSave(reload: () => void) {
  const toast = useToast();
  return async (fn: string, args: Record<string, unknown>, ok: ReactNode = doneText('Saved.', 'Everyone sees the change the next time their app refreshes.'),
    copy: Record<string, string> = {}, onError?: (code: string) => boolean) => {
    const r = await callRpc('admin', fn, args);
    if (r.ok) { toast({ text: ok }); reload(); return true; }
    if (r.error === 'signed_out' || onError?.(r.error)) return false;
    toast({ text: copy[r.error] ?? portalActionError(r.error, 'This setting') });
    return false;
  };
}
