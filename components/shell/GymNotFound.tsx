import { withBase } from '@/lib/base-path';
import { env } from '@/lib/env';

// One shared static site: its own home page. Otherwise the main site on the root domain.
const home = () => (env.staticSite ? withBase('/') : `https://${env.rootDomain}`);
const register = () => (env.staticSite ? withBase('/register/') : `https://${env.rootDomain}/register/`);

export function GymNotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col justify-center px-6 text-center">
      <div className="bc text-[40px]">This gym isn&rsquo;t on GymPulse</div>
      <p className="mt-3 text-mut">Check the link your gym shared with you. If you run a gym, you can start a free 14-day trial.</p>
      <a href={home()} className="mx-auto mt-6 inline-flex min-h-[46px] items-center rounded-2xl bg-pri px-5 font-extrabold text-onpri no-underline">Go to GymPulse</a>
      <a href={register()} className="mx-auto mt-4 text-sm font-bold underline">Register your gym</a>
    </main>
  );
}
