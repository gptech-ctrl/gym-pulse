export type Dashboard = {
  today: string;
  closed: { today: boolean; reason: string | null };
  kpi: { collected_paise: number | null; checkins: number; on_floor: number; fees_due_paise: number | null };
  branches: { id: string; name: string; collected_paise: number | null; checkins: number; active: number }[];
  by_plan: { label: string; paise: number }[] | null;
  by_method: { label: string; paise: number }[] | null;
  by_hour: { h: number; n: number }[];
  approvals: { id: string; kind: string; name: string | null; created_at: string }[];
  approvals_open: number;
  tasks: { total: number; done: number };
  activity: { at: string; who: string | null; text: string }[];
};
export type Period = 'today' | 'week' | 'month';
