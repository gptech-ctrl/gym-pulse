import { ForgotPassword } from '@/components/auth/ForgotPassword';

/**
 * Forgot password (Gym admin portal). The states live in components/auth/ForgotPassword (shared with the other apps).
 * States that can't happen here: empty, no results, permission denied and session expired — the user isn't
 * signed in and there's no list.
 */
export default function Page() {
  return <ForgotPassword />;
}
