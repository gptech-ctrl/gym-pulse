import { withBase } from '@/lib/base-path';
export const metadata = { title: 'Offline' };

/** Shown by the HQ worker when a page that was never opened is opened offline. The console needs the network. */
export default function Offline() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col justify-center gap-3 px-6">
      <h1 className="bc text-[36px] leading-[0.95]">You&apos;re offline</h1>
      <p className="m-0 text-ink2">The HQ console reads live data, so it needs a connection. Connect to Wi-Fi or mobile data, then try again.</p>
      <a href={withBase('/hq/')} className="font-bold underline">Try again</a>
    </main>
  );
}
