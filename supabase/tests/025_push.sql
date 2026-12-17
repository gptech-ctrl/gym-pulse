-- Phase 7 push queue: subscribe rules, category switches, claim/result for the send-push function.
begin;
select plan(20);

create function pg_temp.queued(no text) returns bigint language sql security definer as $$
  select count(*) from push_queue q join push_subscriptions s on s.id = q.subscription_id where s.user_id = tests.member_uid(no) $$;
grant execute on function pg_temp.queued(text) to authenticated, service_role;

-- ---------- Subscribing ----------
select tests.as_user(tests.member_uid('IT-1001'));
select lives_ok($$ select public.save_push_subscription('member', 'https://push.example/aparna-1', 'p256dh-key', 'auth-key') $$, 'a member subscribes the member app');
select throws_ok($$ select public.save_push_subscription('admin', 'https://push.example/aparna-2', 'k', 'a') $$, '42501', null, 'a member cannot subscribe the portal');
select throws_ok($$ select public.save_push_subscription('member', 'http://push.example/x', 'k', 'a') $$, '22023', 'bad_subscription', 'endpoint must be https');
select is((select count(*) from push_subscriptions), 1::bigint, 'she sees her own subscription only');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Reshma K.'));
select lives_ok($$ select public.save_push_subscription('admin', 'https://push.example/reshma', 'k', 'a') $$, 'front desk subscribes the portal');
select throws_ok($$ select public.save_push_subscription('trainer', 'https://push.example/reshma-t', 'k', 'a') $$, '42501', null, 'front desk has no trainer app');

-- ---------- Queueing follows the inbox, minus switched-off categories ----------
select tests.reset_role();
select public.notify(tests.member_uid('IT-1001'), (select gym_id from members where member_no = 'IT-1001'), 'member', 'fees', 'Payment received', 'Thanks!', '/m/membership/');
select is(pg_temp.queued('IT-1001'), 1::bigint, 'a notification queues one push per subscription');
update members set notify = notify || '{"fees": false}' where member_no = 'IT-1001';
select public.notify(tests.member_uid('IT-1001'), (select gym_id from members where member_no = 'IT-1001'), 'member', 'fees', 'Your plan ends in 7 days', null, '/m/membership/');
select is(pg_temp.queued('IT-1001'), 1::bigint, 'switched-off category: no push');
select is((select count(*) from notifications where user_id = tests.member_uid('IT-1001') and title = 'Your plan ends in 7 days'), 1::bigint, '... but the inbox still has it');

-- ---------- Claim / result (service role only) ----------
select tests.as_user(tests.member_uid('IT-1001'));
select throws_ok($$ select * from public.push_claim(10) $$, '42501', null, 'members cannot claim pushes');
select tests.reset_role();
select tests.as_service();
create temp table c on commit drop as select * from public.push_claim(10);
select is((select title || '|' || link from c where endpoint = 'https://push.example/aparna-1'), 'Payment received|/m/membership/', 'claim returns what to show and where to open');
select is((select count(*) from public.push_claim(10)), 0::bigint, 'claimed rows are leased, not handed out twice');
select lives_ok($$ select public.push_result(array[]::bigint[], array(select id from c), array[]::bigint[]) $$, 'report a gone endpoint');
select tests.reset_role();
select is((select count(*) from push_subscriptions where endpoint = 'https://push.example/aparna-1'), 0::bigint, 'gone endpoint: subscription deleted');

-- ---------- Retries stop after 5 ----------
select public.notify(tests.staff_uid('Reshma K.'), (select gym_id from staff where name = 'Reshma K.'), 'admin', 'codes', 'App code request', null, '/admin/members/');
select tests.as_service();
do $$ declare i int; ids bigint[]; begin
  for i in 1..5 loop
    update push_queue set next_at = now() - interval '1 second';
    ids := array(select id from public.push_claim(10));
    perform public.push_result(array[]::bigint[], array[]::bigint[], ids);
  end loop;
end $$;
select tests.reset_role();
select is((select count(*) from push_queue), 0::bigint, 'a push that keeps failing is dropped after 5 tries');

-- ---------- Same device, new person ----------
select tests.as_user(tests.member_uid('IT-1015'));
select lives_ok($$ select public.save_push_subscription('member', 'https://push.example/reshma', 'k2', 'a2') $$, 'an endpoint saved again moves to the new person');

-- ---------- Review fixes ----------
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select throws_ok($$ insert into push_subscriptions (user_id, app, endpoint, p256dh, auth) values (auth.uid(), 'member', 'http://10.0.0.1/x', 'k', 'a') $$,
                 '42501', null, 'subscriptions are written only through save_push_subscription');
select public.save_push_subscription('member', 'https://push.example/shared-phone', 'k', 'a');
select tests.reset_role();
select public.notify(tests.member_uid('IT-1001'), (select gym_id from members where member_no = 'IT-1001'), 'member', 'gym', 'Aparna only', null, '/m/');
select tests.as_user(tests.member_uid('IT-1056'));
select public.save_push_subscription('member', 'https://push.example/shared-phone', 'k3', 'a3');
select tests.reset_role();
select is((select count(*) from push_queue q join push_subscriptions s on s.id = q.subscription_id where s.endpoint = 'https://push.example/shared-phone'), 0::bigint,
          'a phone that moves to someone else drops the previous person''s waiting pushes');
grant execute on function public.push_claim(int) to authenticated;
select tests.as_user(tests.member_uid('IT-1056'));
select throws_ok($$ select * from public.push_claim(10) $$, '42501', null, 'push_claim checks the caller itself, not only the grant');
select tests.reset_role();
revoke execute on function public.push_claim(int) from authenticated;
select public.notify(tests.member_uid('IT-1056'), (select gym_id from members where member_no = 'IT-1056'), 'member', 'approvals', 'Freeze approved', 'Get well after the knee surgery', null);
select tests.as_service();
select is((select count(*) from public.push_claim(10) c where c.body is not null), 0::bigint, 'push text never carries the message body (it may hold health details)');
select tests.reset_role();

select * from finish();
rollback;
