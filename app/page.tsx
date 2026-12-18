import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { AppsTabs } from '@/components/site/home/AppsTabs';
import { Contact } from '@/components/site/home/Contact';
import { G, IconTile, Laptop, MemberScreen, Phone, TrainerScreen } from '@/components/site/home/Mockups';
import { Pricing } from '@/components/site/home/Pricing';
import { SiteInfoProvider, TrialDays } from '@/components/site/home/SiteInfo';
import { ThemeSwitch } from '@/components/site/home/ThemeSwitch';
import { env } from '@/lib/env';

export const metadata: Metadata = {
  title: 'GymPulse · Gym management app for Indian gyms',
  description: 'Fees, renewals, QR check-ins, trainers and workouts in one place, with an app for the gym admin, trainers and every member. No paid SMS, no app store.',
  openGraph: {
    title: 'GymPulse · Run your gym. Keep your members.',
    description: 'Gym admin portal, trainer app and member app for Indian gyms. 14-day free trial.',
    type: 'website',
  },
};

const SECTIONS = [['features', 'Features'], ['how', 'How it works'], ['benefits', 'Benefits'], ['pricing', 'Pricing'], ['faq', 'FAQ'], ['contact', 'Contact']] as const;

const FEATS = [
  ['rupee', 'Fees & receipts', 'UPI, cash, card, part payments, WhatsApp receipts', G.l],
  ['bell', 'Renewal reminders', 'Automatic: 7 days before the plan ends and during grace', G.y],
  ['qr', 'QR check-in', 'One QR per branch, desk check-in as backup', G.s],
  ['key', 'Gym codes, not OTP', 'Members sign in with a code you share. Zero SMS cost', G.v],
  ['dumb', 'Workout plans', 'Trainers build, members log sets and weights', G.p],
  ['leaf', 'Diet plans', 'Meals, water and simple tracking', G.l],
  ['build', 'Multi-branch', 'Branch filter, staff per branch, compare branches', G.k],
  ['funnel', 'Leads', 'Enquiry to trial to member, with follow-ups', G.s],
  ['trophy', 'Events', 'Competitions and challenges with sign-ups', G.y],
  ['list', 'Daily checklists', 'Opening and closing tasks with photo or QR proof', G.v],
  ['chart', 'Reports', 'Joins, renewals, PT, daily/weekly/monthly attendance', G.p],
  ['tag', 'Member & trainer IDs', 'Your own ID format per branch, made automatically', G.k],
] as const;

const STEPS = [
  ['Register your gym', 'Gym name, owner and plan. Your gym gets its own web address.', G.y],
  ['Add branches & plans', 'Set fees, plans, ID formats and your trainers.', G.v],
  ['Invite members', 'Share your gym link. Give each member their app code.', G.p],
  ['Run the floor', 'Members check in, trainers send plans, fees flow in.', G.l],
] as const;

const LOOP = [
  ['Reminder', 'Push notification 7 days before the plan ends, then on day 1 and 3 of grace.', '#D4FF3A'],
  ['Renew request', 'Member taps Renew in the app; you see it in Approvals.', '#C7B9FF'],
  ['Collect fee', 'UPI or cash in a few taps, even part payments.', '#FFB37A'],
  ['Receipt', 'Plan extended, receipt shared on WhatsApp.', '#8FD3FF'],
] as const;

const FAQ = [
  ['Do my members need to download anything from the Play Store or App Store?', 'No. They open your gym’s link and tap “Add to Home Screen”. The app installs in seconds and opens full screen with your gym’s logo.'],
  ['How do members sign in without OTP?', 'You or your trainer gives each member an app code. It works until their plan ends plus your grace period, on up to the number of phones you choose. No SMS costs.'],
  ['Can I run more than one branch?', 'Yes. Each branch has its own QR, staff and ID format, and you can see one branch or all of them together.'],
  ['Does it work when the internet is slow?', 'Members can see today’s workout and diet and log sets, meals and water offline; they send once the phone is back online. Fees and check-ins need a connection, so nothing is ever counted twice.'],
  ['Can my trainers collect fees?', 'Only if you allow it. Every staff member gets the permissions you choose.'],
  ['What happens after the free trial?', 'Pick a plan and pay to carry on. If you don’t, your data is kept safely and you can restart any time.'],
  ['Is my data safe?', 'Each gym only ever sees its own data, staff see only what their role allows, and changes are logged in the activity log.'],
] as const;

const eyebrow = 'inline-flex items-center gap-2 rounded-full bg-tint px-3 py-1.5 text-[13px] font-extrabold tracking-[.06em] uppercase';
const h2 = 'bc my-3 text-[clamp(34px,4.4vw,56px)] leading-[.95]';
const lead = 'max-w-[600px] text-[clamp(17px,1.6vw,20px)] leading-[1.55] text-ink2';
const wc = 'mx-auto max-w-[1180px] px-5';
const sec = 'scroll-mt-[70px] py-[60px] md:py-[84px]';
const tick = <span aria-hidden="true" className="font-black text-grn">✓</span>;

/** The public home page (UPDATE-PLAN §I, prototype home.html). Not an installable app; shares the apps' tokens and theme. */
export default function SiteHome() {
  return (
    <SiteInfoProvider>
      <header className="sticky top-0 z-40 border-b border-sep bg-[color-mix(in_srgb,var(--bg)_78%,transparent)] backdrop-blur-[14px] backdrop-saturate-[1.4]">
        <div className={`${wc} flex min-h-[68px] items-center gap-2 sm:gap-[18px]`}>
          <Link href="/" className="flex items-center gap-2.5 no-underline">
            <i className="grid size-[38px] place-items-center rounded-xl bg-volt text-[#101114]"><Icon name="dumb" size={22} stroke={2.4} /></i>
            <span className="bc text-[22px] sm:text-[26px]">GymPulse</span>
          </Link>
          <nav aria-label="Sections" className="ml-3 hidden gap-1 lg:flex">
            {SECTIONS.map(([id, l]) => <a key={id} href={`#${id}`} className="rounded-xl px-3 py-2 font-semibold text-ink2 no-underline hover:bg-fill">{l}</a>)}
          </nav>
          <span className="grow" />
          <ThemeSwitch />
          <span className="hidden sm:contents"><Link href="/signin/" className={buttonClass('line')}>Sign in</Link></span>
          <span className="hidden sm:contents"><Link href="/register/" className={buttonClass('primary')}>Register your gym</Link></span>
          <span className="contents sm:hidden"><Link href="/register/" className={buttonClass('primary', 'sm')}>Register your gym</Link></span>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="overflow-hidden pt-14 pb-10" aria-labelledby="hero">
          <div className={`${wc} grid items-center gap-10 lg:grid-cols-[1.05fr_1fr]`}>
            <div>
              <span className={eyebrow}><Icon name="flame" size={16} /> Made for Indian gyms</span>
              <h1 id="hero" className="bc my-4 text-[clamp(46px,6.4vw,88px)] leading-[.92]">
                Run your gym.<br />
                <span className="hl-mark px-1">Keep your members.</span>
              </h1>
              <p className={lead}>
                GymPulse puts fees, renewals, check-ins, trainers and workouts in one place, with an app for you, your trainers and every member.
                No paid SMS, no app store, nothing to install from a shop.
              </p>
              <div className="mt-[22px] flex flex-wrap gap-3">
                <Link href="/register/" className={`${buttonClass('primary')} min-h-[54px] px-6 text-[17px]`}>Start <TrialDays />-day free trial</Link>
                <a href="#how" className={`${buttonClass('soft')} min-h-[54px] px-[22px]`}>See how it works</a>
                <span className="contents sm:hidden"><Link href="/signin/" className={`${buttonClass('line')} min-h-[54px] px-[22px]`}>Sign in</Link></span>
                {env.demoGymSlug && <Link href={`/m/?gym=${encodeURIComponent(env.demoGymSlug)}`} className={`${buttonClass('line')} min-h-[54px]`}>See the demo gym</Link>}
              </div>
              <div className="mt-[22px] flex flex-wrap gap-[18px] text-sm text-ink2">
                {([['No card needed', 'wallet'], ['Works on any phone', 'check'], ['Set up in a day', 'cal']] as const).map(([t, ic]) => (
                  <span key={t} className="flex items-center gap-1.5"><Icon name={ic} size={18} /><b>{t}</b></span>
                ))}
              </div>
            </div>
            <div className="relative h-[440px] origin-top-left max-sm:w-[122%] max-sm:scale-[.82] sm:h-[500px] lg:h-[560px]">
              <Laptop className="absolute top-10 left-0 w-[94%]" />
              <Phone className="gp-float absolute top-[220px] right-[30%] h-[350px] w-[170px]" style={{ animationDuration: '7s', animationDelay: '-2s' }}><TrainerScreen /></Phone>
              <Phone className="gp-float absolute top-[150px] right-[2%] h-[410px] w-[200px]"><MemberScreen /></Phone>
              <div aria-hidden="true" className="gp-float absolute top-1 -left-1.5 flex items-center gap-2 rounded-[14px] bg-card px-3 py-[9px] text-[13px] font-bold shadow-card" style={{ animationDuration: '5s' }}>
                <IconTile name="rupee" bg={G.l} size={28} icon={16} />Fee received · ₹3,999
              </div>
              <div aria-hidden="true" className="gp-float absolute bottom-1.5 left-[30%] hidden items-center gap-2 rounded-[14px] bg-card px-3 py-[9px] text-[13px] font-bold shadow-card sm:flex" style={{ animationDuration: '5s', animationDelay: '-2s' }}>
                <IconTile name="bell" bg={G.y} size={28} icon={16} />Renewal reminder sent
              </div>
            </div>
          </div>
        </section>

        {/* Problem → solution */}
        <section className={sec} aria-labelledby="problem">
          <div className={wc}>
            <div className="mx-auto max-w-[760px] text-center">
              <span className={eyebrow}>The problem</span>
              <h2 id="problem" className={h2}>From registers and reminders to one simple app</h2>
              <p className={`${lead} mx-auto`}>Most gyms still run on notebooks, WhatsApp and memory. Renewals slip, fees go uncollected, and members quietly stop coming.</p>
            </div>
            <div className="mt-10 grid items-stretch gap-4 md:grid-cols-[1fr_64px_1fr]">
              <div className="flex flex-col rounded-[22px] bg-redt p-5">
                <b className="bc text-2xl text-red">Without GymPulse</b>
                {([['Fee register and Excel sheets', 'Hours every week matching cash and UPI'], ['Renewals remembered by chance', 'Members lapse and nobody calls'],
                  ['Workout plans on paper', 'Lost, copied, never updated'], ['Attendance in a book', 'No idea who stopped coming']] as const).map(([a, b], i) => (
                  <div key={a} className={`flex items-start gap-3 py-3 ${i ? 'border-t border-sep' : ''}`}>
                    <IconTile name="x" bg="rgba(215,0,21,.12)" size={34} icon={18} /><div><b>{a}</b><div className="text-sm text-mut">{b}</div></div>
                  </div>
                ))}
              </div>
              <div className="grid place-items-center" aria-hidden="true">
                <span className="grid size-14 place-items-center rounded-full bg-volt text-[26px] font-black text-[#101114] max-md:rotate-90">→</span>
              </div>
              <div className="flex flex-col rounded-[22px] bg-grnt p-5">
                <b className="bc text-2xl text-grn">With GymPulse</b>
                {([['Collect fee in a few taps', 'Receipt on WhatsApp, totals done for you'], ['Automatic renewal reminders', '7 days before, and on day 1 and 3 of grace'],
                  ['Plans in the member’s pocket', 'Trainer edits, member sees it instantly'], ['QR check-in at the door', 'Away 5 days? Their trainer gets a nudge']] as const).map(([a, b], i) => (
                  <div key={a} className={`flex items-start gap-3 py-3 ${i ? 'border-t border-sep' : ''}`}>
                    <IconTile name="check" bg="rgba(36,138,61,.15)" size={34} icon={18} /><div><b>{a}</b><div className="text-sm text-mut">{b}</div></div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Three apps */}
        <section className={`${sec} bg-card`} aria-labelledby="apps">
          <div className={wc}>
            <span className={eyebrow}>Three apps, one gym</span>
            <h2 id="apps" className={h2}>Everyone gets the app they need</h2>
            <AppsTabs />
          </div>
        </section>

        {/* Features */}
        <section id="features" className={sec} aria-labelledby="features-h">
          <div className={wc}>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div><span className={eyebrow}>Features</span><h2 id="features-h" className={h2}>Everything a gym runs on</h2></div>
              <p className={`${lead} max-w-[420px]`}>Built with Kerala gym owners. Simple enough for the front desk, complete enough for a chain.</p>
            </div>
            <div className="mt-[30px] grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {FEATS.map(([ic, t, d, g]) => (
                <article key={t} className="flex flex-col gap-2 rounded-[22px] bg-card p-[18px] shadow-card transition-transform hover:-translate-y-1">
                  <IconTile name={ic} bg={g} />
                  <h3 className="m-0 text-[17px] font-bold">{t}</h3>
                  <span className="text-sm text-mut">{d}</span>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className={`${sec} bg-card`} aria-labelledby="how-h">
          <div className={wc}>
            <div className="text-center">
              <span className={eyebrow}>How it works</span>
              <h2 id="how-h" className={h2}>Live in one day</h2>
              <p className={`${lead} mx-auto`}>No hardware, no app store, no training course.</p>
            </div>
            <ol className="relative m-0 mt-11 grid list-none grid-cols-2 gap-x-4 gap-y-7 p-0 md:grid-cols-4 md:before:absolute md:before:top-[34px] md:before:right-[8%] md:before:left-[8%] md:before:border-t-[3px] md:before:border-dashed md:before:border-line">
              {STEPS.map(([t, d, g], i) => (
                <li key={t} className="relative flex flex-col items-center gap-2.5 text-center">
                  <span className="bc grid size-[68px] place-items-center rounded-full text-[32px] text-[#101114] shadow-[0_0_0_8px_var(--card)]" style={{ background: g }}>{i + 1}</span>
                  <h3 className="m-0 text-lg font-bold">{t}</h3>
                  <span className="max-w-[220px] text-sm text-mut">{d}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Renewal loop */}
        <section className={sec} aria-labelledby="loop">
          <div className={`${wc} grid items-center gap-10 lg:grid-cols-2`}>
            <div className="flex justify-center"><RenewalRing /></div>
            <div>
              <span className={eyebrow}>The renewal loop</span>
              <h2 id="loop" className={h2}>Renewals that happen on their own</h2>
              <p className={lead}>GymPulse watches every plan’s end date. Members get reminded, renew from their phone, and the desk just collects.</p>
              <ol className="m-0 mt-[18px] flex list-none flex-col gap-3 p-0">
                {LOOP.map(([t, d, c], i) => (
                  <li key={t} className="flex items-start gap-3">
                    <span className="grid size-[30px] flex-none place-items-center rounded-full font-extrabold text-[#101114]" style={{ background: c }}>{i + 1}</span>
                    <div><b>{t}</b><div className="text-sm text-mut">{d}</div></div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* Benefits */}
        <section id="benefits" className={`${sec} bg-card`} aria-labelledby="benefits-h">
          <div className={wc}>
            <span className={eyebrow}>Benefits</span>
            <h2 id="benefits-h" className={h2}>What changes in your gym</h2>
            <div className="mt-7 grid gap-4 lg:grid-cols-3">
              <div className="flex flex-col gap-3 rounded-[22px] bg-tile p-5">
                <h3 className="m-0 text-[19px] font-bold">Hours back every week</h3>
                <span className="text-sm text-mut">Typical front-desk time per week, before and after (estimate*)</span>
                {([['Fee tracking', 6, 1], ['Renewal calls', 5, 1.5], ['Attendance & reports', 4, 0.5]] as const).map(([l, a, b]) => (
                  <div key={l} className="flex flex-col gap-1">
                    <span className="text-sm font-bold">{l}</span>
                    <HoursBar label="Before" h={a} color="#FF8A5B" />
                    <HoursBar label="After" h={b} color="#6FBF2A" />
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-3 rounded-[22px] bg-tile p-5">
                <h3 className="m-0 text-[19px] font-bold">Members who stay</h3>
                <span className="text-sm text-mut">Absent members are spotted early and called by their trainer.</span>
                <div className="my-2.5 flex items-center gap-4">
                  <svg viewBox="0 0 120 120" width="120" height="120" role="img" aria-label="Illustrative renewal rate: 82%" className="flex-none">
                    <circle cx="60" cy="60" r="46" fill="none" stroke="var(--fill)" strokeWidth="16" />
                    <circle cx="60" cy="60" r="46" fill="none" stroke="#7C5CFF" strokeWidth="16" strokeDasharray={`${2 * Math.PI * 46 * 0.82} ${2 * Math.PI * 46}`} transform="rotate(-90 60 60)" strokeLinecap="round" />
                    <text x="60" y="68" textAnchor="middle" className="bc" fontSize="30" fill="var(--ink)">82%</text>
                  </svg>
                  <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
                    <li className="flex gap-2">{tick}Away 5 days → trainer nudged</li>
                    <li className="flex gap-2">{tick}Birthday wishes, automatic</li>
                    <li className="flex gap-2">{tick}Reminders on day 1 and 3 of grace</li>
                  </ul>
                </div>
                <span className="text-xs text-mut">Illustrative renewal rate, from the demo gym.</span>
              </div>
              <div className="flex flex-col rounded-[22px] bg-tile p-5">
                <h3 className="m-0 text-[19px] font-bold">No money leaks</h3>
                <span className="mb-2 text-sm text-mut">Every rupee has a receipt, a method and a name next to it.</span>
                {([['Fees due today', '5 members · ₹9,800', 'Follow up', 'bg-orat text-ora'], ['Part payments pending', '3 members', 'Follow up', 'bg-orat text-ora'],
                  ['Collected today', '₹18,500 · 14 payments', 'Done', 'bg-grnt text-grn'], ['Profit this month', 'Collections − expenses', 'Report', 'bg-viod text-white']] as const).map(([a, b, t, c]) => (
                  <div key={a} className="flex items-center justify-between border-t border-sep py-[9px]">
                    <span className="text-sm"><b>{a}</b><div className="text-xs text-mut">{b}</div></span>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${c}`}>{t}</span>
                  </div>
                ))}
                <span className="mt-2 text-xs text-mut">Example figures.</span>
              </div>
            </div>
            <p className="mt-3.5 text-xs text-mut">*Estimates for a gym with about 300 members. Your results will vary.</p>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className={sec} aria-labelledby="pricing-h">
          <div className={wc}>
            <div className="text-center">
              <span className={eyebrow}>Pricing</span>
              <h2 id="pricing-h" className={h2}>Simple plans. <TrialDays /> days free.</h2>
              <p className={`${lead} mx-auto mb-5`}>No setup fee. Cancel any time. Prices exclude GST.</p>
            </div>
            <div role="region" aria-label="Pricing"><Pricing /></div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className={`${sec} bg-card`} aria-labelledby="faq-h">
          <div className={`${wc} max-w-[860px]`}>
            <div className="mb-7 text-center"><span className={eyebrow}>FAQ</span><h2 id="faq-h" className={h2}>Questions gym owners ask</h2></div>
            <div className="flex flex-col gap-2.5">
              {FAQ.map(([q, a]) => (
                <details key={q} className="group rounded-[18px] bg-bg px-5 py-4 shadow-card">
                  <summary className="flex cursor-pointer list-none justify-between gap-2.5 font-bold [&::-webkit-details-marker]:hidden">
                    {q}<span aria-hidden="true" className="text-[22px] leading-none text-mut group-open:hidden">+</span><span aria-hidden="true" className="hidden text-[22px] leading-none text-mut group-open:inline">–</span>
                  </summary>
                  <p className="mt-2.5 mb-0 text-mut">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Contact */}
        <section id="contact" className={sec} aria-labelledby="contact-h">
          <div className={wc}>
            <div className="mb-6 flex flex-col gap-3.5">
              <span className={`${eyebrow} self-start`}>Contact us</span>
              <h2 id="contact-h" className={h2}>Talk to a real person</h2>
              <p className={lead}>Want a demo for your team, help moving from Excel, or a price for a chain of gyms? We’ll get back within one working day.</p>
            </div>
            <Contact />
          </div>
        </section>

        {/* Call to action */}
        <section className="pt-5 pb-[60px] md:pb-[84px]" aria-labelledby="cta">
          <div className={wc}>
            <div className="grid items-center gap-6 rounded-[32px] cta-band p-[clamp(28px,5vw,56px)] text-white lg:grid-cols-[1.3fr_1fr]">
              <div>
                <h2 id="cta" className={`${h2} text-white`}>Your gym, on autopilot.</h2>
                <p className="max-w-[520px] text-lg opacity-85">Register in two minutes. Try every feature free for <TrialDays /> days. We’ll help you move your members in.</p>
              </div>
              <div className="flex flex-col gap-2.5">
                <Link href="/register/" className={`${buttonClass('volt')} min-h-14 text-[17px]`}>Register your gym</Link>
                <a href="#contact" className="inline-flex min-h-[50px] items-center justify-center rounded-2xl bg-white/10 font-extrabold text-white no-underline">Book a free demo</a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-sep pt-10 pb-[60px] text-sm text-mut">
        <div className={`${wc} flex flex-wrap items-center justify-between gap-5`}>
          <div className="flex items-center gap-2.5">
            <i className="grid size-[38px] place-items-center rounded-xl bg-volt text-[#101114]"><Icon name="dumb" size={20} stroke={2.4} /></i>
            <span className="bc text-[22px] text-ink">GymPulse</span>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-[18px]">
            <a href="#features">Features</a><a href="#pricing">Pricing</a><a href="#contact">Contact</a>
            <Link href="/signin/">Sign in</Link><Link href="/register/">Register your gym</Link>
          </nav>
          <div>© {new Date().getFullYear()} GymPulse · <Link href="/privacy/" className="underline">Privacy policy</Link> · <Link href="/terms/" className="underline">Terms</Link></div>
        </div>
      </footer>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify([
        { '@context': 'https://schema.org', '@type': 'Organization', name: 'GymPulse', email: env.contactEmail },
        { '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'GymPulse', applicationCategory: 'BusinessApplication', operatingSystem: 'Web (installable PWA)',
          description: 'Gym management for Indian gyms: gym admin portal, trainer app and member app.' },
      ]) }} />
    </SiteInfoProvider>
  );
}

function HoursBar({ label, h, color }: { label: string; h: number; color: string }) {
  return (
    <div className="flex items-center gap-2.5 text-sm">
      <span className="w-11 text-xs text-mut">{label}</span>
      <div className="h-3.5 flex-1 overflow-hidden rounded-[7px] bg-fill"><span className="block h-full rounded-[7px]" style={{ width: `${(h / 6) * 100}%`, background: color }} /></div>
      <b className="w-7 text-xs">{h}h</b>
    </div>
  );
}

/** Four arcs, one per step of the renewal loop (SVG, drawn at build time). */
function RenewalRing() {
  const colors = ['#D4FF3A', '#C7B9FF', '#FFB37A', '#8FD3FF'];
  const R = 120, c = 160, pt = (deg: number) => [c + R * Math.cos((deg * Math.PI) / 180), c + R * Math.sin((deg * Math.PI) / 180)] as const;
  return (
    <svg viewBox="0 0 320 320" width="100%" className="max-w-[420px]" role="img" aria-label="Renewal loop: reminder, renew request, collect fee, receipt, and round again">
      <circle cx={c} cy={c} r={R} fill="none" stroke="var(--fill)" strokeWidth="26" />
      {colors.map((col, i) => {
        const [x0, y0] = pt(i * 90 - 86), [x1, y1] = pt((i + 1) * 90 - 94);
        return <path key={col} d={`M ${x0} ${y0} A ${R} ${R} 0 0 1 ${x1} ${y1}`} fill="none" stroke={col} strokeWidth="26" strokeLinecap="round" />;
      })}
      {colors.map((col, i) => {
        const [x, y] = pt(i * 90 - 45);
        return (
          <g key={`n${col}`}>
            <circle cx={x} cy={y} r="20" fill="#16181D" />
            <text x={x} y={y + 6} textAnchor="middle" className="bc" fontSize="18" fill="#D4FF3A">{i + 1}</text>
          </g>
        );
      })}
      <text x={c} y={c - 4} textAnchor="middle" className="bc" fontSize="40" fill="var(--ink)">Renew</text>
      <text x={c} y={c + 22} textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--mut)">on repeat, automatically</text>
    </svg>
  );
}
