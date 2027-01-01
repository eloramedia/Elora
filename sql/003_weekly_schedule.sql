-- Calls the weekly-report function every Monday at 8 AM in Lagos (7 AM UTC).
-- It calls three more times, an hour apart, in case the first try fails. People who
-- already have the report are skipped. Needs Supabase, so it does not run on plain Postgres.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- A random password that only the database and the function know. Nobody ever sees or types it.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'weekly_report_key');

create function public.weekly_report_key_matches(key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'weekly_report_key' and decrypted_secret = key)
$$;
revoke execute on function public.weekly_report_key_matches(text) from public, anon, authenticated;
grant execute on function public.weekly_report_key_matches(text) to service_role;

select cron.schedule('weekly-report', '0 7-10 * * 1', $$
  select net.http_post(
    url := 'https://gvvvgzpppftlkhqybsno.supabase.co/functions/v1/weekly-report',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-report-key', (select decrypted_secret from vault.decrypted_secrets where name = 'weekly_report_key')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  )
$$);
