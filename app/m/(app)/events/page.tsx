'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Loaded } from '@/components/portal/Page';
import { memberCall, useMemberRpc } from '@/components/member/data';
import { MemberHeader } from '@/components/member/MemberHeader';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Overlay';
import { EmptyState, Skeleton, doneText } from '@/components/ui/States';
import { Tag } from '@/components/ui/Tag';
import { useToast } from '@/components/ui/Toast';
import { errorCopy } from '@/lib/data/copy';
import { dayLabel } from '@/lib/dates';
import { formatINR } from '@/lib/money';

type Ev = {
  id: string; name: string; kind: string; starts_on: string; ends_on: string | null; fee_paise: number; categories: string[]; description: string | null;
  registration: { category: string | null; paid: boolean; approved: boolean } | null;
};
type Data = { events: Ev[]; leaderboard: { name: string; visits: number; me: boolean }[] };

/**
 * Events + visits leaderboard.
 * States built: loading (event-card + leaderboard skeleton), error (LoadError + retry), offline (last copy; applying
 * isn't queued and says why), slow (Loaded), empty (no events → turn on event alerts in Profile; empty leaderboard
 * explains how to join), validation (category under the choices), success (toast: pay at the desk / you're in),
 * session expired (shell).
 * Can't happen here:
 * - No results: there's no search or filter on this page.
 * - Permission denied: every member can see their gym's events; the list is scoped to their gym.
 */
export default function EventsPage() {
  const q = useMemberRpc<Data>('member_events');
  const [applying, setApplying] = useState<Ev | null>(null);
  return (
    <div className="space-y-3">
      <MemberHeader title="Events" back="/m/" />
      <Loaded q={q} home="/m/" offlineNote="Events and the leaderboard below are from your last visit. Applying needs a connection."
        skeleton={<><Skeleton className="h-36 rounded-[22px]" /><Skeleton className="h-36 rounded-[22px]" /><Skeleton className="h-4 w-48" /><Skeleton className="h-40 rounded-[22px]" /></>}>{(d) => (
        <>
          {d.events.length ? d.events.map((e) => <EventCard key={e.id} e={e} onApply={() => setApplying(e)} />)
            : <Card><EmptyState title="No events right now" body="Your gym hasn’t announced a challenge or meet yet. Turn on gym news to hear when one opens."
              action={<Link href="/m/profile/" className={buttonClass('line')}>Turn on gym news</Link>} /></Card>}
          <SectionLabel>Leaderboard · visits this month</SectionLabel>
          <Card>
            {d.leaderboard.length ? (
              <ol aria-label="Leaderboard" className="m-0 list-none space-y-2 p-0">
                {d.leaderboard.map((l, i) => (
                  <li key={`${l.name}-${i}`} className={`flex items-center gap-3 text-sm ${l.me ? 'font-extrabold' : ''}`}>
                    <span className="bc w-6 text-lg">{i + 1}</span><span className="grow">{l.name}{l.me && ' (you)'}</span><b>{l.visits}</b>
                  </li>
                ))}
              </ol>
            ) : <p className="m-0 text-sm text-mut">No one on the leaderboard yet. Turn it on in Profile to join.</p>}
          </Card>
          {applying && <ApplyModal e={applying} onClose={() => setApplying(null)} onDone={() => { setApplying(null); q.reload(); }} />}
        </>
      )}</Loaded>
    </div>
  );
}

function EventCard({ e, onApply }: { e: Ev; onApply: () => void }) {
  const r = e.registration;
  const when = e.ends_on && e.ends_on !== e.starts_on ? `${dayLabel(e.starts_on)} – ${dayLabel(e.ends_on)}` : dayLabel(e.starts_on, { weekday: true });
  return (
    <article aria-label={e.name} className="rounded-[22px] bg-card p-4 shadow-[var(--shadow)]">
      <div className="flex items-start justify-between gap-2">
        <div><b className="block text-lg">{e.name}</b><span className="text-sm text-mut">{when}</span></div>
        <Tag tone={e.fee_paise ? 'violet' : 'green'}>{e.fee_paise ? formatINR(e.fee_paise) : 'Free'}</Tag>
      </div>
      {e.description && <p className="mb-0 mt-2 text-sm">{e.description}</p>}
      <div className="mt-3 flex items-center justify-between gap-2">
        {r ? (
          <span className="text-sm font-bold">
            {r.approved ? "You're in" : 'Applied · waiting'}{r.category ? ` · ${r.category}` : ''}
            {e.fee_paise > 0 && <span className="block text-xs font-normal text-mut">{r.paid ? 'Paid' : 'Pay the fee at the desk'}</span>}
          </span>
        ) : <span className="text-xs text-mut">{e.categories.length ? e.categories.join(' · ') : 'Open to everyone'}</span>}
        {!r && <Button onClick={onApply}>Apply</Button>}
      </div>
    </article>
  );
}

function ApplyModal({ e, onClose, onDone }: { e: Ev; onClose: () => void; onDone: () => void }) {
  const [cat, setCat] = useState<string | null>(e.categories.length === 1 ? e.categories[0]! : null);
  const [err, setErr] = useState<string | null>(null);
  const [catErr, setCatErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <Modal open onClose={onClose} title={`Apply · ${e.name}`}>
      <form className="space-y-3" onSubmit={async (ev) => {
        ev.preventDefault();
        if (e.categories.length > 0 && !cat) return setCatErr('Pick the category you want to enter, then tap Apply.');
        setBusy(true);
        const r = await memberCall('apply_event', { p_event: e.id, p_category: cat });
        setBusy(false);
        if (!r.ok) {
          if (r.error === 'signed_out') return;
          return setErr(r.error === 'offline'
            ? 'You’re offline. Applying saves your place with the gym, so it can’t wait on this phone. Try again when you’re online, or apply at the desk.'
            : errorCopy(r.error));
        }
        toast({ text: e.fee_paise
          ? doneText('Applied.', `Next: pay ${formatINR(e.fee_paise)} at the desk — the gym then confirms your place here.`)
          : doneText('You’re in.', 'It shows on this page; the gym shares the details closer to the day.') });
        onDone();
      }}>
        {e.categories.length > 0 && (
          <fieldset className="m-0 space-y-2 border-0 p-0">
            <legend className="mb-1 text-sm font-semibold text-mut">Category</legend>
            {e.categories.map((c) => (
              <label key={c} className="flex min-h-11 items-center gap-3 rounded-2xl bg-tile px-3">
                <input type="radio" name="cat" value={c} checked={cat === c} onChange={() => { setCat(c); setCatErr(null); }} className="h-5 w-5 accent-[#7C5CFF]" />{c}
              </label>
            ))}
            {catErr && <p role="alert" className="m-0 text-sm font-semibold text-red">{catErr}</p>}
          </fieldset>
        )}
        <p className="m-0 text-sm text-mut">{e.fee_paise ? `Fee ${formatINR(e.fee_paise)}, paid at the desk. The gym confirms your place.` : 'Free to join.'}</p>
        {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
        <Button type="submit" block disabled={busy}>Apply</Button>
      </form>
    </Modal>
  );
}
