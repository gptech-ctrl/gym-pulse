export type PlanItem = { id: string; exercise_id: string | null; name: string; sets: number; reps: string; rest_sec: number | null; note: string | null };
export type PlanDay = { id: string; idx: number; name: string; items: PlanItem[] };
export type WorkoutPlan = { id: string; name: string; author: 'trainer' | 'member'; goal: string | null; notes: string | null; by: string | null; updated_at: string; days: PlanDay[] };
export type Meal = 'breakfast' | 'lunch' | 'snack' | 'dinner';
export const MEALS: Meal[] = ['breakfast', 'lunch', 'snack', 'dinner'];
export const MEAL_LABEL: Record<Meal, string> = { breakfast: 'Breakfast', lunch: 'Lunch', snack: 'Snack', dinner: 'Dinner' };
export type DietPlan = { id: string; name: string; author: 'trainer' | 'member'; kcal_target: number | null; notes: string | null; by: string | null; updated_at: string; meals: Record<Meal, string[]> };
