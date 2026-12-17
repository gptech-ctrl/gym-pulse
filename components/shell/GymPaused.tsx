import { waLink } from '@/lib/portal/share';

export type GymContact = { name: string; phone: string | null; whatsapp: string | null };

/**
 * SUPER-ADMIN-AND-REPORTS §2.4: shown to members and staff while the gym's GymPulse account is disabled ("App paused").
 * The gym admin sees "Account paused" instead (components/portal/status/AccountPaused). `kind` is kept for callers
 * that pass the old access value; every value means paused now (Update 1.1 has no pending gyms).
 */
export function GymPaused({ gym }: { gym: GymContact; kind?: string }) {
  const wa = gym.whatsapp ?? gym.phone;
  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col justify-center gap-3 px-6 text-center">
      <h1 className="bc text-[40px] leading-[0.95]">App paused</h1>
      <p className="text-ink2">{`${gym.name}’s app is paused for now. Your details are safe. Please contact the gym.`}</p>
      <div className="mt-3 flex flex-col gap-2">
        {wa && <a className="inline-flex min-h-[46px] items-center justify-center rounded-2xl bg-pri px-5 font-extrabold text-onpri no-underline" href={waLink(wa)}>WhatsApp the gym</a>}
        {gym.phone && <a className="inline-flex min-h-[46px] items-center justify-center rounded-2xl border-2 border-line px-5 font-extrabold no-underline" href={`tel:${gym.phone}`}>Call the gym</a>}
      </div>
    </main>
  );
}
