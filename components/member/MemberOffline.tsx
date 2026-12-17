'use client';

import { useState } from 'react';
import { withBase } from '@/lib/base-path';

// Self-contained styles: this page must look right even when no CSS file is cached (offline, after a deploy).
const S = {
  main: { margin: '0 auto', display: 'flex', minHeight: '100dvh', maxWidth: 440, flexDirection: 'column', justifyContent: 'center', padding: 'env(safe-area-inset-top) 24px 0', textAlign: 'center', fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif', color: 'var(--ink, #16181D)' },
  icon: { margin: '0 auto 20px', display: 'grid', placeItems: 'center', width: 80, height: 80, borderRadius: 26, background: 'var(--card, #fff)', fontSize: 36, boxShadow: '0 6px 24px rgba(22,24,29,.07)' },
  h1: { margin: 0, fontSize: 40, lineHeight: 1, fontWeight: 800, textTransform: 'uppercase', fontFamily: 'var(--font-barlow), "Arial Narrow", system-ui, sans-serif' },
  p: { margin: '8px 0 0', color: 'var(--mut, #6B6E76)', fontSize: 15, lineHeight: 1.45 },
  list: { margin: '16px 0 0', padding: '12px 16px', borderRadius: 18, background: 'var(--card, #fff)', textAlign: 'left', fontSize: 14, lineHeight: 1.6, listStyle: 'none' },
  btn: { margin: '24px auto 0', minHeight: 46, padding: '0 20px', borderRadius: 16, border: 0, background: 'var(--pri, #16181D)', color: 'var(--onpri, #fff)', fontWeight: 800, fontSize: 15, cursor: 'pointer' },
  link: { display: 'inline-flex', alignItems: 'center', margin: '8px auto 0', minHeight: 44, color: 'var(--ink, #16181D)', fontWeight: 800, fontSize: 15 },
  note: { margin: '8px 0 0', color: 'var(--ora, #C2410C)', fontSize: 14, fontWeight: 700 },
} satisfies Record<string, React.CSSProperties>;

/**
 * Member offline fallback: shown for a member page that was never opened on this phone while there's no connection.
 * States: offline (what still works, Try again, Go to Home). Try again checks the connection first, so a tap while
 * still offline says so instead of reloading into the same page.
 * Can't happen here: loading/empty/no results/validation/success — the page has no data and no form; permission and
 * session expiry are handled once the real page loads.
 */
export function MemberOffline({ appName }: { appName: string }) {
  const [still, setStill] = useState(false);
  return (
    <main style={S.main}>
      <div aria-hidden="true" style={S.icon}>📡</div>
      <h1 style={S.h1}>You&rsquo;re offline</h1>
      <p style={S.p}>This page isn&rsquo;t saved on your phone yet. Connect to Wi-Fi or mobile data to open it. Pages you&rsquo;ve opened in {appName} still work:</p>
      <ul style={S.list}>
        <li>✓ Home, your plan and membership card — as last loaded</li>
        <li>✓ Tick sets, meals and water — sent when you&rsquo;re back online</li>
        <li>✗ Check-in, bookings and payments — need a connection (or ask the desk)</li>
      </ul>
      {still && <p role="status" style={S.note}>Still offline. Check Wi-Fi or mobile data, then try again.</p>}
      <button type="button" style={S.btn} onClick={() => (navigator.onLine ? location.reload() : setStill(true))}>Try again</button>
      <a href={withBase('/m/')} style={S.link}>Go to Home</a>
    </main>
  );
}
