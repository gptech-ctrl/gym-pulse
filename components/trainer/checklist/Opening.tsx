'use client';

import { Button } from '@/components/ui/Button';
import type { Home } from '../types';
import { ReportIssue } from './ReportIssue';
import { SyncNote } from './SyncNote';
import { TaskList } from './TaskList';

/** Opening checklist after check-in: the slot `opening` tasks, then "All set" or "Finish later (n left)". */
export function Opening({ h, reload, onStart }: { h: Home; reload: () => void; onStart: () => void }) {
  const tasks = h.tasks.filter((t) => t.slot === 'opening');
  const left = tasks.filter((t) => !t.done).length;
  return (
    <div className="space-y-4">
      <div>
        <div className="text-sm font-bold text-mut">Checked in · {h.shift!.branch}</div>
        <h1 className="bc text-[40px] leading-none uppercase">Opening checklist</h1>
      </div>
      <SyncNote staleFrom={h.staleFrom} onSent={reload} />
      <TaskList tasks={tasks} gymId={h.gym_id} day={h.today} tz={h.tz} onChanged={reload} />
      <ReportIssue branchId={h.shift!.branch_id} />
      <Button block variant={left ? 'soft' : 'primary'} onClick={onStart}>{left ? `Finish later (${left} left)` : 'All set · start my shift'}</Button>
    </div>
  );
}

const KEY = (shift: string) => `gp-shift-ready:${shift}`;
export const shiftReady = (shift: string) => typeof window !== 'undefined' && localStorage.getItem(KEY(shift)) === '1';
export const markShiftReady = (shift: string) => localStorage.setItem(KEY(shift), '1');
