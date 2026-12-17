import type { MemberStatus } from '@/lib/status';

export type MemberHome = {
  today: string; closed_note: string | null; name: string; first_name: string; streak: number; checked_in: boolean;
  week: { day: string; done: boolean; closed: boolean }[];
  membership: { plan: string | null; ends_on: string | null; days_left: number | null; status: MemberStatus | null; can_renew: boolean };
  workout: { plan_id: string; day_id: string; day_name: string; exercises: number; done: boolean } | null;
  diet: { meals_total: number; meals_done: number; water: number };
  announcement: { title: string; body: string; at: string } | null;
  event: { id: string; name: string; kind: string | null; starts_on: string; description: string | null } | null;
  unread: number;
};
