'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { useToast } from '@/components/ui/Toast';
import { usePortalRpc } from '@/components/portal/PortalContext';
import { errorCopy } from '@/lib/data/copy';
import { callRpc } from '@/lib/data/rpc';
import { scheduleFrequency, type Entry } from '@/lib/reports/catalog';
import type { ReportKey } from '@/supabase/functions/_shared/report-names';

type Sched = { report: string; frequency: string; emails: string[]; last_sent_on: string | null };
const WHEN = { daily: 'every evening', weekly: 'every Monday morning', monthly: 'on the 1st of each month' } as const;

/** Email me (§4.1): this report as PDF + Excel on its schedule, to the signed-in staff member and up to 5 more emails. */
export function ScheduleDialog({ entry, open, onClose }: { entry: Entry; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const list = usePortalRpc<Sched[]>(open ? 'report_schedules' : null);
  const current = list.data?.find((s) => s.report === entry.key);
  const freq = scheduleFrequency(entry.key as ReportKey);
  const [emails, setEmails] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const shown = emails ?? (current?.emails ?? []).join(', ');

  async function save(frequency: string) {
    setBusy(true);
    setErr(null);
    const r = await callRpc('admin', 'report_schedule_set', { p_report: entry.key, p_frequency: frequency, p_emails: shown.split(/[,;\s]+/).filter(Boolean) });
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    toast({ text: frequency === 'off' ? `${entry.label} emails stopped` : `${entry.label} will be emailed ${WHEN[freq]}` });
    setEmails(null);
    list.reload();
    onClose();
  }

  return (
    <Modal open={open} onClose={onClose} title={`Email ${entry.label}`}>
      <div className="space-y-3">
        <p className="m-0 text-sm">Sent {WHEN[freq]} as PDF and Excel to your email{current ? ' (on now)' : ''}.</p>
        <Textarea label="Also send to (optional)" hint="Up to 5 emails, separated by commas" value={shown} onChange={(e) => setEmails(e.target.value)} />
        {err && <p role="alert" className="m-0 text-sm font-semibold text-red">{errorCopy(err)}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {current && <Button variant="line" disabled={busy} onClick={() => save('off')}>Stop emails</Button>}
          <Button disabled={busy} onClick={() => save(freq)}>{current ? 'Save' : 'Email me'}</Button>
        </div>
      </div>
    </Modal>
  );
}
