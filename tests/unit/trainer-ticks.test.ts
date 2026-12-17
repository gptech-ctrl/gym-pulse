import { describe, expect, it } from 'vitest';
import { createOutbox } from '@/lib/data/outbox';
import { liveChecklist, photoPath, tickKey, tickSender } from '@/lib/trainer/ticks';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };

describe('checklist ticks', () => {
  it('one key per task and day', () => {
    expect(tickKey('t1', '2026-12-10')).toBe('tick:t1:2026-12-10');
  });

  it('photo path sits in the gym folder, per day and task', () => {
    expect(photoPath('g1', '2026-12-10', 't1', 'c1')).toBe('g1/2026-12-10/t1-c1.jpg');
  });

  it('uploads the photo, then ticks with its path', async () => {
    const calls: string[] = [];
    const send = tickSender({
      upload: async (path) => { calls.push(`upload ${path}`); return { ok: true }; },
      rpc: async (fn, args) => { calls.push(`${fn} ${JSON.stringify(args)}`); return { ok: true, data: null }; },
    });
    const r = await send('tick_task', { p: { task_id: 't1', photo_path: 'g/d/t1-c.jpg' }, photo: 'data:image/jpeg;base64,AAAA' });
    expect(r.ok).toBe(true);
    expect(calls).toEqual(['upload g/d/t1-c.jpg', 'tick_task {"p":{"task_id":"t1","photo_path":"g/d/t1-c.jpg"}}']);
  });

  it('an offline upload keeps the tick waiting and does not tick', async () => {
    let ticked = 0;
    const box = createOutbox(mem(), 'k');
    box.enqueue({ key: 'tick:t1:d', fn: 'tick_task', args: { p: { task_id: 't1', photo_path: 'p' }, photo: 'data:x' } });
    const r = await box.flush(tickSender({ upload: async () => ({ ok: false, error: 'offline' }), rpc: async () => { ticked++; return { ok: true, data: null }; } }));
    expect(r.sent).toBe(0);
    expect(ticked).toBe(0);
    expect(box.pending()).toHaveLength(1);
  });

  it('a tick without a photo goes straight to the server', async () => {
    let uploads = 0;
    const send = tickSender({ upload: async () => { uploads++; return { ok: true }; }, rpc: async () => ({ ok: true, data: 1 }) });
    expect(await send('tick_task', { p: { task_id: 't1' } })).toEqual({ ok: true, data: 1 });
    expect(uploads).toBe(0);
  });
});

describe('checklist from a cached earlier day', () => {
  const tasks = [{ id: 't1', done: true, done_by: 'Vishnu M.', done_at: '2026-12-09T03:00:00Z', mine: false, photo: true }];
  const morning = new Date('2026-12-10T03:00:00Z'); // 8:30 am IST on 10 Dec

  it('a fresh answer is used as it is', () => {
    expect(liveChecklist({ today: '2026-12-10', tz: 'Asia/Kolkata', tasks }, morning)).toEqual({ day: '2026-12-10', tasks, stale: false });
  });

  it("an answer from yesterday: ticks go to today and yesterday's ticks are not shown as done", () => {
    expect(liveChecklist({ today: '2026-12-09', tz: 'Asia/Kolkata', tasks }, morning)).toEqual({
      day: '2026-12-10', stale: true,
      tasks: [{ id: 't1', done: false, done_by: null, done_at: null, mine: false, photo: false }],
    });
  });
});
