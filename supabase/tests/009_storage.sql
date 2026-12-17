begin;
select plan(5);
select is((select public from storage.buckets where id = 'branding'), true, 'branding bucket is public');
select is((select count(*)::int from storage.buckets where id in ('members','checklists','receipts') and not public), 3, 'private buckets');

insert into storage.objects (bucket_id, name) values
  ('members', '10000000-0000-0000-0000-000000000001/' || tests.member_id('IT-1001') || '/photo.jpg'),
  ('members', '10000000-0000-0000-0000-000000000001/' || tests.member_id('IT-1101') || '/photo.jpg');

select tests.as_user(tests.member_uid('IT-1001'));
select is((select count(*)::int from storage.objects where bucket_id = 'members'), 1, 'member sees only their own folder');
select tests.reset_role();

select tests.as_user(tests.staff_uid('Divya Nair'));
select is((select count(*)::int from storage.objects where bucket_id = 'members' and name like '%' || tests.member_id('IT-1101') || '%'), 1, 'branch staff with members perm see their branch member photos');
select tests.reset_role();

select tests.as_user(tests.staff_uid('Manoj'));
select is((select count(*)::int from storage.objects where bucket_id = 'members'), 0, 'housekeeping sees no member photos');
select tests.reset_role();
select * from finish();
rollback;
