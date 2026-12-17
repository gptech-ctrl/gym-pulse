import { describe, expect, it } from 'vitest';
import { NAV, visibleNav } from '@/lib/portal/nav';
import { can } from '@/lib/portal/perms';

const labels = (items: { label: string }[]) => items.map((i) => i.label);
const DESK = ['members', 'collect', 'codes', 'checkin', 'checklists', 'leads'];
const MANAGER = ['collect', 'members', 'codes', 'checkin', 'checklists', 'leads', 'announce', 'events', 'reports', 'expenses', 'staff'];

describe('portal nav', () => {
  it('gym admin sees all 20 items in spec order and groups', () => {
    const v = visibleNav([], 'owner');
    expect(labels(v)).toEqual([
      'Dashboard', 'Attendance', 'Collect fee', 'Approvals & alerts',
      'Members', 'App codes', 'Retention', 'Leads', 'Announcements', 'Feedback & issues', 'Events',
      'Daily checklists', 'Staff & roles',
      'Plans & offers', 'Expenses', 'Reports', 'Branches', 'Subscription', 'Settings', 'Activity',
    ]);
    expect([...new Set(v.map((i) => i.group))]).toEqual(['DAILY', 'MEMBERS', 'TEAM', 'BUSINESS']);
  });
  it('front desk gets a reduced sidebar', () => {
    const l = labels(visibleNav(DESK, 'front_desk'));
    for (const hidden of ['Plans & offers', 'Expenses', 'Reports', 'Branches', 'Settings', 'Activity', 'Staff & roles']) expect(l).not.toContain(hidden);
    expect(l).toEqual(expect.arrayContaining(['Dashboard', 'Attendance', 'Collect fee', 'Members', 'App codes', 'Leads']));
  });
  it('manager has no Settings, Plans or Branches', () => {
    const l = labels(visibleNav(MANAGER, 'manager'));
    expect(l).not.toContain('Settings');
    expect(l).not.toContain('Plans & offers');
    expect(l).not.toContain('Branches');
    expect(l).toContain('Staff & roles');
  });
  it('front desk view narrows even an owner to the desk pages', () => {
    expect(labels(visibleNav([], 'owner', 'desk'))).toEqual(['Dashboard', 'Attendance', 'Collect fee', 'Approvals & alerts', 'Members', 'App codes']);
  });
  it('every nav item has its own page (no placeholders left)', () => {
    expect(NAV.map((i) => i.href.split('/')[2] || 'dash').sort()).toEqual(
      ['activity', 'announcements', 'approvals', 'attendance', 'billing', 'branches', 'checklists', 'codes', 'collect', 'dash', 'events', 'expenses', 'feedback', 'leads', 'members', 'plans', 'reports', 'retention', 'settings', 'staff'],
    );
  });
  it('a feature the plan has off is hidden; Subscription is for the gym admin only', () => {
    expect(labels(visibleNav([], 'owner', 'full', { leads: false, events: false }))).not.toEqual(expect.arrayContaining(['Leads']));
    expect(labels(visibleNav([], 'owner', 'full', { leads: false, events: false }))).not.toContain('Events');
    expect(labels(visibleNav([], 'owner', 'full', { leads: true }))).toContain('Leads');
    expect(labels(visibleNav(['settings', 'reports', 'members'], 'manager'))).not.toContain('Subscription');
  });
  it('badges on Approvals and Feedback', () => {
    expect(NAV.find((i) => i.label === 'Approvals & alerts')?.badge).toBe('approvals');
    expect(NAV.find((i) => i.label === 'Feedback & issues')?.badge).toBe('feedback');
  });
});

describe('can()', () => {
  it('owners can do everything; others need the key', () => {
    expect(can({ role: 'owner', perms: [] }, 'settings')).toBe(true);
    expect(can({ role: 'front_desk', perms: DESK }, 'collect')).toBe(true);
    expect(can({ role: 'front_desk', perms: DESK }, 'settings')).toBe(false);
    expect(can(null, 'members')).toBe(false);
  });
});

describe('resolveBranch', async () => {
  const { resolveBranch } = await import('@/lib/portal/scope');
  const B = [{ id: 'b1', name: 'One' }, { id: 'b2', name: 'Two' }];
  it('keeps a saved branch the user still has', () => expect(resolveBranch('b2', B)).toBe('b2'));
  it('drops a branch the user lost', () => expect(resolveBranch('b9', B)).toBe('all'));
  it('a single-branch user is pinned to it', () => expect(resolveBranch(null, [B[0]!])).toBe('b1'));
});

describe('desk-only pages', () => {
  it('a trainer with members does not see Approvals (approving is desk work)', () => {
    const l = labels(visibleNav(['members', 'workouts'], 'trainer'));
    expect(l).toContain('Members');
    expect(l).not.toContain('Approvals & alerts');
  });
  it('front desk still sees Approvals', () => {
    expect(labels(visibleNav(DESK, 'front_desk'))).toContain('Approvals & alerts');
  });
});
