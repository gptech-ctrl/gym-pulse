-- Speed: long lists come back in bounded pages.

-- Leads board: every open enquiry, but only the latest 30 in each closed column (Joined, Lost), with a count of
-- the older ones left out. Those columns only grow, and a busy gym's board would otherwise load years of them.
create or replace function public.portal_leads(p_branch uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; sc uuid[];
begin
  s := public.require_perm('leads');
  sc := public.portal_scope(p_branch);
  return (
    with vis as (
      select l.*, row_number() over (partition by l.stage order by l.created_at desc, l.id) as n
      from public.leads l where l.gym_id = s.gym_id and (l.branch_id is null or l.branch_id = any(sc))
    ), shown as (
      select * from vis where stage not in ('joined', 'lost') or n <= 30
    )
    select jsonb_build_object(
      'rows', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'phone', l.phone, 'source', l.source, 'goal', l.goal,
          'gender', l.gender, 'age_band', l.age_band, 'preferred_time', l.preferred_time, 'pt_interest', l.pt_interest, 'temperature', l.temperature,
          'stage', l.stage, 'lost_reason', l.lost_reason, 'follow_up_on', l.follow_up_on, 'assigned_to', l.assigned_to,
          'assigned_name', (select x.name from public.staff x where x.id = l.assigned_to), 'member_id', l.member_id,
          'member_no', (select m.member_no from public.members m where m.id = l.member_id), 'notes', l.notes, 'branch_id', l.branch_id,
          'created_at', l.created_at) order by l.created_at desc) from shown l), '[]'),
      'older', jsonb_build_object(
        'joined', (select count(*) from vis where stage = 'joined' and n > 30),
        'lost', (select count(*) from vis where stage = 'lost' and n > 30)),
      'staff', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by x.name) from public.staff x
        where x.gym_id = s.gym_id and x.status = 'active' and x.role in ('owner','manager','front_desk','trainer')), '[]')));
end $$;

-- Activity log: 20 entries to a page (was 50).
CREATE OR REPLACE FUNCTION public.portal_activity(p_q text DEFAULT NULL::text, p_action text DEFAULT NULL::text, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.staff; owner boolean; tz text; q text := nullif(trim(coalesce(p_q, '')), ''); rows jsonb;
begin
  s := public.require_perm('reports');
  owner := public.is_owner(s.gym_id);
  select g.timezone into tz from public.gyms g where g.id = s.gym_id;
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'at', a.at, 'actor', coalesce(a.actor_label, 'System'), 'action', a.action, 'entity', a.entity, 'details', a.details) order by a.at desc, a.id desc), '[]')
  into rows from (
    select * from public.activity_log a0
    where a0.gym_id = s.gym_id
      and (p_action is null or a0.action = p_action)
      and (p_from is null or (a0.at at time zone tz)::date >= p_from) and (p_to is null or (a0.at at time zone tz)::date <= p_to)
      and (q is null or a0.actor_label ilike '%' || q || '%' or a0.action ilike '%' || q || '%' or a0.details::text ilike '%' || q || '%')
      and (owner or a0.actor_user = s.user_id or a0.branch_id = any(public.my_branch_ids()))
    order by a0.at desc, a0.id desc offset greatest(coalesce(p_offset, 0), 0) limit 21) a;
  return jsonb_build_object('rows', (select coalesce(jsonb_agg(x), '[]') from (select x from jsonb_array_elements(rows) with ordinality t(x, i) where i <= 20) y),
    'more', jsonb_array_length(rows) > 20,
    'actions', coalesce((select jsonb_agg(x.action order by x.action) from (select distinct a.action from public.activity_log a where a.gym_id = s.gym_id
      and (owner or a.actor_user = s.user_id or a.branch_id = any(public.my_branch_ids()))) x), '[]'));
end $function$

;
