import Link from 'next/link';
import { buttonClass } from '@/components/ui/Button';
import { env } from '@/lib/env';

const APPS = [
  {
    name: 'Member app',
    who: 'For your members',
    points: ['Check in with a QR code at the door', 'Workout and diet plans from their trainer', 'Membership, fees and receipts', 'Book personal training, join events', 'Progress, inbox and reminders'],
  },
  {
    name: 'Trainer & front desk app',
    who: 'For trainers and the desk',
    points: ['Member list with today’s check-ins', 'Write workout and diet plans', 'Collect fees and send receipts', 'Daily checklists', 'Give members their app codes'],
  },
  {
    name: 'Gym admin portal',
    who: 'For you, the gym admin',
    points: ['Dashboard of the day and the month', 'Members, plans, fees and GST receipts', 'Attendance, retention and leads', 'Reports with Excel and PDF export', 'Branches, staff roles and expenses'],
  },
];

const FEATURES = [
  ['QR check-in', 'Members scan at the door; the desk sees who is in, live.'],
  ['Fees and GST receipts', 'Collect by cash or UPI and send a numbered receipt.'],
  ['Workouts and diet', 'Trainers build plans; members follow them on their phone.'],
  ['Reports', 'Revenue, attendance and renewals, exported to Excel or PDF, or emailed on a schedule.'],
  ['Retention and leads', 'See who has stopped coming and follow up enquiries.'],
  ['Announcements and events', 'Reach every member’s phone with notifications.'],
  ['Branches and staff', 'Run several branches with roles for trainers and desk staff.'],
  ['Personal training', 'Members book sessions; trainers see their day.'],
] as const;

const BENEFITS = [
  ['Nothing to install from a store', 'The apps open from a link and can be added to the home screen like any app.'],
  ['No SMS costs', 'Sign-in codes go out on WhatsApp from your desk phone.'],
  ['Works on a weak connection', 'Check-ins and fee entries made offline send once the phone is back online.'],
  ['Your gym’s name on it', 'Members see your gym’s name and colours, not ours.'],
  ['Your members’ data stays private', 'Each gym sees only its own members.'],
  ['Free trial', 'Every new gym starts with a 14-day free trial.'],
] as const;

const STEPS = [
  ['Register your gym', 'Pick your gym’s web address and create the Gym admin account.'],
  ['Add your team and members', 'Add trainers, desk staff and members from the portal.'],
  ['Share the link', 'Members and staff sign in from your gym’s link, or from Sign in on this page with your gym code.'],
] as const;

function Heading({ id, children }: { id: string; children: React.ReactNode }) {
  return <h2 id={id} className="bc text-[34px] leading-none">{children}</h2>;
}

export default function SiteHome() {
  const wa = env.contactPhone?.replace(/^\+/, '');
  return (
    <main className="mx-auto max-w-[960px] px-5 pt-[max(24px,env(safe-area-inset-top))] pb-20">
      <header className="flex items-center justify-between gap-3">
        <div className="bc text-2xl">GymPulse</div>
        <nav aria-label="Site" className="flex items-center gap-2">
          <a href="#contact" className="hidden px-2 text-sm font-semibold text-mut sm:inline">Contact</a>
          <Link href="/signin/" className={buttonClass('line', 'sm')}>Sign in</Link>
        </nav>
      </header>

      <section aria-labelledby="hero" className="mt-10">
        <h1 id="hero" className="bc text-[48px] leading-[.95] sm:text-[60px]">Run your gym from your phone</h1>
        <p className="mt-4 max-w-[600px] text-lg text-mut">
          GymPulse gives your gym three apps — one for members, one for trainers and the front desk, and a portal for you — so check-ins, fees,
          plans and reports all live in one place.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/register/" className={buttonClass('primary')}>Register your gym</Link>
          <Link href="/signin/" className={buttonClass('line')}>Sign in</Link>
          {env.demoGymSlug && <Link href={`/m/?gym=${encodeURIComponent(env.demoGymSlug)}`} className={buttonClass('line')}>See the demo gym</Link>}
        </div>
        <p className="mt-3 text-sm text-mut">14-day free trial. Members and staff of a gym on GymPulse: tap Sign in.</p>
      </section>

      <section aria-labelledby="apps" className="mt-16">
        <Heading id="apps">Three apps, one gym</Heading>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {APPS.map((a) => (
            <article key={a.name} className="rounded-[22px] bg-card p-5 shadow-card">
              <div className="text-xs font-extrabold tracking-wide text-mut uppercase">{a.who}</div>
              <h3 className="mt-1 text-lg font-extrabold">{a.name}</h3>
              <ul className="mt-3 space-y-1.5 text-sm text-ink2">
                {a.points.map((p) => <li key={p}>• {p}</li>)}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="features" className="mt-16">
        <Heading id="features">Features</Heading>
        <dl className="mt-5 grid gap-x-6 gap-y-4 sm:grid-cols-2">
          {FEATURES.map(([t, d]) => (
            <div key={t}>
              <dt className="font-extrabold">{t}</dt>
              <dd className="text-sm text-mut">{d}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="benefits" className="mt-16">
        <Heading id="benefits">Why gyms choose GymPulse</Heading>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 md:grid-cols-3">
          {BENEFITS.map(([t, d]) => (
            <div key={t} className="rounded-[22px] bg-tile p-4">
              <h3 className="font-extrabold">{t}</h3>
              <p className="mt-1 text-sm text-mut">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="how" className="mt-16">
        <Heading id="how">How it works</Heading>
        <ol className="mt-5 grid gap-4 md:grid-cols-3">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="rounded-[22px] bg-card p-5 shadow-card">
              <div className="bc text-3xl text-mut">{i + 1}</div>
              <h3 className="mt-1 font-extrabold">{t}</h3>
              <p className="mt-1 text-sm text-mut">{d}</p>
            </li>
          ))}
        </ol>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/register/" className={buttonClass('primary')}>Register your gym</Link>
        </div>
      </section>

      <section id="contact" aria-labelledby="contact-h" className="mt-16 rounded-[22px] bg-card p-6 shadow-card">
        <Heading id="contact-h">Contact us</Heading>
        <p className="mt-2 text-mut">Questions about GymPulse, a demo for your gym, or help getting set up — we’re happy to help.</p>
        <ul className="mt-4 space-y-2 font-semibold">
          <li>Email: <a href={`mailto:${env.contactEmail}`} className="underline">{env.contactEmail}</a></li>
          {env.contactPhone && <li>Phone: <a href={`tel:${env.contactPhone}`} className="underline">{env.contactPhone}</a></li>}
          {wa && <li><a href={`https://wa.me/${wa}`} className="underline" target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a></li>}
        </ul>
      </section>

      <footer className="mt-16 flex flex-wrap gap-4 text-sm text-mut">
        <Link href="/privacy/" className="underline">Privacy policy</Link>
        <Link href="/terms/" className="underline">Terms</Link>
        <Link href="/register/" className="underline">Register your gym</Link>
        <Link href="/signin/" className="underline">Sign in</Link>
      </footer>
    </main>
  );
}
