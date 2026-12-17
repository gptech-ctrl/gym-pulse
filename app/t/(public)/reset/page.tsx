import { Suspense } from 'react';
import { ResetPasswordFromQuery } from '@/components/auth/FromQuery';

/** Set a new password — states are built and listed in components/auth/ResetPassword.tsx. */
export default function Page() {
  return (
    <Suspense>
      <ResetPasswordFromQuery />
    </Suspense>
  );
}
