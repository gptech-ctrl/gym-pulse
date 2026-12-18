// Input schemas shared by the Edge Functions and the web app (imported by lib/auth). Plain TS + zod only:
// this file must run in Deno and in Node.
import { z } from 'zod';

export const slugSchema = z.string().regex(/^[a-z0-9-]{2,40}$/);
export const phoneSchema = z
  .string()
  .trim()
  .refine((v) => /^\+?[\d\s-]{10,16}$/.test(v) && v.replace(/\D/g, '').length >= 10, 'phone');
export const identifierSchema = z.string().trim().min(3).max(120);

export const memberSigninInput = z.object({
  slug: slugSchema,
  phone: phoneSchema,
  code: z.string().regex(/^\d{6}$/),
  device_id: z.string().min(8).max(64),
  device_label: z.string().max(80).default(''),
});
export const requestCodeInput = z.object({ slug: slugSchema, phone: phoneSchema, name: z.string().max(80).optional() });
export const staffSigninInput = z.object({ slug: slugSchema, identifier: identifierSchema, password: z.string().min(1).max(200) });

export const staffRoleSchema = z.enum(['owner', 'manager', 'front_desk', 'trainer', 'housekeeping']);
export const staffInviteInput = z.object({
  gym_id: z.guid(),
  name: z.string().trim().min(2).max(80),
  phone: phoneSchema,
  email: z.email().optional(),
  role: staffRoleSchema,
  permissions: z.array(z.string()).optional(),
  branch_ids: z.array(z.guid()).default([]),
  home_branch_id: z.guid().optional(),
  temp_password: z.string().optional(),
});
export const registerGymInput = z.object({
  gym_name: z.string().trim().min(2).max(60),
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/),
  city: z.string().trim().min(2).max(40),
  owner_name: z.string().trim().min(2).max(60),
  phone: phoneSchema,
  email: z.email().max(120).transform((e) => e.trim().toLowerCase()),
  password: z.string().max(200),
  // Picked on the home page's pricing or the register steps; the database keeps only plans on sale.
  plan_id: z.guid().optional(),
  cycle: z.enum(['monthly', 'yearly']).optional(),
});
export const staffResetInput = z.object({
  gym_id: z.guid(),
  staff_id: z.guid(),
  action: z.enum(['email', 'temp_password', 'signout_all']),
  temp_password: z.string().optional(),
});

export type AuthError =
  | 'invalid'
  | 'rate_limited'
  | 'wrong_code'
  | 'expired'
  | 'device_limit'
  | 'no_gym'
  | 'wrong_password'
  | 'disabled'
  | 'forbidden'
  | 'phone_exists'
  | 'weak_password'
  | 'no_email'
  | 'email_exists'
  | 'slug_taken'
  | 'paused'
  | 'not_open'
  | 'server';

export { isStrongPassword } from './password.ts';

export const memberEmail = (memberId: string) => `m-${memberId}@members.gympulse.invalid`;
export const staffEmail = (staffId: string) => `s-${staffId}@staff.gympulse.invalid`;

// Update 1.1: the super admin console.
export const hqCreateGymInput = z.object({
  name: z.string().trim().min(2).max(60),
  city: z.string().trim().min(2).max(40),
  slug: z.string().trim().toLowerCase().pipe(z.string().regex(/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/)),
  owner: z.object({
    name: z.string().trim().min(2).max(60),
    phone: phoneSchema,
    email: z.email().max(120).transform((e) => e.trim().toLowerCase()),
  }),
  plan_id: z.guid(),
  cycle: z.enum(['monthly', 'yearly']),
  trial: z.boolean(),
});
export const hqRoleSchema = z.enum(['super_admin', 'support', 'billing', 'read_only']);
export const hqInviteAdminInput = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.email().max(120).transform((e) => e.trim().toLowerCase()),
  role: hqRoleSchema,
});
