begin;
select plan(12);

select is((select name from public.gyms where slug = 'irontemple'), 'Iron Temple Fitness', 'demo gym');
select is((select count(*)::int from public.branches b join public.gyms g on g.id = b.gym_id where g.slug = 'irontemple'), 3, 'three branches');
select is((select count(*)::int from public.plans), 7, 'seven plans');
select is((select count(*)::int from public.staff), 7, 'seven staff');
select ok((select count(*) from public.members) >= 300, '300+ members');
select ok(
  (select m.id from public.members m join public.member_codes c on c.member_id = m.id and c.revoked_at is null
   where m.member_no = 'IT-1001' and m.name = 'Aparna R.' and c.code_hash = extensions.crypt('418203', c.code_hash)) is not null,
  'Aparna R. IT-1001 has live code 418203 (bcrypt)');
select is(
  (select array_agg(distinct s.status order by s.status) from public.member_status_v s join public.members m on m.id = s.member_id
   where m.member_no in ('IT-1001','IT-1101','IT-1044','IT-1087','IT-1031','IT-0962','IT-1015','IT-1056','IT-1120','IT-1098')),
  array['active','expiring','fee_due','frozen','in_grace','inactive'], 'the 10 named members cover every status');
select ok((select count(*) from public.checkins) > 3000, '~60 days of check-ins');
select is((select count(*)::int from public.checkins c join public.gyms g on g.id = c.gym_id where extract(dow from c.day) = any(g.weekly_off)), 0, 'no check-ins on weekly off days');
select is((select count(distinct stage)::int from public.leads), 5, 'leads in all stages');
select ok((select count(*) from public.exercises where gym_id is null) >= 80, 'global exercise library');
select is((select count(*)::int from public.staff s join auth.users u on u.id = s.user_id where u.encrypted_password = extensions.crypt('GymPulse@2026', u.encrypted_password)), 7, 'demo staff password set');

select * from finish();
rollback;
