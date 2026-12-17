export type MemberStatus = 'active' | 'expiring' | 'fee_due' | 'in_grace' | 'inactive' | 'frozen';
export type TagTone = 'green' | 'orange' | 'red' | 'violet' | 'sky' | 'grey' | 'lime';

export const STATUS_LABEL: Record<MemberStatus, string> = {
  active: 'Active',
  expiring: 'Expiring',
  fee_due: 'Fee due',
  in_grace: 'In grace',
  inactive: 'Inactive',
  frozen: 'Frozen',
};

const TONE: Record<MemberStatus, TagTone> = {
  active: 'green',
  expiring: 'orange',
  fee_due: 'red',
  in_grace: 'orange',
  inactive: 'grey',
  frozen: 'sky',
};

export function statusTone(s: MemberStatus): TagTone {
  return TONE[s];
}

const DAY_MS = 864e5;

/** Calendar days from a to b (YYYY-MM-DD), positive when b is later. */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

export type StatusInput = {
  today: string;
  endsOn: string | null;
  graceDays: number;
  balancePaise: number;
  frozen: { from: string; to: string } | null;
};

/** Mirror of SQL public.member_status_v (BUILD-SPEC §7.4). Keep the two in step: tests share cases. */
export function computeStatus({ today, endsOn, graceDays, balancePaise, frozen }: StatusInput): MemberStatus {
  if (frozen && frozen.from <= today && today <= frozen.to) return 'frozen';
  if (!endsOn) return 'inactive';
  const left = daysBetween(today, endsOn);
  if (left < -graceDays) return 'inactive';
  if (left < 0) return 'in_grace';
  if (balancePaise > 0) return 'fee_due';
  if (left <= 7) return 'expiring';
  return 'active';
}
