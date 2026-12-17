export type PtTrainer = { id: string; name: string; staff_no: string | null; assigned: boolean };
export type PtRow = { id: string; starts_at: string; trainer: string; status: string };
export type MemberPt = {
  balance: number; total: number; used: number; cancel_hours: number; membership_id: string | null; branch_id: string; today: string; tz: string;
  trainers: PtTrainer[];
  upcoming: (PtRow & { source: string; can_cancel: boolean; flagged_leave: boolean })[];
  past: PtRow[];
  requests: (PtRow & { note: string | null; decision_note: string | null; status: 'requested' | 'declined' | 'lapsed' })[];
};
export type Slot = { starts_at: string; ends_at: string };

export const PT_ERROR_COPY: Record<string, string> = {
  no_sessions_left: 'No PT sessions left. Ask at the desk to add a PT pack.',
  slot_taken: 'That slot was just taken. Pick another.',
  slot_unavailable: 'That slot was just taken. Pick another.',
  too_late: 'Too late to cancel online — call the gym.',
  membership_not_active: 'Your membership isn’t active on that day.',
  no_membership_for_date: 'That day is after your membership ends.',
  in_past: 'Pick a time later than now.',
  unknown_trainer: 'That trainer isn’t taking PT bookings here.',
};

export const sessionsLeft = (n: number) => `${n} PT session${n === 1 ? '' : 's'} left`;
