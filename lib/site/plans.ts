import { formatINR } from '@/lib/money';

/** A plan on sale, as site_info() returns it (prices in paise). */
export type SitePlan = {
  id: string; name: string; description: string | null;
  monthly_paise: number; yearly_paise: number;
  max_branches: number; max_members: number; max_staff: number;
  features: Record<string, boolean>;
};
export type Cycle = 'monthly' | 'yearly';
export type SiteInfo = { plans: SitePlan[]; trialDays: number; allowSignups: boolean; supportPhone: string | null; supportEmail: string | null };

const FEATURE_LABEL: [string, string][] = [
  ['leads', 'Leads'], ['events', 'Events'], ['diet', 'Diet plans'], ['multi_branch', 'Multi-branch'],
  ['scheduled_reports', 'Scheduled report emails'], ['priority_support', 'Priority support'], ['own_domain', 'Your own domain'],
];
const n = (v: number) => v.toLocaleString('en-IN');

export function planPrice(p: SitePlan, cycle: Cycle): { main: string; per: string; note: string | null } {
  if (cycle === 'monthly') return { main: formatINR(p.monthly_paise), per: 'month', note: null };
  return { main: formatINR(p.yearly_paise), per: 'year', note: `${formatINR(Math.round(p.yearly_paise / 12 / 100) * 100)} a month, billed yearly` };
}

export function planPoints(p: SitePlan): string[] {
  return [
    p.max_branches === 1 ? '1 branch' : `Up to ${n(p.max_branches)} branches`,
    `${n(p.max_members)} members`,
    `${n(p.max_staff)} staff accounts`,
    'Member, trainer & admin apps',
    ...FEATURE_LABEL.filter(([k]) => p.features?.[k]).map(([, l]) => l),
  ];
}

/** The smallest plan (by price) whose limits cover the gym; the biggest when none does. */
export function bestFitPlan(plans: SitePlan[], branches: number, members: number): SitePlan | null {
  if (!plans.length) return null;
  const byPrice = [...plans].sort((a, b) => a.monthly_paise - b.monthly_paise || a.max_members - b.max_members);
  return byPrice.find((p) => p.max_branches >= branches && p.max_members >= members)
    ?? [...plans].sort((a, b) => b.max_branches - a.max_branches || b.max_members - a.max_members)[0]!;
}

function isPlan(x: unknown): x is SitePlan {
  const p = x as SitePlan;
  return !!p && typeof p.id === 'string' && typeof p.name === 'string' && Number.isFinite(p.monthly_paise) && Number.isFinite(p.yearly_paise)
    && Number.isFinite(p.max_branches) && Number.isFinite(p.max_members) && Number.isFinite(p.max_staff);
}

export function readSiteInfo(raw: unknown): SiteInfo {
  const r = (raw ?? {}) as Record<string, unknown>;
  return {
    plans: Array.isArray(r.plans) ? r.plans.filter(isPlan).map((p) => ({ ...p, features: p.features ?? {} })) : [],
    trialDays: typeof r.trial_days === 'number' ? r.trial_days : 14,
    allowSignups: r.allow_signups !== false,
    supportPhone: typeof r.support_phone === 'string' && r.support_phone ? r.support_phone : null,
    supportEmail: typeof r.support_email === 'string' && r.support_email ? r.support_email : null,
  };
}
