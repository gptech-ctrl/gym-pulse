import type { Metadata } from 'next';
import { CommonSignIn } from '@/components/site/CommonSignIn';

export const metadata: Metadata = { title: 'Sign in' };

export default function SignInPage() {
  return <CommonSignIn />;
}
