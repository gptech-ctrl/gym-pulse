-- Phase 7 review fixes for push.
-- 1. push_subscriptions is written only through save_push_subscription (https only, one per user per app, app checks):
--    the RLS policy let signed-in users insert or update rows directly, which send-push would then POST to.
revoke insert, update on public.push_subscriptions from authenticated;

-- 2. A phone moving to a new person drops the previous person's queued pushes.
create or replace function public.save_push_subscription(p_app public.app_kind, p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null or not public.may_use_app(p_app) then perform public.forbid(); end if;
  -- https only; the local stand-in's own connections set app.allow_http_push to reach its fake push service.
  if (coalesce(p_endpoint, '') !~ '^https://' and not (current_setting('app.allow_http_push', true) = 'on' and p_endpoint ~ '^http://127\.0\.0\.1:[0-9]+/'))
     or length(p_endpoint) > 1000 or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = ''
     or length(p_p256dh) > 200 or length(p_auth) > 100 then
    perform public.bad_input('bad_subscription');
  end if;
  -- One subscription per user per app: a new one replaces the old. The same endpoint signed in by someone else
  -- (shared phone) moves to them, so the previous person stops getting pushes on it.
  delete from public.push_subscriptions where user_id = uid and app = p_app and endpoint <> p_endpoint;
  -- A phone moving to someone else must not deliver the previous person's waiting pushes to them.
  delete from public.push_queue where subscription_id in (select ps.id from public.push_subscriptions ps where ps.endpoint = p_endpoint and ps.user_id <> uid);
  insert into public.push_subscriptions (user_id, app, endpoint, p256dh, auth) values (uid, p_app, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, app = excluded.app, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
end $$;

-- 3. send-push functions check the caller themselves (the service role, or the database owner with no request),
--    not only the EXECUTE grant.
create or replace function public.require_service() returns void
language plpgsql stable set search_path = '' as $$
declare claims text := nullif(current_setting('request.jwt.claims', true), '');
begin
  if coalesce(claims::jsonb->>'role', '') = 'service_role' then return; end if;
  if claims is null and session_user = 'postgres' and current_setting('role') = 'none' then return; end if; -- pg_cron / psql
  perform public.forbid();
end $$;

-- 4. Push text is the title only. Bodies can hold free text (approval notes, replies, plan names) that may be
--    about someone's health (§10.7, §18); the inbox shows the full message.
create or replace function public.push_claim(p_limit int default 100)
returns table (id bigint, endpoint text, p256dh text, auth text, title text, body text, link text, tag text, unread int)
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.require_service();
  return query
  with due as (
    select q.id from public.push_queue q where q.next_at <= now() order by q.id
    limit least(greatest(coalesce(p_limit, 100), 1), 500) for update skip locked
  ), leased as (
    update public.push_queue q set next_at = now() + interval '2 minutes' from due where q.id = due.id returning q.id, q.subscription_id, q.notification_id
  )
  select l.id, ps.endpoint, ps.p256dh, ps.auth, left(n.title, 200), null::text, n.link, n.category,
         (select count(*)::int from public.notifications u where u.user_id = n.user_id and u.app = n.app and u.read_at is null)
  from leased l join public.push_subscriptions ps on ps.id = l.subscription_id join public.notifications n on n.id = l.notification_id
  order by l.id;
end $$;
