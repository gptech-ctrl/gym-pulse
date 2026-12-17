import type { AppKind } from '@/lib/types';
export type GymStatus = 'trial' | 'active' | 'overdue' | 'read_only' | 'disabled';
export type StaffRole = 'owner' | 'manager' | 'front_desk' | 'trainer' | 'housekeeping';
export type StaffContext = { gym_id: string; slug: string; gym_name: string; staff_id: string; name: string; role: StaffRole; branch_ids: string[]; must_change_password: boolean };
export type Branch = { id: string; name: string };

export type Session = {
  app: AppKind;
  kind: 'member' | 'staff';
  userId: string;
  name: string;
  gymSlug: string;
  /** staff only */
  role?: StaffContext['role'];
  contexts?: StaffContext[];
  mustChangePassword?: boolean;
  staffId?: string;
  perms?: string[];
  /** Branches this staff member works in (owners: all active branches). */
  branches?: Branch[];
  counts?: { approvals: number; feedback: number };
  /** Gym paused by GymPulse, live from my_app_session. */
  paused?: boolean;
  /** Gym signed up but not yet activated by GymPulse (kept for old sessions; Update 1.1 has no pending gyms). */
  pending?: boolean;
  /** Update 1.1 gym status (trial / active / overdue / read_only / disabled), live from my_app_session. */
  gymStatus?: GymStatus;
  /** Business writes are refused (read-only gym, or GymPulse support viewing). */
  readOnly?: boolean;
  trialEndsOn?: string | null;
  paidTill?: string | null;
  supportPhone?: string | null;
  /** Plan features with the gym's overrides: a false key hides that part of the app. */
  features?: Record<string, boolean>;
  /** GymPulse support viewing this gym (read-only), and when that view ends. */
  support?: boolean;
  supportExpiresAt?: string | null;
  /** member only */
  firstTime?: boolean;
  memberId?: string;
};

export type Fail = { ok: false; error: string; detail?: Record<string, unknown> };
export type Result<T extends object = object> = ({ ok: true } & T) | Fail;

export interface AuthBackend {
  memberSignIn(slug: string, phone: string, code: string): Promise<Result<{ first_time: boolean; also_staff: boolean }>>;
  requestCode(slug: string, phone: string, name?: string): Promise<Result>;
  staffSignIn(app: AppKind, slug: string, identifier: string, password: string): Promise<Result<{ contexts: StaffContext[]; must_change_password: boolean }>>;
  getSession(app: AppKind, slug: string): Promise<Session | null>;
  signOut(app: AppKind): Promise<void>;
  forgotPassword(app: AppKind, slug: string, email: string): Promise<Result>;
  changePassword(app: AppKind, password: string): Promise<Result>;
  listBranches(app: AppKind, slug: string): Promise<Branch[]>;
}

/** Roles that may open the gym admin portal. */
export const PORTAL_ROLES: ReadonlyArray<StaffContext['role']> = ['owner', 'manager', 'front_desk'];
