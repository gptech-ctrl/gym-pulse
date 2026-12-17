import Link from 'next/link';
import { buttonClass } from '@/components/ui/Button';
import { env } from '@/lib/env';

export default function SiteHome() {
  return (
    <main className="mx-auto max-w-[960px] px-5 pt-[max(24px,env(safe-area-inset-top))] pb-20">
      <div className="bc text-2xl">GymPulse</div>
      <h1 className="bc mt-10 text-[56px] leading-[.95]">Run your gym from your phone</h1>
      <p className="mt-4 max-w-[560px] text-lg text-mut">Member app, trainer app and Gym admin portal, branded for your gym. No app store, no SMS costs.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/register" className={buttonClass('primary')}>Register your gym</Link>
        {env.demoGymSlug && <Link href={`/m/?gym=${encodeURIComponent(env.demoGymSlug)}`} className={buttonClass('line')}>See the demo gym</Link>}
      </div>
      <footer className="mt-20 flex gap-4 text-sm text-mut">
        <Link href="/privacy/" className="underline">Privacy policy</Link>
        <Link href="/terms/" className="underline">Terms</Link>
      </footer>
    </main>
  );
}
