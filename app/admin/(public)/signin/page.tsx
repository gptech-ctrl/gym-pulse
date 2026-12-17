import { Suspense } from 'react';
import { StaffSignIn } from '@/components/auth/StaffSignIn';
import { StaffSignInFromQuery } from '@/components/auth/FromQuery';

export default function Page() {
  return (
    <Suspense fallback={<StaffSignIn title="Sign in" />}>
      <StaffSignInFromQuery title="Sign in" />
    </Suspense>
  );
}
