-- Phase 9: branch codes and staff IDs reach the screens through the read RPCs.
begin;
select plan(6);

select tests.as_user(tests.staff_uid('Anand'));
select ok((select bool_and(b ? 'code') from jsonb_array_elements(public.portal_branches()->'branches') b), 'portal_branches carries each branch code');
select is((select r->>'staff_no' from jsonb_array_elements(public.portal_staff()->'rows') r where r->>'name' = 'Neethu S.'),
  (select staff_no from staff where name = 'Neethu S.'), 'portal_staff carries the trainer ID');
select ok((select r->>'home_branch_id' from jsonb_array_elements(public.portal_staff()->'rows') r where r->>'name' = 'Neethu S.') is not null, 'and the home branch');
select is((select r->>'staff_no' from jsonb_array_elements(public.report_trainers(null, current_date - 30, current_date)->'rows') r where r->>'trainer' = 'Neethu S.'),
  (select staff_no from staff where name = 'Neethu S.'), 'the trainers report has an ID column');

select tests.as_user(tests.staff_uid('Neethu S.'));
select is(public.trainer_profile()->>'staff_no', (select staff_no from staff where name = 'Neethu S.'), 'the trainer sees their own ID');

select tests.reset_role();
update members set trainer_id = (select id from staff where name = 'Neethu S.') where member_no = 'IT-1101';
select tests.as_user(tests.member_uid('IT-1101'));
select is(public.member_profile()->'trainer'->>'staff_no', 'KDV-T-002', 'the member sees their trainer''s ID');

select * from finish();
rollback;
