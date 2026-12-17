'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { reportError } from '@/lib/monitoring';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

/** A page that breaks shows this inside the portal shell instead of a blank screen. */
export default function PortalError({ error, reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  useEffect(() => reportError(error), [error]);
  return (
    <Card className="mt-6 space-y-3">
      <div className="text-lg font-bold">This page hit a problem</div>
      <p className="m-0 text-sm text-mut">Nothing you saved is lost. Try again, or go back to the dashboard.</p>
      <div className="flex gap-2">
        <Button onClick={reset}>Try again</Button>
        <Button variant="line" onClick={() => router.push('/admin/')}>Dashboard</Button>
      </div>
    </Card>
  );
}
