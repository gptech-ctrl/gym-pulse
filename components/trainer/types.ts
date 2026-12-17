import type { MemberStatus } from '@/lib/status';

export type Task = { id: string; name: string; slot: 'opening' | 'midday' | 'closing'; proof: 'none' | 'qr' | 'photo'; done: boolean; done_by: string | null; done_at: string | null; mine: boolean; photo: boolean };
export type MemberRow = { id: string; no: string; name: string; phone: string; branch: string; status: MemberStatus; plan: string | null; ends_on: string | null; days_left: number | null; last_visit: string | null; trainer: string | null; assigned: boolean };
export type PtSession = { id: string; starts_at: string; status: 'scheduled' | 'done' | 'missed' | 'cancelled'; flagged_leave: boolean; member: { id: string; name: string; phone: string } };
export type PtRequest = { id: string; starts_at: string; note: string | null; member: { id: string; name: string; phone: string } };
export type Home = {
  today: string; tz: string; gym_id: string; unread: number;
  /** Set on the client when a cached answer from an earlier day is shown offline. */
  staleFrom?: string | null;
  me: { id: string; name: string; role: string; perms: string[]; taking_clients: boolean };
  branches: { id: string; name: string }[];
  shift: { id: string; branch_id: string; branch: string; started_at: string } | null;
  tasks: Task[];
  kpis: { my_members: number; pt_today: number; renewal_rate: number | null };
  code_requests: number | null;
  pt: PtSession[];
  pt_requests: PtRequest[];
  to_call: (MemberRow & { reason: string; called: boolean })[];
};

export type PlanDay = { id: string; idx: number; name: string; items: { id: string; exercise_id: string | null; name: string; sets: number; reps: string; rest_sec: number | null; note: string | null }[] };
export type WorkoutPlan = { id: string; name: string; author: string; goal: string | null; notes: string | null; by: string | null; updated_at: string; days: PlanDay[] };
export type DietPlan = { id: string; name: string; author: string; kcal_target: number | null; notes: string | null; by: string | null; updated_at: string;
  meals: Record<'breakfast' | 'lunch' | 'snack' | 'dinner', string[]> };
export type MemberDetail = MemberRow & {
  dob: string | null; gender: string | null; height_cm: number | null; weight_kg: number | null; goal: string | null; level: string | null;
  health_notes: string[] | null; emergency_contact: string | null; preferred_time: string | null;
  visits_30d: number; attendance: string[]; weights: { day: string; kg: number }[];
  workout: WorkoutPlan | null; diet: DietPlan | null;
  can: { workouts: boolean; collect: boolean; codes: boolean };
};

export type PlansData = {
  members: { id: string; no: string; name: string; workout: { name: string; updated_at: string } | null; diet: { name: string; updated_at: string } | null }[];
  templates: WorkoutPlan[];
};
export type PlanFor = { member: { id: string; name: string; no: string; goal: string | null; health_notes: string[] | null }; workout: WorkoutPlan | null; diet: DietPlan | null };
