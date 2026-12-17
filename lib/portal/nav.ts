import type { StaffRole } from '@/lib/auth/backend';
import type { IconName } from '@/components/ui/Icon';
import { can, isDeskRole, type PermKey } from './perms';

export type NavGroup = 'DAILY' | 'MEMBERS' | 'TEAM' | 'BUSINESS';
export type NavItem = {
  key: string; label: string; href: string; group: NavGroup; icon: IconName;
  perm?: PermKey; badge?: 'approvals' | 'feedback'; desk?: boolean; deskOnly?: boolean;
  /** Hidden when the gym's plan has this feature off (Update 1.1). */
  feature?: string;
  /** Only the gym admin (role owner) sees it. */
  adminOnly?: boolean;
};

/** Spec §5 "Owner portal layout". `desk`: shown in Front desk view. */
export const NAV: NavItem[] = [
  { key: 'dash', label: 'Dashboard', href: '/admin/', group: 'DAILY', icon: 'home', desk: true },
  { key: 'attendance', label: 'Attendance', href: '/admin/attendance/', group: 'DAILY', icon: 'cal', perm: 'checkin', desk: true },
  { key: 'collect', label: 'Collect fee', href: '/admin/collect/', group: 'DAILY', icon: 'rupee', perm: 'collect', desk: true },
  { key: 'approvals', label: 'Approvals & alerts', href: '/admin/approvals/', group: 'DAILY', icon: 'bell', perm: 'members', badge: 'approvals', desk: true, deskOnly: true },
  { key: 'members', label: 'Members', href: '/admin/members/', group: 'MEMBERS', icon: 'users', perm: 'members', desk: true },
  { key: 'codes', label: 'App codes', href: '/admin/codes/', group: 'MEMBERS', icon: 'key', perm: 'codes', desk: true },
  { key: 'retention', label: 'Retention', href: '/admin/retention/', group: 'MEMBERS', icon: 'heart', perm: 'members' },
  { key: 'leads', label: 'Leads', href: '/admin/leads/', group: 'MEMBERS', icon: 'funnel', perm: 'leads', feature: 'leads' },
  { key: 'announce', label: 'Announcements', href: '/admin/announcements/', group: 'MEMBERS', icon: 'mega', perm: 'announce' },
  { key: 'feedback', label: 'Feedback & issues', href: '/admin/feedback/', group: 'MEMBERS', icon: 'chat', perm: 'members', badge: 'feedback' },
  { key: 'events', label: 'Events', href: '/admin/events/', group: 'MEMBERS', icon: 'trophy', perm: 'events', feature: 'events' },
  { key: 'checklists', label: 'Daily checklists', href: '/admin/checklists/', group: 'TEAM', icon: 'clip', perm: 'staff' },
  { key: 'staff', label: 'Staff & roles', href: '/admin/staff/', group: 'TEAM', icon: 'user', perm: 'staff' },
  { key: 'plans', label: 'Plans & offers', href: '/admin/plans/', group: 'BUSINESS', icon: 'tag', perm: 'settings' },
  { key: 'expenses', label: 'Expenses', href: '/admin/expenses/', group: 'BUSINESS', icon: 'wallet', perm: 'expenses' },
  { key: 'reports', label: 'Reports', href: '/admin/reports/', group: 'BUSINESS', icon: 'doc', perm: 'reports' },
  { key: 'branches', label: 'Branches', href: '/admin/branches/', group: 'BUSINESS', icon: 'build', perm: 'settings' },
  { key: 'billing', label: 'Subscription', href: '/admin/billing/', group: 'BUSINESS', icon: 'rupee', adminOnly: true },
  { key: 'settings', label: 'Settings', href: '/admin/settings/', group: 'BUSINESS', icon: 'gear', perm: 'settings' },
  { key: 'activity', label: 'Activity', href: '/admin/activity/', group: 'BUSINESS', icon: 'list', perm: 'reports' },
];

export function visibleNav(perms: string[], role: StaffRole, view: 'full' | 'desk' = 'full', features: Record<string, boolean> = {}): NavItem[] {
  return NAV.filter((i) => (view === 'full' || i.desk) && (!i.deskOnly || isDeskRole(role)) && (!i.perm || can({ role, perms }, i.perm))
    && (!i.feature || features[i.feature] !== false) && (!i.adminOnly || role === 'owner'));
}

/** The nav item a pathname belongs to (longest href match). */
export function navFor(pathname: string): NavItem | undefined {
  return NAV.filter((i) => (i.href === '/admin/' ? pathname === '/admin/' : pathname.startsWith(i.href))).sort((a, b) => b.href.length - a.href.length)[0];
}
