'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Field';
import { Tag } from '@/components/ui/Tag';
import { portalActionError, useFieldErrors } from '@/components/portal/states';
import { callRpc, useRpc } from '@/lib/data/rpc';
import { whenLabel } from '@/lib/dates';

type Ticket = { id: string; ticket_no: string; subject: string; status: string; updated_at: string; messages: { from_hq: boolean; author: string | null; body: string; at: string }[] };

const STATUS: Record<string, { label: string; tone: 'grey' | 'sky' | 'green' }> = {
  open: { label: 'Open', tone: 'grey' }, in_progress: { label: 'GymPulse is on it', tone: 'sky' }, resolved: { label: 'Resolved', tone: 'green' },
};

/** Settings → Help: raise a ticket with GymPulse and follow the replies (SUPER-ADMIN-AND-REPORTS §2.8). */
export function HelpTab({ slug }: { slug: string }) {
  const q = useRpc<Ticket[]>('admin', 'gym_tickets', { p_slug: slug });
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const fe = useFieldErrors<'subject'>();

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (subject.trim().length < 3) return fe.set('subject', 'Write a few words about what you need.');
    setBusy(true); setErr(null); setSent(null);
    const r = await callRpc<{ ticket_no: string }>('admin', 'gym_raise_ticket', { p_slug: slug, p_subject: subject, p_body: body, p_screenshot: null });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'subject_required') return fe.set('subject', 'Write a few words about what you need.');
      return setErr(r.error === 'too_many_tickets' ? 'You have sent a lot of tickets in the last hour. Wait a little, or call GymPulse.' : portalActionError(r.error, 'A help ticket'));
    }
    setSent(`Ticket ${r.data.ticket_no} sent. GymPulse replies here and by email.`);
    setSubject(''); setBody('');
    q.reload();
  }

  return (
    <>
      <Card>
        <form className="flex flex-col gap-3" onSubmit={send} noValidate>
          <SectionLabel>Ask GymPulse for help</SectionLabel>
          <Input label="Subject" value={subject} maxLength={140} onChange={(e) => { setSubject(e.target.value); fe.set('subject', undefined); }} error={fe.errors.subject} required />
          <Textarea label="What happened" value={body} maxLength={4000} rows={4} onChange={(e) => setBody(e.target.value)} hint="What you were doing, what you saw, and on which phone or computer." />
          {err && <p role="alert" className="m-0 text-sm font-semibold text-red">{err}</p>}
          {sent && <p role="status" className="m-0 text-sm font-semibold text-grn">{sent}</p>}
          <Button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send to GymPulse'}</Button>
        </form>
      </Card>
      <Card>
        <SectionLabel>Your tickets</SectionLabel>
        {q.error && !q.data ? <p role="alert" className="m-0 text-sm text-red">{portalActionError(q.error)}</p>
          : !q.data ? <p className="m-0 text-sm text-mut">Loading…</p>
          : q.data.length === 0 ? <p className="m-0 text-sm text-mut">No tickets yet. Anything you send shows here with GymPulse&apos;s replies.</p>
          : (
            <ul className="m-0 flex list-none flex-col p-0">
              {q.data.map((t) => <TicketRow key={t.id} t={t} onReplied={q.reload} />)}
            </ul>
          )}
      </Card>
    </>
  );
}

function TicketRow({ t, onReplied }: { t: Ticket; onReplied: () => void }) {
  const [open, setOpen] = useState(false);
  const [reply, setReply] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const st = STATUS[t.status] ?? { label: t.status, tone: 'grey' as const };
  return (
    <li className="border-t border-sep py-2.5 first:border-0">
      <button type="button" className="flex w-full items-center justify-between gap-2 text-left" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span><b>{t.subject}</b><span className="block text-xs text-mut">{t.ticket_no} · {whenLabel(t.updated_at)}</span></span>
        <Tag tone={st.tone}>{st.label}</Tag>
      </button>
      {open && (
        <div className="mt-2 flex flex-col gap-2">
          {t.messages.map((m, i) => (
            <div key={i} className={m.from_hq ? 'rounded-xl bg-skyt px-3 py-2 text-sm' : 'rounded-xl bg-fill px-3 py-2 text-sm'}>
              <div className="text-xs font-bold text-mut">{m.from_hq ? 'GymPulse' : (m.author ?? 'You')} · {whenLabel(m.at)}</div>
              <p className="m-0 whitespace-pre-line">{m.body}</p>
            </div>
          ))}
          <form className="flex flex-col gap-2" onSubmit={async (e) => {
            e.preventDefault();
            if (!reply.trim()) return;
            const r = await callRpc('admin', 'gym_reply_ticket', { p_id: t.id, p_body: reply });
            if (!r.ok) return setErr(portalActionError(r.error, 'A reply'));
            setReply(''); setErr(null); onReplied();
          }}>
            <Textarea label="Reply" rows={2} value={reply} onChange={(e) => setReply(e.target.value)} />
            {err && <p role="alert" className="m-0 text-sm text-red">{err}</p>}
            <Button type="submit" size="sm" variant="line" disabled={!reply.trim()}>Send reply</Button>
          </form>
        </div>
      )}
    </li>
  );
}
