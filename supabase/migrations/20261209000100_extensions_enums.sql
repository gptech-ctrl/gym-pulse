-- §7.1 Extensions and enums
create extension if not exists pgcrypto with schema extensions;

create type public.staff_role as enum ('owner','manager','front_desk','trainer','housekeeping');
create type public.staff_status as enum ('invited','active','disabled');
create type public.plan_kind as enum ('membership','pt','addon');
create type public.pay_method as enum ('upi','cash','card','bank','other');
create type public.membership_state as enum ('active','frozen','cancelled');
create type public.approval_kind as enum ('freeze','renew','leave','plan_change','device');
create type public.approval_status as enum ('open','approved','rejected');
create type public.lead_stage as enum ('new','contacted','trial','joined','lost');
create type public.lead_temp as enum ('hot','warm','cold');
create type public.issue_status as enum ('open','assigned','fixed');
create type public.shift_slot as enum ('opening','midday','closing');
create type public.proof_kind as enum ('none','qr','photo');
create type public.checkin_method as enum ('qr','desk');
create type public.app_kind as enum ('member','trainer','admin');
