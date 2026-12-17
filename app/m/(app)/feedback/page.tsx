'use client';

import { useState } from 'react';
import { Loaded } from '@/components/portal/Page';
import { memberCall, useMemberRpc } from '@/components/member/data';
import { MemberHeader } from '@/components/member/MemberHeader';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { Textarea } from '@/components/ui/Field';
import { Skeleton, doneText } from '@/components/ui/States';
import { Tag } from '@/components/ui/Tag';
import { useToast } from '@/components/ui/Toast';
import { errorCopy, fieldOf } from '@/lib/data/copy';

const OFFLINE_SEND = 'You’re offline, so this wasn’t sent — the gym needs to see it now, not later. Your text is kept here; tap send again when you’re back online, or tell the desk.';
import { formatDay } from '@/lib/dates';

type Data = {
  issues: { id: string; area: string; text: string; status: 'open' | 'assigned' | 'fixed'; created_at: string }[];
  ratings: { id: string; stars: number; text: string | null; reply: string | null; created_at: string }[];
};
const AREAS = [{ value: 'equipment', label: 'Equipment' }, { value: 'cleanliness', label: 'Cleanliness' }, { value: 'staff', label: 'Staff' }, { value: 'other', label: 'Other' }];
const STATUS = { open: ['Open', 'orange'], assigned: ['Being fixed', 'sky'], fixed: ['Fixed', 'green'] } as const;

/**
 * Feedback: report an issue, rate the gym, and the history of both.
 * States built: loading (history skeleton; the forms work straight away), error (LoadError + retry, forms still usable),
 * offline (history from last visit; sending isn't queued and says why, text kept), slow (Loaded), empty (no reports or
 * replies yet → "Report an issue"), validation (area and text messages under each field, server codes mapped with
 * fieldOf), success (toast with what happens next), session expired (shell; drafts restored after sign-in).
 * Can't happen here:
 * - No results: there's no search or filter.
 * - Permission denied: any member can report or rate their own gym and see only their own history.
 */
export default function FeedbackPage() {
  const q = useMemberRpc<Data>('member_feedback');
  return (
    <div className="space-y-3">
      <MemberHeader title="Feedback" back="/m/profile/" />
      <Report onDone={q.reload} />
      <Rate onDone={q.reload} />
      <Loaded q={q} home="/m/" offlineNote="Your past reports and the gym's replies below are from your last visit. Sending a report or rating needs a connection."
        skeleton={<><Skeleton className="h-4 w-24" /><Skeleton className="h-20 rounded-[22px]" /><Skeleton className="h-20 rounded-[22px]" /></>}
        empty={{ when: (d) => d.issues.length === 0 && !d.ratings.some((r) => r.reply), title: 'No reports or replies yet',
          body: 'Reports you send show here with their status, and so do the gym’s replies to your ratings.',
          action: <a href="#report" className={buttonClass('line')}>Report an issue</a> }}>{(d) => (
        <>
          {d.issues.length > 0 && (
            <>
              <SectionLabel>My reports</SectionLabel>
              <ul aria-label="My reports" className="m-0 list-none space-y-2 p-0">
                {d.issues.map((i) => (
                  <li key={i.id} className="flex items-start gap-3 rounded-[22px] bg-card p-3 shadow-[var(--shadow)]">
                    <span className="grow"><b className="block capitalize">{i.area}</b><span className="block text-sm">{i.text}</span>
                      <span className="block text-xs text-mut">{formatDay(new Date(i.created_at))}</span></span>
                    <Tag tone={STATUS[i.status][1]}>{STATUS[i.status][0]}</Tag>
                  </li>
                ))}
              </ul>
            </>
          )}
          {d.ratings.filter((r) => r.reply).map((r) => (
            <Card key={r.id}><div className="text-sm">{'★'.repeat(r.stars)} · {r.text}</div><div className="mt-1 text-sm text-mut">Gym replied: {r.reply}</div></Card>
          ))}
        </>
      )}</Loaded>
    </div>
  );
}

function Report({ onDone }: { onDone: () => void }) {
  const [area, setArea] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [fe, setFe] = useState<{ area?: string; text?: string }>({});
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <Card id="report">
      <b>Report an issue</b>
      <form className="mt-2 space-y-3" noValidate onSubmit={async (e) => {
        e.preventDefault();
        const bad = {
          area: area ? undefined : 'Pick what it’s about: Equipment, Cleanliness, Staff or Other.',
          text: text.trim().length >= 3 ? undefined : 'Tell us a little more — what and where, e.g. “Treadmill 2 belt slips”.',
        };
        setFe(bad);
        if (bad.area || bad.text) return;
        setBusy(true);
        const r = await memberCall('report_issue', { p_area: area, p_text: text });
        setBusy(false);
        if (!r.ok) {
          if (r.error === 'signed_out') return;
          if (r.error === 'text_required') return setFe({ text: 'Tell us a little more — what and where, e.g. “Treadmill 2 belt slips”.' });
          if (fieldOf(r.error) === 'text') return setFe({ text: errorCopy(r.error) });
          return setErr(r.error === 'offline' ? OFFLINE_SEND : errorCopy(r.error));
        }
        setErr(null); setFe({}); setText(''); setArea(null);
        toast({ text: doneText('Report sent.', 'The gym fixes it and the status below changes to Being fixed, then Fixed.') });
        onDone();
      }}>
        <div>
          <ChipGroup ariaLabel="Area" value={area} onChange={(v) => { setArea(v); setFe((x) => ({ ...x, area: undefined })); }} options={AREAS} />
          {fe.area && <p role="alert" className="m-0 mt-1 text-sm font-semibold text-red">{fe.area}</p>}
        </div>
        <Textarea label="What happened?" value={text} maxLength={500} error={fe.text} onChange={(e) => { setText(e.target.value); setFe((x) => ({ ...x, text: undefined })); }} />
        {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
        <Button type="submit" block disabled={busy}>Send report</Button>
      </form>
    </Card>
  );
}

function Rate({ onDone }: { onDone: () => void }) {
  const [stars, setStars] = useState(0);
  const [text, setText] = useState('');
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [starsErr, setStarsErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (done) return <Card><b>Thanks for rating us</b><p className="m-0 mt-1 text-sm text-mut">The gym reads every rating. If they reply, it shows at the bottom of this page.</p></Card>;
  return (
    <Card>
      <b>Rate the gym</b>
      <form className="mt-2 space-y-3" onSubmit={async (e) => {
        e.preventDefault();
        if (!stars) return setStarsErr('Tap a star first — 1 is poor, 5 is great.');
        setBusy(true);
        const r = await memberCall('rate_gym', { p_stars: stars, p_text: text });
        setBusy(false);
        if (!r.ok) {
          if (r.error === 'signed_out') return;
          return setErr(r.error === 'offline' ? OFFLINE_SEND : errorCopy(r.error));
        }
        setDone(true);
        onDone();
      }}>
        <div role="radiogroup" aria-label="Stars" className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => { setStars(n); setStarsErr(null); }}
              className={`grid h-11 w-11 place-items-center text-3xl ${n <= stars ? 'text-[#FFB020]' : 'text-fill'}`}>★</button>
          ))}
        </div>
        {starsErr && <p role="alert" className="m-0 text-sm font-semibold text-red">{starsErr}</p>}
        <Textarea label="Anything to add?" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
        {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
        <Button type="submit" block disabled={busy}>Send rating</Button>
      </form>
    </Card>
  );
}
