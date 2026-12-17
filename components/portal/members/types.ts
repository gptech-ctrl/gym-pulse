import type { MemberStatus } from '@/lib/status';

export type MemberRow = {
  id: string; no: string; name: string; phone: string; branch_id: string; branch: string; plan: string | null; ends_on: string | null;
  status: MemberStatus; balance_paise: number | null; trainer: string | null; code_last2: string | null; devices: number | null;
};
export type MemberList = { total: number; rows: MemberRow[] };
import type { MemberPtInfo } from './PtSection';

export type MemberDetail = {
  pt: MemberPtInfo | null;
  today: string; id: string; no: string; name: string; phone: string; email: string | null; gender: 'female' | 'male' | 'other' | null; dob: string | null;
  branch_id: string; branch: string; trainer_id: string | null; trainer: string | null; goal: string | null; health_notes: string[];
  joined_on: string; notes: string | null; signed_in: boolean;
  membership: { plan: string | null; starts_on: string | null; ends_on: string | null; status: MemberStatus; days_left: number | null;
    balance_paise: number | null; frozen_from: string | null; frozen_to: string | null };
  visits_14d: number; last_visit_at: string | null;
  last14: { d: string; in: boolean }[];
  payments: { id: string; receipt_no: string; received_on: string; amount_paise: number; method: string; voided: boolean }[] | null;
  code: { last2: string | null; devices: number; limit: number } | null;
};
export type MemberOptions = {
  trainers: { id: string; name: string; branch_ids: string[] }[];
  plans: { id: string; name: string; price_paise: number; duration_months: number | null }[];
};
export type Filter = 'all' | 'active' | 'expiring' | 'due' | 'grace' | 'inactive' | 'frozen';
export const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'expiring', label: 'Expiring' }, { value: 'due', label: 'Fee due' },
  { value: 'grace', label: 'In grace' }, { value: 'inactive', label: 'Inactive' }, { value: 'frozen', label: 'Frozen' },
];
export const HEALTH = ['Knee pain', 'Back pain', 'Diabetes', 'BP', 'Asthma', 'None'] as const;
