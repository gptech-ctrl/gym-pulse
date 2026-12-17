/** Update 1.1 refusal codes (plan limits, switched-off features, gym status) → copy. Used by lib/data/copy.ts. */

export type LimitKind = 'members' | 'branches' | 'staff';
export const FEATURE_KEYS = ['events', 'diet', 'leads', 'multi_branch', 'scheduled_reports', 'priority_support', 'own_domain'] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

const FEATURE_LABEL: Record<FeatureKey, string> = {
  events: 'Events', diet: 'Diet plans', leads: 'Leads', multi_branch: 'More branches', scheduled_reports: 'Scheduled reports',
  priority_support: 'Priority support', own_domain: 'Your own web address',
};
export const featureLabel = (k: string) => FEATURE_LABEL[k as FeatureKey] ?? k.replace(/_/g, ' ');

/** "plan_limit:members:300" → { kind, max }; anything else → null. */
export function parsePlanLimit(code: string): { kind: LimitKind; max: number } | null {
  const m = /^plan_limit:(members|branches|staff):(\d+)$/.exec(code);
  return m ? { kind: m[1] as LimitKind, max: Number(m[2]) } : null;
}

const noun = (kind: LimitKind, n: number) => (kind === 'staff' ? 'staff' : n === 1 ? kind.slice(0, -1).replace(/che$/, 'ch') : kind);

/** Copy for the new codes, or null when the code isn't one of them. */
export function statusCopy(code: string): string | null {
  const lim = parsePlanLimit(code);
  if (lim) return `You've reached your plan's limit of ${lim.max.toLocaleString('en-IN')} ${noun(lim.kind, lim.max)}.`;
  const f = /^feature_off:([a-z_]+)$/.exec(code);
  if (f) return `${featureLabel(f[1]!)} aren't in your plan. Upgrade your plan to use them.`;
  switch (code) {
    case 'gym_read_only': return "Your gym account is read-only until the subscription is paid, so this wasn't saved — what you typed is kept.";
    case 'gym_disabled': return 'Your gym account is paused. Contact GymPulse support.';
    case 'support_read_only': return "Support view is read-only. Nothing was changed.";
    default: return null;
  }
}
