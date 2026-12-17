import { describe, expect, it } from 'vitest';
import { bump, lastLabel, volume } from '@/lib/member/workout';

describe('workout helpers', () => {
  it('volume counts done sets only', () => {
    expect(volume([{ reps: 10, weight_kg: 60, done: true }, { reps: 8, weight_kg: 65, done: true }, { reps: 8, weight_kg: 65, done: false }])).toBe(1120);
    expect(volume([{ reps: null, weight_kg: 60, done: true }])).toBe(0);
  });
  it('bump moves by 2.5 kg and never below zero', () => {
    expect(bump(60, 1)).toBe(62.5);
    expect(bump(1, -1)).toBe(0);
    expect(bump(null, 1)).toBe(2.5);
  });
  it('lastLabel lists weight×reps', () => {
    expect(lastLabel([{ set_no: 1, reps: 10, weight_kg: 60 }, { set_no: 2, reps: 8, weight_kg: 65 }])).toBe('60×10, 65×8');
    expect(lastLabel(undefined)).toBe('');
  });
});
