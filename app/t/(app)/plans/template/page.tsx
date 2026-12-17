'use client';

/**
 * Create or edit a gym workout template.
 *
 * States that can't happen here:
 * - No results (page level): no search here; the exercise box in the days editor has its own "not in the library".
 * - Offline queueing: templates are NOT queued — they are shared with every trainer at the gym, so a late save
 *   could overwrite someone else's edit. What was typed stays on the page.
 * Built: loading (form-shaped skeleton), slow, load error, offline note, empty (template no longer exists → one next
 * step), per-field errors (name, days), save/delete errors with Try again, success (toast + what happens next),
 * permission denied, session expired (shell).
 */
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { EmptyState, ErrorState, Skeleton, doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { NotQueued } from '@/components/trainer/NotQueued';
import { Loaded } from '@/components/portal/Page';
import { trainerCall, useTrainerRpc } from '@/components/trainer/data';
import { TrainerHeader } from '@/components/trainer/TrainerHeader';
import { DAYS_ERRORS, DaysEditor, toDays, type Day } from '@/components/trainer/plans/DaysEditor';
import type { PlansData, WorkoutPlan } from '@/components/trainer/types';
import { errorCopy, fieldOf } from '@/lib/data/copy';

const NOT_QUEUED = "Templates aren't saved to send later: every trainer at the gym shares them, so a late save could undo someone else's edit.";
type Err = { code: string; field?: string; msg: string; retry?: () => void };

function TemplateForm({ t }: { t: WorkoutPlan | null }) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState(t?.name ?? '');
  const [days, setDays] = useState<Day[]>(toDays(t?.days));
  const [err, setErr] = useState<Err | null>(null);
  const [busy, setBusy] = useState(false);
  const fail = (code: string, retry?: () => void) => setErr({
    code, field: DAYS_ERRORS[code] ?? fieldOf(code), retry: ['offline', 'server', 'timeout'].includes(code) ? retry : undefined,
    msg: code === 'offline' ? `${errorCopy('offline')} ${NOT_QUEUED} What you typed stays here.` : errorCopy(code),
  });
  async function run(fn: string, args: Record<string, unknown>, done: React.ReactNode) {
    setBusy(true); setErr(null);
    const r = await trainerCall(fn, args);
    setBusy(false);
    if (!r.ok) { if (r.error !== 'signed_out') fail(r.error, () => void run(fn, args, done)); return; }
    toast({ text: done });
    router.push('/t/plans/');
  }
  const save = () => {
    setErr(null);
    if (!name.trim()) return fail('plan_name');
    if (!days.length) return fail('no_days');
    void run('save_template', { p: { id: t?.id ?? null, name, days } }, doneText('Template saved.', 'Every trainer here can start a plan from it.'));
  };
  return (
    <div className="space-y-3">
      <Input label="Template name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="e.g. Beginner full body · 3 days" error={err?.field === 'name' ? err.msg : undefined} />
      <DaysEditor days={days} onChange={setDays} error={err?.field === 'days' ? err.msg : undefined} />
      <NotQueued why={NOT_QUEUED} instead="Keep this page open and save when you're back online." />
      {err && !err.field && <ErrorState message={err.msg} onRetry={err.retry} />}
      {err?.field && <p role="alert" className="text-sm font-semibold text-red">Fix the field marked in red above, then save again.</p>}
      <Button block disabled={busy} onClick={save}>Save template</Button>
      {t && <Button block variant="ghost" disabled={busy} onClick={() => run('delete_template', { p_id: t.id }, doneText('Template deleted.', 'Plans already sent from it stay with the members.'))}>Delete template</Button>}
    </div>
  );
}

const skeleton = <div className="space-y-3"><Skeleton className="h-11" /><Skeleton className="h-32" /><Skeleton className="h-32" /><Skeleton className="h-11" /></div>;

function Template() {
  const id = useSearchParams().get('id');
  const q = useTrainerRpc<PlansData>('trainer_plans');
  return (
    <>
      <TrainerHeader title={id ? 'Template' : 'New template'} back="/t/plans/" />
      <Loaded q={q} skeleton={skeleton} home="/t/plans/" offlineNote="You can keep editing; saving needs a connection.">{(d) => {
        const t = id ? d.templates.find((x) => x.id === id) ?? null : null;
        if (id && !t) {
          return (
            <Card>
              <EmptyState title="This template isn't here any more" body="Someone may have deleted it, or the link is from another gym."
                action={<Link href="/t/plans/template/" className={buttonClass('primary', 'sm')}>Make a new template</Link>} />
            </Card>
          );
        }
        return <TemplateForm key={id ?? 'new'} t={t} />;
      }}</Loaded>
    </>
  );
}

export default function Page() {
  return <Suspense fallback={skeleton}><Template /></Suspense>;
}
