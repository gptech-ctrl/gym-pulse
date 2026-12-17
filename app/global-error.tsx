'use client';

import { useEffect } from 'react';
import { reportError } from '@/lib/monitoring';

/** Last-resort screen when a page breaks outside a nearer error boundary. */
export default function GlobalError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => reportError(error), [error]);
  return (
    <html lang="en-IN">
      <body style={{ fontFamily: 'system-ui, sans-serif', margin: 0 }}>
        <main style={{ maxWidth: 440, margin: '0 auto', padding: '96px 24px', textAlign: 'center' }}>
          <h1 style={{ fontSize: 28 }}>Something went wrong</h1>
          <p style={{ color: '#5b5f6b' }}>Nothing you saved is lost. Try again in a moment.</p>
          <button onClick={reset} style={{ minHeight: 46, padding: '0 20px', borderRadius: 16, border: 0, background: '#16181D', color: '#fff', fontWeight: 800 }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
