export type Profile = {
  id: string; no: string; name: string; phone: string; email: string | null; dob: string | null; gender: 'female' | 'male' | 'other' | null;
  height_cm: number | null; weight_kg: number | null; goal: string | null; level: string | null; health_notes: string[];
  emergency_contact: string | null; preferred_time: string | null; days_per_week: number | null;
  language: string | null; theme: 'light' | 'dark' | 'auto' | null; notify: Record<string, boolean>; on_leaderboard: boolean; first_time: boolean;
  trainer: { id: string; name: string; staff_no: string | null } | null; trainers: { id: string; name: string; specialities: string | null }[];
  devices: { id: string; device_id: string; label: string | null; last_seen: string }[];
};

export const GOALS = [
  { value: 'Lose fat', note: 'Burn fat, feel lighter' },
  { value: 'Build muscle', note: 'Get bigger and firmer' },
  { value: 'Get stronger', note: 'Lift heavier' },
  { value: 'Stay fit', note: 'Energy and health' },
] as const;
export const LEVELS = [
  { value: 'Beginner', note: 'New, or back after a long break' },
  { value: 'Intermediate', note: 'Train regularly, know the basics' },
  { value: 'Advanced', note: 'Lifting for years' },
] as const;
export const CONDITIONS = ['Knee pain', 'Back pain', 'BP', 'Diabetes', 'Thyroid', 'Asthma', 'Pregnant / post-natal'] as const;
export const TIMES = ['Early morning', 'Morning', 'Evening', 'Late evening'] as const;
export const NOTIFY = [
  { key: 'fees', label: 'Fee reminders', note: '7 days before your plan ends' },
  { key: 'gym', label: 'Gym news and offers', note: 'Announcements, offers and reminders from the gym' },
  { key: 'trainer', label: 'From my trainer', note: 'New plans and messages from your trainer' },
  { key: 'events', label: 'Events', note: 'Challenges and competitions' },
] as const;
