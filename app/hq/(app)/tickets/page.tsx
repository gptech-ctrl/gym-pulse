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
  const sp = useSearchParams();
  const id = sp.get('t');
  const [view, setView] = useState<'tickets' | 'enquiries'>(sp.get('view') === 'enquiries' ? 'enquiries' : 'tickets');
  if (id) return <Ticket key={id} id={id} />;
  return (
    <>
      <PageHeader eyebrow="GymPulse HQ" title="Support tickets" />
      <Segmented ariaLabel="Inbox" value={view} onChange={setView}
        options={[{ value: 'tickets', label: 'Gym tickets' }, { value: 'enquiries', label: 'Website enquiries' }]} />
      {view === 'tickets' ? <TicketList /> : <Enquiries />}
    </>
  );
}

type E = { id: string; name: string; phone: string; email: string | null; gym: string | null; message: string; via: string; status: string; created_at: string };
const VIA: Record<string, string> = { whatsapp: 'WhatsApp', call: 'Call', email: 'Email' };

/** Messages from the home page's contact form (site_enquiries). */
function Enquiries() {
  const toast = useToast();
  const [status, setStatus] = useState('new');
  const [busy, setBusy] = useState<string | null>(null);
  const q = useHqRpc<E[]>('hq_enquiries', { p_status: status });
  async function mark(e: E, to: string) {
    setBusy(e.id);
    const r = await hqRpc('hq_set_enquiry_status', { p_id: e.id, p_status: to });
    setBusy(null);
    if (!r.ok) return toast({ text: hqErrorCopy(r.error) });
    toast({ text: to === 'done' ? 'Marked done' : 'Marked contacted' });
    q.reload();
  }
  return (
    <>
      <Segmented ariaLabel="Enquiry status" value={status} onChange={setStatus}
        options={[{ value: 'new', label: 'New' }, { value: 'contacted', label: 'Contacted' }, { value: 'done', label: 'Done' }, { value: 'all', label: 'All' }]} />
      <HqLoaded q={q}>{(rows) => rows.length === 0 ? <Card><p className="m-0 text-sm text-mut">No enquiries here.</p></Card> : (
        <Card>
          <ul aria-label="Website enquiries" className="m-0 list-none divide-y divide-sep p-0">
            {rows.map((e) => (
              <li key={e.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <b>{e.name}</b>{e.gym ? ` · ${e.gym}` : ''}
                  <div className="text-xs text-mut">
                    <a href={`tel:${e.phone}`} className="underline">{e.phone}</a>{e.email ? <> · <a href={`mailto:${e.email}`} className="underline">{e.email}</a></> : null}
                    {' '}· Reach on {VIA[e.via] ?? e.via} · {when(e.created_at)}
                  </div>
                  <p className="m-0 mt-1 whitespace-pre-wrap">{e.message}</p>
                </div>
                <span className="flex gap-2">
                  {e.status === 'new' && <Gated perm="support" size="sm" variant="soft" disabled={busy === e.id} onClick={() => mark(e, 'contacted')}>Mark contacted</Gated>}
                  {e.status !== 'done' && <Gated perm="support" size="sm" disabled={busy === e.id} onClick={() => mark(e, 'done')}>Mark done</Gated>}
                  {e.status === 'done' && <StatusPill s="solved" />}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}</HqLoaded>
    </>
  );
}

/** Support tickets (§2.6): gyms raise them from Settings → Help; HQ replies here. */
function TicketList() {
  const [status, setStatus] = useState('open');
  const q = useHqRpc<T[]>('hq_tickets', { p_status: status });
  return (
    <>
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
