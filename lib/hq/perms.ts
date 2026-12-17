/** SUPER-ADMIN-AND-REPORTS §2.7: what each HQ role may do. Mirrors public.hq_can_role (the database decides). */
export const HQ_ROLES = ['super_admin', 'support', 'billing', 'read_only'] as const;
export type HqRole = (typeof HQ_ROLES)[number];
export const HQ_PERMS = ['gyms.view', 'gyms.add', 'gyms.status', 'billing', 'support', 'announce', 'admins', 'audit', 'plans'] as const;
export type HqPerm = (typeof HQ_PERMS)[number];

const TABLE: Record<HqRole, readonly HqPerm[]> = {
  super_admin: HQ_PERMS,
  support: ['gyms.view', 'gyms.add', 'support', 'announce', 'audit'],
  billing: ['gyms.view', 'gyms.status', 'billing', 'audit'],
  read_only: ['gyms.view', 'audit'],
};

export const hqCan = (role: HqRole | null | undefined, perm: HqPerm): boolean => !!role && TABLE[role].includes(perm);

export const HQ_ROLE_LABEL: Record<HqRole, string> = { super_admin: 'Super admin', support: 'Support', billing: 'Billing', read_only: 'Read-only' };
