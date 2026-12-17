import { Suspense } from 'react';
import { HqSignIn } from '@/components/hq/HqSignIn';

export const metadata = { title: 'Sign in' };

export default function Page() {
  return <Suspense><HqSignIn /></Suspense>;
}
