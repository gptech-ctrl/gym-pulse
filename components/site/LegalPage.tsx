import Link from 'next/link';

export const LEGAL_UPDATED = '10 December 2026';

/** Plain reading layout for the privacy policy and terms. */
export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-[720px] px-5 pt-[max(32px,env(safe-area-inset-top))] pb-20 leading-relaxed">
      <Link href="/" className="bc text-2xl no-underline">GymPulse</Link>
      <h1 className="bc mt-8 text-[44px] leading-[.95]">{title}</h1>
      <p className="mt-2 text-sm text-mut">Last updated {LEGAL_UPDATED}</p>
      <div className="legal mt-6 space-y-4 [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-extrabold [&_li]:ml-5 [&_li]:list-disc">{children}</div>
      <p className="mt-10 text-sm text-mut">
        <Link href="/privacy/" className="underline">Privacy policy</Link> · <Link href="/terms/" className="underline">Terms</Link> · Questions:{' '}
        <a href="mailto:support@gympulse.app" className="underline">support@gympulse.app</a>
      </p>
    </main>
  );
}
