-- Sends new alerts to phones and computers, through the send-push function.
-- Run after 006_notifications.sql and after send-push is deployed. Needs Supabase, like 003.

-- A random password that only the database and the function know.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'push_key');

create function public.push_key_matches(key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'push_key' and decrypted_secret = key)
$$;

-- The function makes its own pair of signing keys on its first run and keeps them here, encrypted.
create function public.read_push_keys()
returns table (public_key text, private_key text) language sql stable security definer set search_path = '' as $$
  select a.decrypted_secret, b.decrypted_secret
    from vault.decrypted_secrets a, vault.decrypted_secrets b
   where a.name = 'push_public_key' and b.name = 'push_private_key'
$$;
create function public.store_push_keys(public_key text, private_key text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('elora_push_keys'));
  if exists (select 1 from vault.secrets where name = 'push_private_key') then return; end if;
  perform vault.create_secret(store_push_keys.public_key, 'push_public_key');
  perform vault.create_secret(store_push_keys.private_key, 'push_private_key');
end $$;

-- The public half, which browsers need to ask for alerts. It is not a secret.
create function public.push_public_key()
returns text language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'push_public_key' and public.my_role() is not null
$$;

create function public.call_send_push()
returns void language sql security definer set search_path = '' as $$
  select net.http_post(
    url := 'https://gvvvgzpppftlkhqybsno.supabase.co/functions/v1/send-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-push-key', (select decrypted_secret from vault.decrypted_secrets where name = 'push_key')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
$$;

create function public.push_new_notifications()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.call_send_push();
  return null;
exception when others then
  raise warning 'push_new_notifications: %', sqlerrm;
  return null;
end $$;
create trigger notifications_push after insert on public.notifications
  for each statement execute function public.push_new_notifications();

revoke execute on function public.push_key_matches(text), public.read_push_keys(), public.store_push_keys(text, text),
  public.push_public_key(), public.call_send_push(), public.push_new_notifications() from public, anon, authenticated;
grant execute on function public.push_key_matches(text), public.read_push_keys(), public.store_push_keys(text, text)
  to service_role;
grant execute on function public.push_public_key() to authenticated;

-- 8 AM in Lagos
select cron.schedule('daily-notifications', '0 7 * * *', 'select public.daily_notifications()');
-- The function makes its keys now, so the app can ask for alerts straight away.
select public.call_send_push();
