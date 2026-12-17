-- Staff and member records change only through these RPCs (no UPDATE/DELETE policies): each whitelists columns
-- and checks scope, so nobody can raise their own role, re-enable themselves, or point a member at another gym.

create or replace function public.update_my_staff_profile(p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.staff set
    theme = case when p ? 'theme' then nullif(p->>'theme', '') else theme end,
    notify = case when p ? 'notify' then notify || (p->'notify') else notify end,
    photo_path = case when p ? 'photo_path' then nullif(p->>'photo_path', '') else photo_path end,
    bio = case when p ? 'bio' then p->>'bio' else bio end,
    certifications = case when p ? 'certifications' then p->>'certifications' else certifications end,
    specialities = case when p ? 'specialities' then p->>'specialities' else specialities end,
    languages = case when p ? 'languages' then p->>'languages' else languages end,
    taking_clients = case when p ? 'taking_clients' then (p->>'taking_clients')::boolean else taking_clients end
  where user_id = (select auth.uid()) and status = 'active';
  if not found then perform public.forbid(); end if;
end $$;

-- Owner: anyone in the gym except their own role/status. Manager with `staff`: staff who share one of the manager's
-- branches, never owners or managers, never pay, only permissions the manager holds, only the manager's branches.
create or replace function public.update_staff(p_staff uuid, p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t public.staff; me public.staff; owner boolean; v_phone text; br uuid[];
begin
  select * into t from public.staff where id = p_staff for update;
  if t.id is null then perform public.forbid(); end if;
  select * into me from public.staff where gym_id = t.gym_id and user_id = (select auth.uid()) and status = 'active';
  if me.id is null then perform public.forbid(); end if;
  owner := me.role = 'owner';
  if p ? 'branch_ids' then br := array(select jsonb_array_elements_text(p->'branch_ids'))::uuid[]; end if;

  if owner then
    if t.id = me.id and (p ? 'role' or p ? 'status') then perform public.forbid(); end if; -- no self-lockout
  else
    if not public.has_perm(t.gym_id, 'staff') or t.role in ('owner', 'manager')
       or not exists (select 1 from public.staff_branches sb where sb.staff_id = t.id and public.has_perm_in_branch(sb.branch_id, 'staff'))
       or (p ? 'role' and p->>'role' in ('owner', 'manager'))
       or p ?| array['pay_type', 'pay_amount_paise', 'pt_commission_pct']
       or (p ? 'permissions' and exists (
             select 1 from jsonb_array_elements_text(p->'permissions') x(k) where not (x.k = any(me.permissions) or x.k = any(t.permissions))))
       or (br is not null and exists (select 1 from unnest(br) b where not public.has_perm_in_branch(b, 'staff')))
    then perform public.forbid(); end if;
  end if;

  if br is not null and exists (select 1 from unnest(br) b where not exists (select 1 from public.branches x where x.id = b and x.gym_id = t.gym_id)) then
    perform public.bad_input('unknown_branch');
  end if;
  if p ? 'phone' then
    v_phone := public.normalize_phone(p->>'phone');
    if v_phone is null then perform public.bad_input('phone_required'); end if;
    if exists (select 1 from public.staff s where s.gym_id = t.gym_id and s.phone = v_phone and s.id <> t.id) then raise exception 'phone_exists'; end if;
  end if;
  if p ? 'status' and p->>'status' not in ('active', 'disabled') then perform public.bad_input('bad_status'); end if;

  update public.staff set
    name = case when p ? 'name' then trim(p->>'name') else name end,
    phone = coalesce(v_phone, phone),
    email = case when p ? 'email' then nullif(lower(trim(p->>'email')), '') else email end,
    role = case when p ? 'role' then (p->>'role')::public.staff_role else role end,
    permissions = case when p ? 'permissions' then array(select jsonb_array_elements_text(p->'permissions')) else permissions end,
    status = case when p ? 'status' then (p->>'status')::public.staff_status else status end,
    shift = case when p ? 'shift' then p->>'shift' else shift end,
    pay_type = case when p ? 'pay_type' then nullif(p->>'pay_type', '') else pay_type end,
    pay_amount_paise = case when p ? 'pay_amount_paise' then (p->>'pay_amount_paise')::int else pay_amount_paise end,
    pt_commission_pct = case when p ? 'pt_commission_pct' then (p->>'pt_commission_pct')::numeric else pt_commission_pct end,
    certifications = case when p ? 'certifications' then p->>'certifications' else certifications end,
    specialities = case when p ? 'specialities' then p->>'specialities' else specialities end,
    languages = case when p ? 'languages' then p->>'languages' else languages end,
    bio = case when p ? 'bio' then p->>'bio' else bio end,
    taking_clients = case when p ? 'taking_clients' then (p->>'taking_clients')::boolean else taking_clients end
  where id = t.id;
  if br is not null then
    delete from public.staff_branches where staff_id = t.id;
    insert into public.staff_branches (staff_id, branch_id) select t.id, b from unnest(br) b;
  end if;
  perform public.log_activity(t.gym_id, 'staff.updated', 'staff', t.id, jsonb_build_object('fields', (select jsonb_agg(k) from jsonb_object_keys(p) k)));
end $$;

-- Desk staff (owner, manager, front desk) with `members` in the member's branch.
create or replace function public.update_member(p_member uuid, p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; v_phone text; nb uuid;
begin
  select * into m from public.members where id = p_member for update;
  if m.id is null or not public.is_desk_staff(m.gym_id) or not public.has_perm_in_branch(m.branch_id, 'members') then perform public.forbid(); end if;
  if p ? 'branch_id' then
    nb := (p->>'branch_id')::uuid;
    if not exists (select 1 from public.branches b where b.id = nb and b.gym_id = m.gym_id) or not public.has_perm_in_branch(nb, 'members') then
      perform public.forbid();
    end if;
  end if;
  if p ? 'name' and length(trim(coalesce(p->>'name', ''))) < 2 then perform public.bad_input('name_required'); end if;
  if p ? 'phone' then
    v_phone := public.normalize_phone(p->>'phone');
    if v_phone is null then perform public.bad_input('phone_required'); end if;
    if exists (select 1 from public.members mm where mm.gym_id = m.gym_id and mm.phone = v_phone and mm.id <> m.id) then raise exception 'phone_exists'; end if;
  end if;
  update public.members set
    branch_id = coalesce(nb, branch_id),
    name = case when p ? 'name' then trim(p->>'name') else name end,
    phone = coalesce(v_phone, phone),
    email = case when p ? 'email' then nullif(trim(p->>'email'), '') else email end,
    gender = case when p ? 'gender' then nullif(p->>'gender', '') else gender end,
    dob = case when p ? 'dob' then nullif(p->>'dob', '')::date else dob end,
    height_cm = case when p ? 'height_cm' then nullif(p->>'height_cm', '')::numeric else height_cm end,
    weight_kg = case when p ? 'weight_kg' then nullif(p->>'weight_kg', '')::numeric else weight_kg end,
    goal = case when p ? 'goal' then p->>'goal' else goal end,
    level = case when p ? 'level' then p->>'level' else level end,
    health_notes = case when p ? 'health_notes' then array(select jsonb_array_elements_text(p->'health_notes')) else health_notes end,
    emergency_contact = case when p ? 'emergency_contact' then p->>'emergency_contact' else emergency_contact end,
    preferred_time = case when p ? 'preferred_time' then p->>'preferred_time' else preferred_time end,
    days_per_week = case when p ? 'days_per_week' then nullif(p->>'days_per_week', '')::int else days_per_week end,
    trainer_id = case when p ? 'trainer_id' then public.valid_trainer(m.gym_id, nullif(p->>'trainer_id', '')::uuid) else trainer_id end,
    on_leaderboard = case when p ? 'on_leaderboard' then (p->>'on_leaderboard')::boolean else on_leaderboard end,
    notes = case when p ? 'notes' then p->>'notes' else notes end,
    photo_path = case when p ? 'photo_path' then nullif(p->>'photo_path', '') else photo_path end
  where id = m.id;
  perform public.log_activity(m.gym_id, 'member.updated', 'member', m.id, jsonb_build_object('fields', (select jsonb_agg(k) from jsonb_object_keys(p) k)));
end $$;

create or replace function public.delete_member(p_member uuid, p_pin text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; pin_ok text;
begin
  select * into m from public.members where id = p_member;
  if m.id is null or not public.is_owner(m.gym_id) then perform public.forbid(); end if;
  pin_ok := public.check_owner_pin(m.gym_id, p_pin);
  if pin_ok <> 'ok' then return jsonb_build_object('error', pin_ok); end if;
  perform public.log_activity(m.gym_id, 'member.deleted', 'member', m.id, jsonb_build_object('member_no', m.member_no, 'name', m.name));
  delete from public.members where id = m.id;
  return jsonb_build_object('deleted', true);
end $$;
