import { describe, expect, it } from 'vitest';
import { bestFitPlan, planPoints, planPrice, readSiteInfo, type SitePlan } from '@/lib/site/plans';

const plan = (name: string, b: number, m: number, s: number, features: Record<string, boolean> = {}): SitePlan => ({
  id: name, name, description: null, monthly_paise: 99900, yearly_paise: 999000, max_branches: b, max_members: m, max_staff: s, features,
});
const plans = [plan('Starter', 1, 300, 5), plan('Growth', 3, 1500, 20, { leads: true, events: true }), plan('Pro', 10, 10000, 100, { priority_support: true })];

describe('planPrice', () => {
  it('monthly: the monthly price', () => {
    expect(planPrice(plans[0]!, 'monthly')).toEqual({ main: '₹999', per: 'month', note: null });
  });
  it('yearly: the yearly price and what it comes to a month', () => {
    expect(planPrice(plans[0]!, 'yearly')).toEqual({ main: '₹9,990', per: 'year', note: '₹833 a month, billed yearly' });
  });
});

describe('planPoints (the ticks on a pricing card)', () => {
  it('limits in words, then the apps, then what the plan switches on', () => {
    expect(planPoints(plans[1]!)).toEqual(['Up to 3 branches', '1,500 members', '20 staff accounts', 'Member, trainer & admin apps', 'Leads', 'Events']);
    expect(planPoints(plans[0]!)[0]).toBe('1 branch');
  });
});

describe('bestFitPlan', () => {
  it('the smallest plan that fits the branches and members', () => {
    expect(bestFitPlan(plans, 1, 100)?.name).toBe('Starter');
    expect(bestFitPlan(plans, 2, 100)?.name).toBe('Growth');
    expect(bestFitPlan(plans, 1, 800)?.name).toBe('Growth');
    expect(bestFitPlan(plans, 4, 100)?.name).toBe('Pro');
  });
  it('bigger than every plan: the biggest', () => {
    expect(bestFitPlan(plans, 50, 100)?.name).toBe('Pro');
  });
  it('no plans: none', () => {
    expect(bestFitPlan([], 1, 1)).toBeNull();
  });
});

describe('readSiteInfo', () => {
  it('keeps what the page needs and drops what it does not understand', () => {
    const r = readSiteInfo({ plans: [plans[0], { name: 'broken' }], trial_days: 14, allow_signups: false, support_phone: '+919876543210', support_email: null });
    expect(r.plans.map((p) => p.name)).toEqual(['Starter']);
    expect(r).toMatchObject({ trialDays: 14, allowSignups: false, supportPhone: '+919876543210', supportEmail: null });
  });
  it('nothing usable: no plans, sign-ups open, a 14-day trial', () => {
    expect(readSiteInfo(null)).toEqual({ plans: [], trialDays: 14, allowSignups: true, supportPhone: null, supportEmail: null });
  });
});
