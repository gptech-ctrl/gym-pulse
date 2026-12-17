import type { MemberStatus } from '@/lib/status';
import type { OfferRule } from '@/lib/portal/collect';

export type CollectOptions = {
  member: { id: string; no: string; name: string; phone: string; plan: string | null; ends_on: string | null; status: MemberStatus };
  balance_paise: number;
  today: string;
  plans: { id: string; name: string; kind: 'membership' | 'pt'; price_paise: number; duration_months: number | null; sessions: number | null }[];
  addons: { id: string; name: string; price_paise: number }[];
  offers: (OfferRule & { id: string; name: string; applies_to: string[] | null })[];
  gst: { enabled: boolean; rate_bp: number; inclusive: boolean };
  current_gst: { rate_bp: number; inclusive: boolean } | null;
};
export type Receipt = {
  id: string; receipt_no: string; received_on: string; created_at: string;
  gym: { name: string; phone: string | null; address: string | null }; branch: string;
  member_name: string; member_no: string; member_phone: string; plan: string | null; starts_on: string | null; ends_on: string | null;
  items: { name: string; price_paise: number; carried_from?: string }[]; total_paise: number | null; discount_paise: number | null;
  amount_paise: number; paid_paise: number; balance_paise: number | null; method: string; reference: string | null; note: string | null;
  voided: boolean; void_reason: string | null; collected_by: string | null;
  gst: ReceiptGst | null;
};
export type ReceiptGst = { gstin: string; legal_name: string; address: string | null; sac: string; rate_bp: number; inclusive: boolean;
  taxable_paise: number; cgst_paise: number; sgst_paise: number };
export type PaymentsToday = {
  total_paise: number;
  rows: { id: string; receipt_no: string; member: string; member_no: string; amount_paise: number; method: string; at: string; by: string | null; voided: boolean }[];
};
