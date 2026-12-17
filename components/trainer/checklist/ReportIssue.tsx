'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { Textarea } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Overlay';
import { ErrorState, doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { errorCopy, fieldOf } from '@/lib/data/copy';
import { trainerCall } from '../data';

type Area = 'equipment' | 'cleanliness' | 'staff' | 'other';
const AREAS: { value: Area; label: string }[] = [
  { value: 'equipment', label: 'Equipment' }, { value: 'cleanliness', label: 'Cleanliness' }, { value: 'staff', label: 'Staff' }, { value: 'other', label: 'Other' },
];

/**
 * "Something's broken? Report it" — goes to the desk's Feedback page.
 * Offline: not queued (this phone's outbox only carries checklist ticks); the text stays in the box to send later.
 */
export function ReportIssue({ branchId }: { branchId: string }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [area, setArea] = useState<Area>('equipment');
  const [text, setText] = useState('');
  const [err, setErr] = useState<{ code: string; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true); setErr(null);
    const r = await trainerCall('staff_report_issue', { p_branch: branchId, p_area: area, p_text: text });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      setErr({ code: r.error, msg: r.error === 'offline' ? `${errorCopy('offline')} Reports aren't saved to send later — what you wrote stays here, or tell the desk in person.` : errorCopy(r.error) });
      return;
    }
    setOpen(false); setText('');
    toast({ text: doneText('Thanks — the desk has been told.', 'It stays on the issues list until someone fixes it.') });
  }

  return (
    <>
      <Button variant="line" block onClick={() => setOpen(true)}>Something&apos;s broken? Report it</Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Report a problem">
        <div className="space-y-3">
          <ChipGroup ariaLabel="Area" options={AREAS} value={area} onChange={setArea} />
          <Textarea label="What is wrong?" value={text} maxLength={500} onChange={(e) => setText(e.target.value)}
            error={err && fieldOf(err.code) === 'text' ? err.msg : undefined} hint="A few words: what, and where (for example “Treadmill 3 belt slipping”)." />
          {err && fieldOf(err.code) !== 'text' && <ErrorState message={err.msg} onRetry={['offline', 'server', 'timeout'].includes(err.code) ? send : undefined} />}
          <Button block disabled={busy || text.trim().length < 3} onClick={send}>{busy ? 'Sending…' : 'Send'}</Button>
        </div>
      </Sheet>
    </>
  );
}
