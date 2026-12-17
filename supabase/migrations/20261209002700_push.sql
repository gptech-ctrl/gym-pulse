-- §10.7 Web Push. Every notifications row is the inbox; this queues a push per subscription of that user and app,
-- unless the user switched the category off (members.notify / staff.notify, key = category, missing key = on).
-- The send-push Edge Function claims the queue (service role), sends, and reports back.

-- ======================================================================= Subscribing
-- Which apps the signed-in user may have: member app for members; portal for owner/manager/front desk;
-- trainer app for trainers, housekeeping and owners (an owner may install both).
create or replace function public.may_use_app(p_app public.app_kind) returns boolean
language sql stable security definer set search_path = '' as $$
  select case p_app
    when 'member' then exists (select 1 from public.members m where m.user_id = (select auth.uid()))
    when 'admin' then exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.status = 'active' and s.role in ('owner', 'manager', 'front_desk'))
    else exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.status = 'active' and s.role in ('owner', 'trainer', 'housekeeping'))
  end
$$;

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
  insert into public.push_subscriptions (user_id, app, endpoint, p256dh, auth) values (uid, p_app, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, app = excluded.app, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
end $$;

create or replace function public.delete_push_subscription(p_endpoint text) returns void
language sql volatile security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = (select auth.uid())
$$;

-- ======================================================================= Queue
create table public.push_queue (
  id bigint generated always as identity primary key,
  subscription_id uuid not null references public.push_subscriptions on delete cascade,
  notification_id uuid not null references public.notifications on delete cascade,
  attempts int not null default 0,
  next_at timestamptz not null default now()
);
create index on public.push_queue (next_at);
create index on public.push_queue (subscription_id);
create index on public.push_queue (notification_id);
alter table public.push_queue enable row level security; -- send-push only; no policies

create or replace function public.push_wanted(p_user uuid, p_gym uuid, p_app public.app_kind, p_category text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    case when p_app = 'member' then (select m.notify from public.members m where m.user_id = p_user and m.gym_id = p_gym limit 1)
         else (select s.notify from public.staff s where s.user_id = p_user and s.gym_id = p_gym limit 1) end
  )->>p_category, 'true') <> 'false'
$$;

create or replace function public.notifications_push() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.push_wanted(new.user_id, new.gym_id, new.app, new.category) then
    insert into public.push_queue (subscription_id, notification_id)
    select ps.id, new.id from public.push_subscriptions ps where ps.user_id = new.user_id and ps.app = new.app;
  end if;
  return new;
end $$;
create trigger notifications_push after insert on public.notifications for each row execute function public.notifications_push();

-- ======================================================================= send-push API (service role only)
create or replace function public.require_service() returns void
language plpgsql stable set search_path = '' as $$
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role' and current_user not in ('postgres', 'service_role') then
    perform public.forbid();
  end if;
end $$;

-- Due pushes, leased for 2 minutes so a crashed run is retried and two runs never send the same push.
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
  select l.id, ps.endpoint, ps.p256dh, ps.auth, n.title, n.body, n.link, n.category,
         (select count(*)::int from public.notifications u where u.user_id = n.user_id and u.app = n.app and u.read_at is null)
  from leased l join public.push_subscriptions ps on ps.id = l.subscription_id join public.notifications n on n.id = l.notification_id
  order by l.id;
end $$;

-- sent: delivered → done. gone: the browser dropped the subscription (404/410) → delete it.
-- retry: try again after 1, 5, 15, 60 minutes; a fifth failure drops the push.
create or replace function public.push_result(p_sent bigint[], p_gone bigint[], p_retry bigint[]) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.require_service();
  delete from public.push_queue where id = any(coalesce(p_sent, '{}'));
  delete from public.push_subscriptions where id in (select q.subscription_id from public.push_queue q where q.id = any(coalesce(p_gone, '{}')));
  delete from public.push_queue where id = any(coalesce(p_retry, '{}')) and attempts >= 4;
  update public.push_queue set attempts = attempts + 1,
    next_at = now() + (array[1, 5, 15, 60])[attempts + 1] * interval '1 minute'
  where id = any(coalesce(p_retry, '{}'));
end $$;

-- ======================================================================= Schedule
-- Hosted: pg_cron + pg_net call send-push every 15 seconds with the URL and service key kept in Vault
-- (docs/DEPLOY.md: vault.create_secret('<url>', 'send_push_url'), vault.create_secret('<key>', 'service_role_key')).
do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') or not exists (select from pg_available_extensions where name = 'pg_net') then
    raise notice 'pg_cron/pg_net not available: push delivery not scheduled';
    return;
  end if;
  create extension if not exists pg_cron;
  create extension if not exists pg_net;
  perform cron.schedule('gympulse-send-push', '15 seconds', $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'send_push_url'),
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')),
      body := '{}'::jsonb)
    where exists (select 1 from public.push_queue where next_at <= now())
      and exists (select 1 from vault.decrypted_secrets where name = 'send_push_url')
  $job$);
end $$;
