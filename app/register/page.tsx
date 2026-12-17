import type { Metadata } from 'next';
import { RegisterForm } from '@/components/site/RegisterForm';

export const metadata: Metadata = { title: 'Register your gym' };

export default function RegisterPage() {
  return <RegisterForm />;
}
