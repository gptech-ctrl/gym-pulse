-- §8.3 scheduled jobs. pg_cron runs in UTC; the times below are the IST times in the spec (IST = UTC+5:30).
-- Databases without pg_cron (local tests) skip this; scripts/run-job.sh runs a job by hand there.
do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron not available: scheduled jobs not installed';
    return;
  end if;
  create extension if not exists pg_cron;
  perform cron.schedule('gympulse-refresh-statuses', '40 18 * * *', 'select public.refresh_statuses()');      -- 00:10 IST
  perform cron.schedule('gympulse-birthdays', '30 2 * * *', 'select public.run_birthdays()');                -- 08:00 IST
  perform cron.schedule('gympulse-absence', '30 3 * * *', 'select public.run_absence_nudges()');             -- 09:00 IST
  perform cron.schedule('gympulse-announcements', '*/5 * * * *', 'select public.send_due_announcements()');  -- every 5 min
  perform cron.schedule('gympulse-review', '30 4 1 * *', 'select public.run_review_requests()');             -- 1st, 10:00 IST
end $$;
