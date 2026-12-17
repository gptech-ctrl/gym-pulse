// Shared with supabase/tests/002_helpers_status.sql (same cases, same expectations).
import type { MemberStatus } from '@/lib/status';

export type Case = { name: string; today: string; endsOn: string | null; graceDays: number; balancePaise: number; frozen: { from: string; to: string } | null; want: MemberStatus };

export const STATUS_CASES: Case[] = [
  { name: 'no membership', today: '2026-12-09', endsOn: null, graceDays: 7, balancePaise: 0, frozen: null, want: 'inactive' },
  { name: 'ended yesterday', today: '2026-12-09', endsOn: '2026-12-08', graceDays: 7, balancePaise: 0, frozen: null, want: 'in_grace' },
  { name: 'last grace day', today: '2026-12-09', endsOn: '2026-12-02', graceDays: 7, balancePaise: 0, frozen: null, want: 'in_grace' },
  { name: 'day after grace', today: '2026-12-09', endsOn: '2026-12-01', graceDays: 7, balancePaise: 0, frozen: null, want: 'inactive' },
  { name: 'zero grace, ended yesterday', today: '2026-12-09', endsOn: '2026-12-08', graceDays: 0, balancePaise: 0, frozen: null, want: 'inactive' },
  { name: 'balance due, 30 days left', today: '2026-12-09', endsOn: '2027-01-08', graceDays: 7, balancePaise: 50000, frozen: null, want: 'fee_due' },
  { name: 'ends today', today: '2026-12-09', endsOn: '2026-12-09', graceDays: 7, balancePaise: 0, frozen: null, want: 'expiring' },
  { name: '7 days left', today: '2026-12-09', endsOn: '2026-12-16', graceDays: 7, balancePaise: 0, frozen: null, want: 'expiring' },
  { name: '8 days left', today: '2026-12-09', endsOn: '2026-12-17', graceDays: 7, balancePaise: 0, frozen: null, want: 'active' },
  { name: 'frozen beats expired', today: '2026-12-09', endsOn: '2026-11-01', graceDays: 7, balancePaise: 0, frozen: { from: '2026-12-01', to: '2026-12-15' }, want: 'frozen' },
  { name: 'freeze over', today: '2026-12-20', endsOn: '2027-03-01', graceDays: 7, balancePaise: 0, frozen: { from: '2026-12-01', to: '2026-12-15' }, want: 'active' },
  { name: 'in grace with balance stays in grace', today: '2026-12-09', endsOn: '2026-12-05', graceDays: 7, balancePaise: 50000, frozen: null, want: 'in_grace' },
];
