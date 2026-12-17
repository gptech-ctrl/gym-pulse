import { describe, expect, it } from 'vitest';
import { HQ_PERMS, HQ_ROLES, hqCan } from '@/lib/hq/perms';

// SUPER-ADMIN-AND-REPORTS §2.7 — the same table as public.hq_can_role (pgTAP 040 checks the database side).
const TABLE: Record<string, string[]> = {
  super_admin: ['gyms.view', 'gyms.add', 'gyms.status', 'billing', 'support', 'announce', 'admins', 'audit', 'plans'],
  support: ['gyms.view', 'gyms.add', 'support', 'announce', 'audit'],
  billing: ['gyms.view', 'gyms.status', 'billing', 'audit'],
  read_only: ['gyms.view', 'audit'],
};

describe('HQ role table', () => {
  it('has 4 roles × 9 permissions', () => {
    expect(HQ_ROLES).toHaveLength(4);
    expect(HQ_PERMS).toHaveLength(9);
  });
  for (const r of Object.keys(TABLE)) {
    for (const p of ['gyms.view', 'gyms.add', 'gyms.status', 'billing', 'support', 'announce', 'admins', 'audit', 'plans']) {
      it(`${r} ${TABLE[r]!.includes(p) ? 'can' : 'cannot'} ${p}`, () => {
        expect(hqCan(r as never, p as never)).toBe(TABLE[r]!.includes(p));
      });
    }
  }
  it('no role: nothing', () => expect(hqCan(null, 'gyms.view')).toBe(false));
});
