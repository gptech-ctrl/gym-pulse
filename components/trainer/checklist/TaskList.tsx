'use client';

import { useState } from 'react';
import { siteOrigin } from '@/lib/base-path';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { useRouter } from 'next/navigation';
import { QrScanner } from '@/components/pwa/QrScanner';
import { Tag } from '@/components/ui/Tag';
import { ErrorState, doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { errorCopy } from '@/lib/data/copy';
import { photoPath, tickKey } from '@/lib/trainer/ticks';
import { shrinkPhoto } from '@/lib/trainer/photo';
import { cn } from '@/lib/cn';
import { parseStickerQr } from '@/lib/pwa/qr';
import { tickOrQueue, usePendingTicks, waitingTick } from '../outbox';
import type { Task } from '../types';

const time = (iso: string, tz: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: tz });

/**
 * Checklist rows with their proof: a plain tick, a QR sticker (scanned with the phone camera; the sticker's link
 * ticks it) or a photo. Ticks made offline wait on the phone ("Waiting to sync") and are sent when back online.
 */
export function TaskList({ tasks, gymId, day, tz, onChanged }: { tasks: Task[]; gymId: string; day: string; tz: string; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [qrHelp, setQrHelp] = useState(false);
  const router = useRouter();
  const [err, setErr] = useState<{ msg: string; retry?: () => void } | null>(null);
  const pending = usePendingTicks(onChanged);

  async function tick(t: Task, done: boolean, photo?: string) {
    setBusy(t.id); setErr(null);
    const client = crypto.randomUUID();
    const p: Record<string, unknown> = { task_id: t.id, day, done, client_id: client };
    if (photo) p.photo_path = photoPath(gymId, day, t.id, client);
    const r = await tickOrQueue(tickKey(t.id, day), p, photo);
    setBusy(null);
    if (!r.ok) {
      if (r.error !== 'signed_out') setErr({ msg: errorCopy(r.error), retry: ['server', 'timeout', 'photo_too_big'].includes(r.error) ? () => void tick(t, done, photo) : undefined });
      return;
    }
    if (r.queued) { toast({ text: doneText('Saved on this phone.', 'It will sync when you are back online.') }); return; }
    toast({ text: done ? doneText(`Ticked · ${t.name}`, 'The desk sees it on the checklist.') : doneText(`Undone · ${t.name}`, 'It is back on the list to do.') }, 2500);
    onChanged();
  }

  async function onPhoto(t: Task, file: File | undefined) {
    if (!file) return;
    try { await tick(t, true, await shrinkPhoto(file)); } catch { setErr({ msg: "That photo couldn't be read. Take it again, or pick a photo from your gallery instead." }); }
  }

  return (
    <>
      {err && <div className="mb-2"><ErrorState message={err.msg} onRetry={err.retry} /></div>}
      <ul aria-label="Tasks" className="divide-y divide-sep overflow-hidden rounded-[20px] bg-card shadow-[var(--shadow)]">
        {tasks.map((t) => {
          const w = waitingTick(pending, t.id, day);
          const waiting = !!w;
          const done = w ? w.done : t.done;
          return (
            <li key={t.id} className="flex min-h-16 items-center gap-3 px-4 py-3">
              <span className={cn('grid size-9 flex-none place-items-center rounded-full', done ? 'bg-grn text-white' : 'bg-fill text-mut')}>
                <Icon name={done ? 'check' : t.proof === 'qr' ? 'qr' : t.proof === 'photo' ? 'star' : 'check'} size={18} />
              </span>
              <div className="min-w-0 grow">
                <div className="font-bold">{t.name}</div>
                <div className="text-xs text-mut">
                  {waiting ? <Tag tone="orange">Waiting to sync</Tag>
                    : done ? `Done${t.done_by ? ` · ${t.done_by}` : ''}${t.done_at ? ` · ${time(t.done_at, tz)}` : ''}${t.photo ? ' · photo' : ''}`
                    : t.proof === 'qr' ? 'Scan the sticker' : t.proof === 'photo' ? 'Photo needed' : 'Tick when done'}
                </div>
              </div>
              {done ? (
                (t.mine || waiting) && <Button size="sm" variant="ghost" disabled={busy === t.id} onClick={() => tick(t, false)} aria-label={`Undo ${t.name}`}>Undo</Button>
              ) : t.proof === 'qr' ? (
                <Button size="sm" variant="soft" onClick={() => setQrHelp(true)}>Scan sticker</Button>
              ) : t.proof === 'photo' ? (
                <label className={cn('relative inline-flex min-h-11 cursor-pointer items-center rounded-xl bg-pri px-3 text-sm font-bold text-onpri', busy === t.id && 'opacity-60')}>
                  {busy === t.id ? 'Saving…' : 'Photo'}
                  <input type="file" accept="image/*" capture="environment" aria-label="Take photo" className="absolute inset-0 opacity-0"
                    disabled={busy === t.id} onChange={(e) => { void onPhoto(t, e.target.files?.[0]); e.target.value = ''; }} />
                </label>
              ) : (
                <Button size="sm" disabled={busy === t.id} onClick={() => tick(t, true)} aria-label={`Tick ${t.name}`}>Tick</Button>
              )}
            </li>
          );
        })}
      </ul>
      {tasks.some((t) => t.proof === 'qr' && !t.done) && (
        <p className="mt-2 px-1 text-xs text-mut">
          Camera blocked or not working? Open your phone&apos;s own camera app and point it at the sticker — its link ticks the task too.
          Sticker missing or damaged? Tap &ldquo;Something&apos;s broken? Report it&rdquo; below.
        </p>
      )}
      <QrScanner open={qrHelp} onClose={() => setQrHelp(false)} title="Scan the sticker" why="The camera reads the QR sticker on the spot, which shows the gym the task was done there."
        onCode={(text) => {
          const r = parseStickerQr(text, siteOrigin());
          if (!r.ok) return r.why === 'foreign' ? 'This isn’t one of your gym’s stickers.' : 'That’s not a checklist sticker.';
          setQrHelp(false);
          router.push(`/t/checklist/?qr=${encodeURIComponent(r.token)}`);
          return null;
        }} />
    </>
  );
}
