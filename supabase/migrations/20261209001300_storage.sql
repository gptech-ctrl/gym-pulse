-- §7.12 Storage buckets. Paths start with the gym id; policies mirror table RLS.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('branding', 'branding', true, 5242880, array['image/png','image/jpeg','image/webp','image/svg+xml']),
  ('members', 'members', false, 5242880, array['image/jpeg','image/png','image/webp']),
  ('checklists', 'checklists', false, 5242880, array['image/jpeg','image/png','image/webp']),
  ('receipts', 'receipts', false, 10485760, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;

create or replace function public.path_gym(name text) returns uuid
language sql immutable set search_path = '' as $$
  select case when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$' then (storage.foldername(name))[1]::uuid end
$$;
create or replace function public.path_member(name text) returns uuid
language sql immutable set search_path = '' as $$
  select case when (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$' then (storage.foldername(name))[2]::uuid end
$$;

-- branding/{gym_id}/…: public read (bucket is public); write by settings permission.
create policy branding_write on storage.objects for all to authenticated
  using (bucket_id = 'branding' and public.has_perm(public.path_gym(name), 'settings'))
  with check (bucket_id = 'branding' and public.has_perm(public.path_gym(name), 'settings'));

-- members/{gym_id}/{member_id}/…: the member, staff who can see that member.
create policy members_files_read on storage.objects for select to authenticated
  using (bucket_id = 'members' and (public.path_member(name) = public.my_member_id() or public.can_see_member(public.path_member(name))));
create policy members_files_write on storage.objects for insert to authenticated
  with check (bucket_id = 'members' and public.path_gym(name) in (select public.my_gym_ids())
              and (public.path_member(name) = public.my_member_id() or public.can_see_member(public.path_member(name))));

-- checklists/{gym_id}/{yyyy-mm-dd}/{task_id}.jpg: any active staff of the gym.
create policy checklist_files on storage.objects for all to authenticated
  using (bucket_id = 'checklists' and public.is_staff(public.path_gym(name)))
  with check (bucket_id = 'checklists' and public.is_staff(public.path_gym(name)));

-- receipts/{gym_id}/…: expenses permission.
create policy receipt_files on storage.objects for all to authenticated
  using (bucket_id = 'receipts' and public.has_perm(public.path_gym(name), 'expenses'))
  with check (bucket_id = 'receipts' and public.has_perm(public.path_gym(name), 'expenses'));
