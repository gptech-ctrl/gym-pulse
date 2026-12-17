import { Suspense } from 'react';
import { ResetPasswordFromQuery } from '@/components/auth/FromQuery';

/**
 * Set a new password (from a reset link, or ?first=1 after a temporary password). States live in
 * components/auth/ResetPassword. States that can't happen here: empty, no results and permission denied — there's
 * one form and no list.
 */
export default function Page() {
  return (
    <Suspense>
      <ResetPasswordFromQuery />
    </Suspense>
  );
}
