'use client';

import { forgetReads } from '@/lib/data/read-cache';
import { withBase } from '@/lib/base-path';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { isStrongPassword } from '@/supabase/functions/_shared/password.ts';
import { supabaseBrowser } from '@/lib/supabase/client';
import { APP_PATH, type AppKind } from '@/lib/types';
import type { AuthBackend, Branch, GymStatus, Result, Session, StaffContext, StaffRole } from './backend';
import { deviceLabel, getDeviceId } from './device';

const ctxKey = (app: AppKind) => `gp-contexts-${app}`;

type StatusPart = {
  paused?: boolean; pending?: boolean; gym_status?: GymStatus; read_only?: boolean; trial_ends_on?: string | null; paid_till?: string | null;
  support_phone?: string | null; features?: Record<string, boolean>; support?: boolean; support_expires_at?: string | null;
};
type AppSessionRow =
  | ({ kind: 'member'; member_id: string; name: string; first_time: boolean } & StatusPart)
  | ({ kind: 'staff'; staff_id: string; name: string; role: StaffRole; must_change_password: boolean; perms: string[]; branches: Branch[]; counts: { approvals: number; feedback: number } } & StatusPart);

/** The status fields every session carries (Update 1.1). */
export function statusOf(r: StatusPart): Pick<Session, 'paused' | 'pending' | 'gymStatus' | 'readOnly' | 'trialEndsOn' | 'paidTill' | 'supportPhone' | 'features' | 'support' | 'supportExpiresAt'> {
  return {
    paused: !!r.paused, pending: !!r.pending, gymStatus: r.gym_status, readOnly: !!r.read_only, trialEndsOn: r.trial_ends_on ?? null,
    paidTill: r.paid_till ?? null, supportPhone: r.support_phone ?? null, features: r.features ?? {}, support: !!r.support,
    supportExpiresAt: r.support_expires_at ?? null,
  };
}

/** my_app_session's answer → the app's Session (null: not a member/staff of this gym, or disabled). */
export function toSession(app: AppKind, slug: string, userId: string, r: AppSessionRow | null): Session | null {
  if (!r) return null;
  if (r.kind === 'member') return { app, kind: 'member', userId, name: r.name, gymSlug: slug, firstTime: r.first_time, memberId: r.member_id, ...statusOf(r) };
  const contexts = JSON.parse(localStorage.getItem(ctxKey(app)) ?? '[]') as StaffContext[];
  return {
    app, kind: 'staff', userId, name: r.name, gymSlug: slug, role: r.role, mustChangePassword: r.must_change_password, contexts,
    staffId: r.staff_id, perms: r.perms, branches: r.branches, counts: r.counts, ...statusOf(r),
  };
}

export async function invokeFn<T extends object>(app: AppKind, fn: string, body: object): Promise<Result<T>> {
  const { data, error } = await supabaseBrowser(app).functions.invoke(fn, { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const j = (await error.context.json().catch(() => ({}))) as Record<string, unknown>;
      const { error: code, ...detail } = j;
      return { ok: false, error: String(code ?? 'server'), detail };
    }
    return { ok: false, error: navigator.onLine ? 'server' : 'offline' };
  }
  forgetReads(); // a function call can change what pages read
  return { ok: true, ...(data as T) };
}

export const supabaseBackend: AuthBackend = {
  async memberSignIn(slug, phone, code) {
    const r = await invokeFn<{ token_hash: string; first_time: boolean; also_staff: boolean }>('member', 'member-signin', {
      slug, phone, code, device_id: await getDeviceId(), device_label: deviceLabel(navigator.userAgent),
    });
    if (!r.ok) return r;
    const { error } = await supabaseBrowser('member').auth.verifyOtp({ type: 'magiclink', token_hash: r.token_hash });
    if (error) return { ok: false, error: 'server' };
    return { ok: true, first_time: r.first_time, also_staff: r.also_staff };
  },

  requestCode: (slug, phone, name) => invokeFn('member', 'member-request-code', { slug, phone, name }),

  async staffSignIn(app, slug, identifier, password) {
    const r = await invokeFn<{ session: { access_token: string; refresh_token: string }; contexts: StaffContext[]; must_change_password: boolean }>(
      app, 'staff-signin', { slug, identifier, password },
    );
    if (!r.ok) return r;
    const { error } = await supabaseBrowser(app).auth.setSession(r.session);
    if (error) return { ok: false, error: 'server' };
    localStorage.setItem(ctxKey(app), JSON.stringify(r.contexts));
    return { ok: true, contexts: r.contexts, must_change_password: r.must_change_password };
  },

  async getSession(app, slug) {
    const sb = supabaseBrowser(app);
    const { data, error: authError } = await sb.auth.getSession();
    // Offline with an expired access token, auth-js answers {session: null, error}: that is "can't tell", not
    // "signed out" — throw so useSession falls back to the cached session.
    if (authError) throw authError;
    const user = data.session?.user;
    if (!user) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('offline');
      return null;
    }
    const { data: r, error } = await sb.rpc('my_app_session', { p_app: app, p_slug: slug });
    if (error) throw error;
    return toSession(app, slug, user.id, r as AppSessionRow | null);
  },

  async signOut(app) {
    await supabaseBrowser(app).auth.signOut({ scope: 'local' });
    localStorage.removeItem(ctxKey(app));
  },

  async forgotPassword(app, _slug, email) {
    const { error } = await supabaseBrowser(app).auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}${withBase(`/${APP_PATH[app]}/reset/`)}` });
    return error ? { ok: false, error: 'server' } : { ok: true };
  },

  async changePassword(app, password) {
    if (!isStrongPassword(password)) return { ok: false, error: 'weak_password' };
    const sb = supabaseBrowser(app);
    const { error } = await sb.auth.updateUser({ password });
    if (error) return { ok: false, error: 'server' };
    const { data: changed } = await sb.rpc('my_password_changed');
    return changed === false ? { ok: false, error: 'same_password' } : { ok: true };
  },

  async listBranches(app, slug) {
    const { data } = await supabaseBrowser(app).rpc('my_app_session', { p_app: app, p_slug: slug });
    const r = data as AppSessionRow | null;
    return r?.kind === 'staff' ? r.branches : [];
  },
};
