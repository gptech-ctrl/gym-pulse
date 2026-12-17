'use client';

import { useSearchParams } from 'next/navigation';
import { ResetPassword } from './ResetPassword';
import { StaffSignIn } from './StaffSignIn';

// Read the page's ?query in the browser, so the page itself can be plain HTML (works on a static host too).

/** Staff sign-in with the phone filled in from ?phone= (links from the owner's invite). */
export function StaffSignInFromQuery({ title }: { title: string }) {
  return <StaffSignIn title={title} initialPhone={useSearchParams().get('phone') ?? undefined} />;
}

/** Set a new password; ?first=1 is the forced change after a temporary password. */
export function ResetPasswordFromQuery() {
  return <ResetPassword first={useSearchParams().get('first') === '1'} />;
}
