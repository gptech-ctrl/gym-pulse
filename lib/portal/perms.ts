import type { StaffRole } from '@/lib/auth/backend';

export const PERM_KEYS = ['members', 'collect', 'codes', 'checkin', 'workouts', 'checklists', 'leads', 'announce', 'events', 'reports', 'expenses', 'staff', 'settings'] as const;
export type PermKey = (typeof PERM_KEYS)[number];

/** UI check only — the database is the real guard. Owners hold every permission. */
/** Owner, manager or front desk: approvals and freezes are desk work (is_desk_staff in SQL). */
export const isDeskRole = (role?: StaffRole) => role === 'owner' || role === 'manager' || role === 'front_desk';

export function can(s: { role?: StaffRole; perms?: string[] } | null | undefined, key: PermKey): boolean {
  if (!s) return false;
  return s.role === 'owner' || !!s.perms?.includes(key);
}

/** Spec §6 defaults by role (the gym admin can change them per person). */
export const ROLE_DEFAULT_PERMS: Record<Exclude<StaffRole, 'owner'>, PermKey[]> = {
  manager: ['members', 'collect', 'codes', 'checkin', 'checklists', 'leads', 'announce', 'events', 'reports', 'expenses', 'staff'],
  front_desk: ['members', 'collect', 'codes', 'checkin', 'checklists', 'leads'],
  trainer: ['members', 'workouts', 'checklists', 'events'],
  housekeeping: ['checklists'],
};

export const PERM_LABEL: Record<PermKey, string> = {
  members: 'Members', collect: 'Collect fees', codes: 'App codes', checkin: 'Desk check-in', workouts: 'Workout & diet plans', checklists: 'Daily checklists',
  leads: 'Leads', announce: 'Announcements', events: 'Events', reports: 'Reports & money', expenses: 'Expenses', staff: 'Manage staff', settings: 'Gym settings',
};
