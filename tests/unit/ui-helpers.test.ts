import { describe, expect, it } from 'vitest';
import { STATUS_LABEL, statusTone } from '@/lib/status';
import { initials, gradientFor, donutSegments } from '@/lib/ui-helpers';

describe('status tags', () => {
  it('labels and colours every member status as in the prototype', () => {
    expect(STATUS_LABEL).toEqual({
      active: 'Active', expiring: 'Expiring', fee_due: 'Fee due', in_grace: 'In grace', inactive: 'Inactive', frozen: 'Frozen',
    });
    expect(statusTone('active')).toBe('green');
    expect(statusTone('expiring')).toBe('orange');
    expect(statusTone('fee_due')).toBe('red');
    expect(statusTone('in_grace')).toBe('orange');
    expect(statusTone('inactive')).toBe('grey');
    expect(statusTone('frozen')).toBe('sky');
  });
});

describe('initials', () => {
  it('takes first letters of the first two words, uppercase', () => {
    expect(initials('Aparna R.')).toBe('AR');
    expect(initials('manoj')).toBe('M');
    expect(initials('  Mohammed  Ali Khan ')).toBe('MA');
    expect(initials('')).toBe('?');
  });
});

describe('gradientFor', () => {
  it('is stable for a name and one of the six stat gradients', () => {
    const g = gradientFor('Sneha Menon');
    expect(g).toBe(gradientFor('Sneha Menon'));
    expect(['violet', 'peach', 'sky', 'pink', 'lime', 'ink']).toContain(g);
  });
});

describe('donutSegments', () => {
  it('splits the circumference by value and offsets each segment', () => {
    const segs = donutSegments([30, 10], 100);
    expect(segs).toEqual([{ length: 75, offset: 0 }, { length: 25, offset: -75 }]);
  });
  it('returns zero-length segments when the total is zero', () => {
    expect(donutSegments([0, 0], 100)).toEqual([{ length: 0, offset: 0 }, { length: 0, offset: 0 }]);
  });
});
