'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';

/** Copy a link, with a fallback message when the browser blocks the clipboard. */
export function CopyLink({ url }: { url: string }) {
  const [done, setDone] = useState<'copied' | 'failed' | null>(null);
  return (
    <>
      <Button size="sm" variant="line" onClick={() => navigator.clipboard?.writeText(url).then(() => setDone('copied'), () => setDone('failed')) ?? setDone('failed')}>
        {done === 'copied' ? 'Copied ✓' : 'Copy link'}
      </Button>
      {done === 'failed' && <span role="alert" className="self-center text-xs text-red">This browser blocked copying. Select the link above and copy it by hand.</span>}
    </>
  );
}
