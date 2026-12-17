export function timeAgo(iso: string, now: Date = new Date()): string {
  const s = (now.getTime() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'Yesterday' : `${d} days ago`;
}

export const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'a' : 'p'}`;

const APPROVAL: Record<string, string> = { freeze: 'Freeze', renew: 'Renewal', leave: 'Leave', plan_change: 'Plan change', device: 'New phone' };
export const approvalLabel = (k: string) => APPROVAL[k] ?? k;

const METHOD: Record<string, string> = { upi: 'UPI', cash: 'Cash', card: 'Card', bank: 'Bank transfer', other: 'Other' };
export const methodLabel = (m: string) => METHOD[m] ?? m;

const ACTIVITY: Record<string, string> = {
  'payment.collected': 'collected a payment', 'payment.voided': 'voided a payment',
  'member.created': 'added a member', 'member.updated': 'updated a member', 'member.deleted': 'deleted a member',
  'member.id_changed': 'changed a member ID', 'staff.id_changed': 'changed a trainer ID', 'id_format.updated': 'changed an ID format',
  'code.issued': 'gave a new app code', 'code.devices_reset': 'signed a member out of their phones',
  'code.request_verified': 'verified a code request', 'code.request_rejected': 'turned down a code request', 'code.request_sent': 'sent an app code',
  'approval.approved': 'approved a request', 'approval.rejected': 'turned down a request', 'approval.code_reset': 'reset a code after a sign-in alert',
  'approval.freeze_requested': 'asked to freeze', 'approval.renew_requested': 'asked to renew',
  'checkin.desk': 'checked a member in', 'settings.code_rules': 'changed the app code rules',
  'lead.created': 'added an enquiry', 'lead.moved': 'moved an enquiry', 'member.trainer_assigned': 'assigned a trainer', 'automations.updated': 'changed automations',
  'announcement.sent': 'sent an announcement', 'announcement.scheduled': 'scheduled an announcement', 'announcement.cancelled': 'cancelled an announcement',
  'issue.assigned': 'assigned an issue', 'issue.fixed': 'marked an issue fixed', 'rating.replied': 'replied to a rating', 'event.saved': 'saved an event',
  'checklist.saved': 'saved a checklist task', 'checklist.removed': 'removed a checklist task', 'expense.saved': 'added an expense', 'expense.deleted': 'deleted an expense',
  'staff.invited': 'added a staff member', 'staff.updated': 'updated a staff member', 'shift.start': 'started a shift', 'shift.end': 'ended a shift',
};
/** Activity-log action → a phrase that follows the actor's name. */
export const activityLabel = (a: string) => ACTIVITY[a] ?? a.replace(/[._]/g, ' ');
