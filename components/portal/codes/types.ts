export type Role = 'manager' | 'front_desk' | 'trainer';
export type CodesData = {
  rules: { devices_per_code: number; code_givers: Role[] };
  can_edit_rules: boolean;
  alerts: { id: string; member_id: string; name: string; no: string; phone: string; device_label: string | null; created_at: string; devices: number }[];
  requests: { id: string; member_id: string | null; name: string | null; no: string | null; phone: string; status: 'open' | 'verified' | 'issued'; created_at: string }[];
  log: { at: string; who: string | null; action: string; member: string | null; last2: string | null }[];
};
export type ApprovalItem = {
  id: string; kind: 'freeze' | 'renew' | 'leave' | 'plan_change' | 'device'; member_id: string | null; staff_id: string | null; name: string | null; no: string | null;
  created_at: string; plan_id: string | null; plan_name: string | null; price_paise: number | null; from: string | null; to: string | null;
  reason: string | null; device_label: string | null; cover: string | null; can_decide: boolean;
};
export type ApprovalsData = { counts: Partial<Record<ApprovalItem['kind'], number>>; items: ApprovalItem[] };
