'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/portal/Page';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Input, Select, Textarea } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { Gated, HqLoaded, when } from '@/components/hq/ui';
import { hqErrorCopy } from '@/lib/hq/copy';
import { hqRpc, useHqRpc } from '@/lib/hq/rpc';

type A = { id: string; title: string; body: string | null; audience: string; reach: number; sent_at: string; by: string | null; dismissed: number };
const AUD = [{ value: 'all', label: 'All gyms' }, { value: 'active', label: 'Active gyms' }, { value: 'trial', label: 'Gyms on trial' },
  { value: 'overdue', label: 'Overdue and read-only gyms' }, { value: 'growth_pro', label: 'Growth and Pro gyms' }];

/** Announcements (§2.6): a banner in each matching gym admin's portal until they dismiss it. */
export default function AnnouncementsPage() {
  const toast = useToast();
  const q = useHqRpc<A[]>('hq_announcements_list');
  const [f, setF] = useState({ title: '', body: '', audience: 'all' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const r = await hqRpc<A>('hq_send_announcement', { p_title: f.title, p_body: f.body, p_audience: f.audience });
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    setF({ title: '', body: '', audience: 'all' });
    toast({ text: `Sent to ${r.data.reach} gyms` });
    q.reload();
  }
  return (
    <>
      <PageHeader eyebrow="GymPulse HQ" title="Announcements" />
      <Card>
        <form onSubmit={send} className="space-y-2">
          <Input label="Title" required minLength={3} maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          <Textarea label="Message" maxLength={2000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
          <Select label="Send to" value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })} options={AUD} />
          {err && <p role="alert" className="m-0 text-sm font-semibold text-red">{hqErrorCopy(err)}</p>}
          <Gated perm="announce" type="submit" disabled={busy}>Send announcement</Gated>
        </form>
      </Card>
      <SectionLabel>Sent</SectionLabel>
      <HqLoaded q={q}>{(rows) => rows.length === 0 ? <Card><p className="m-0 text-sm text-mut">Nothing sent yet.</p></Card> : (
        <Card>
          <ul aria-label="Sent announcements" className="m-0 list-none divide-y divide-sep p-0 text-sm">
            {rows.map((a) => (
              <li key={a.id} className="py-2"><b>{a.title}</b>
                <div className="text-xs text-mut">{AUD.find((x) => x.value === a.audience)?.label} · reached {a.reach} · dismissed {a.dismissed} · {a.by ?? ''} · {when(a.sent_at)}</div>
              </li>
            ))}
          </ul>
        </Card>
      )}</HqLoaded>
    </>
  );
}
