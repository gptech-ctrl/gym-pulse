'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { PageHeader } from '@/components/portal/Page';
import { Card } from '@/components/ui/Card';
import { Select, Textarea } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Segmented';
import { useToast } from '@/components/ui/Toast';
import { Gated, HqLoaded, StatusPill, when } from '@/components/hq/ui';
import { hqErrorCopy } from '@/lib/hq/copy';
import { hqRpc, useHqRpc } from '@/lib/hq/rpc';

type T = { id: string; ticket_no: string; gym: string; gym_code: string; subject: string; priority: string; status: string; updated_at: string; assigned_to: string | null; raised_by: string | null };
type Full = { id: string; ticket_no: string; subject: string; status: string; priority: string; gym: string; raised_by_name: string | null;
  messages: { id: string; from_hq: boolean; author_name: string | null; body: string; created_at: string }[] };

export default function TicketsPage() {
  return <Suspense><Tickets /></Suspense>;
}

function Tickets() {
  const id = useSearchParams().get('t');
  return id ? <Ticket key={id} id={id} /> : <TicketList />;
}

/** Support tickets (§2.6): gyms raise them from Settings → Help; HQ replies here. */
function TicketList() {
  const [status, setStatus] = useState('open');
  const q = useHqRpc<T[]>('hq_tickets', { p_status: status });
  return (
    <>
      <PageHeader eyebrow="GymPulse HQ" title="Support tickets" />
      <Segmented ariaLabel="Ticket status" value={status} onChange={setStatus}
        options={[{ value: 'open', label: 'Open' }, { value: 'waiting', label: 'Waiting' }, { value: 'solved', label: 'Solved' }, { value: 'all', label: 'All' }]} />
      <HqLoaded q={q}>{(rows) => rows.length === 0 ? <Card><p className="m-0 text-sm text-mut">No tickets here.</p></Card> : (
        <Card>
          <ul aria-label="Tickets" className="m-0 list-none divide-y divide-sep p-0">
            {rows.map((t) => (
              <li key={t.id} className="py-2">
                <Link href={`/hq/tickets/?t=${t.id}`} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span><b>{t.ticket_no}</b> · {t.subject}<div className="text-xs text-mut">{t.gym} · {t.raised_by ?? '—'} · {when(t.updated_at)}{t.assigned_to ? ` · ${t.assigned_to}` : ''}</div></span>
                  <span className="flex gap-2">{t.priority === 'high' && <StatusPill s="overdue" />}<StatusPill s={t.status} /></span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}</HqLoaded>
    </>
  );
}

function Ticket({ id }: { id: string }) {
  const toast = useToast();
  const q = useHqRpc<Full>('hq_ticket', { p_id: id });
  const [body, setBody] = useState('');
  const [status, setStatus] = useState('waiting');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const r = await hqRpc('hq_reply_ticket', { p_id: id, p_body: body, p_status: status });
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    setBody('');
    toast({ text: 'Reply sent' });
    q.reload();
  }
  return (
    <>
      <Link href="/hq/tickets/" className="text-sm font-bold underline">← All tickets</Link>
      <HqLoaded q={q}>{(t) => (
        <>
          <PageHeader eyebrow={`${t.ticket_no} · ${t.gym}`} title={t.subject} />
          <Card>
            <ul className="m-0 list-none space-y-3 p-0">
              {t.messages.map((m) => (
                <li key={m.id} className={m.from_hq ? 'ml-8 rounded-xl bg-tile p-3' : 'mr-8 rounded-xl border border-sep p-3'}>
                  <div className="text-xs font-bold text-mut">{m.from_hq ? `GymPulse · ${m.author_name ?? ''}` : (m.author_name ?? t.raised_by_name ?? 'Gym')} · {when(m.created_at)}</div>
                  <p className="m-0 whitespace-pre-wrap text-sm">{m.body}</p>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <form onSubmit={send} className="space-y-2">
              <Textarea label="Reply" value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} />
              <Select label="Then mark as" value={status} onChange={(e) => setStatus(e.target.value)}
                options={[{ value: 'waiting', label: 'Waiting on the gym' }, { value: 'open', label: 'Open' }, { value: 'solved', label: 'Solved' }]} />
              {err && <p role="alert" className="m-0 text-sm font-semibold text-red">{hqErrorCopy(err)}</p>}
              <Gated perm="support" type="submit" disabled={busy || (!body.trim() && status === t.status)}>Send reply</Gated>
            </form>
          </Card>
        </>
      )}</HqLoaded>
    </>
  );
}
