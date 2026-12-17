import { notFound } from 'next/navigation';
import { env } from '@/lib/env';
import { Gallery } from './Gallery';

export const metadata = { title: 'UI kit', robots: { index: false } };

export default function DevUiPage() {
  if (process.env.NODE_ENV === 'production' && !env.devPages) notFound();
  return <Gallery />;
}
