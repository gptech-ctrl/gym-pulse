'use client';

import { env } from '@/lib/env';
import { appPathname } from '@/lib/base-path';
import { appFromPath } from '@/lib/tenant';
import { sendToSentry } from '@/supabase/functions/_shared/sentry.ts';

/** Report a browser error to Sentry (no-op without NEXT_PUBLIC_SENTRY_DSN). Only the path is sent, never the query. */
export function reportError(err: unknown): void {
  if (!env.sentryDsn || typeof location === 'undefined') return;
  void sendToSentry(env.sentryDsn, err, { app: appFromPath(appPathname()), where: appPathname() });
}
