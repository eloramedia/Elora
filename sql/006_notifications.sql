-- Alerts for each person, chosen by their role. Only adds. Run after 005_clients_and_events.sql.
begin;

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  title      text not null,
  body       text not null,
  link       text check (link like '/%'),
  -- When set, the person must still have one of these roles to read it.
  roles      public.app_role[],
  created_at timestamptz not null default now(),
  read_at    timestamptz,
  pushed_at  timestamptz
);
create index on public.notifications (user_id, created_at desc);
create index on public.notifications (created_at) where pushed_at is null;

-- The phones and computers that asked for alerts. One line per browser.
create table public.push_devices (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  endpoint   text not null unique check (endpoint ~ '^https://' and length(endpoint) < 2000),
  p256dh     text not null check (length(p256dh) < 200),
  auth       text not null check (length(auth) < 100),
  created_at timestamptz not null default now()
);
create index on public.push_devices (user_id);

alter table public.notifications enable row level security;
alter table public.push_devices  enable row level security;
revoke all on public.notifications, public.push_devices from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select, delete on public.push_devices to authenticated;
grant select, insert, update, delete on public.notifications, public.push_devices to service_role;

create policy "notifications: read own" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()) and (select public.my_role()) is not null
    and (roles is null or (select public.my_role()) = any (roles)));
create policy "notifications: mark own as read" on public.notifications for update to authenticated
  using (user_id = (select auth.uid()) and (select public.my_role()) is not null)
  with check (user_id = (select auth.uid()));
create policy "push devices: read own" on public.push_devices for select to authenticated
  using (user_id = (select auth.uid()));
create policy "push devices: remove own" on public.push_devices for delete to authenticated
  using (user_id = (select auth.uid()));

-- A shared browser belongs to whoever turned alerts on last.
create function public.save_push_device(endpoint text, p256dh text, auth text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is null then raise exception 'You do not have access'; end if;
  insert into public.push_devices as d (user_id, endpoint, p256dh, auth)
  values (auth.uid(), save_push_device.endpoint, save_push_device.p256dh, save_push_device.auth)
  on conflict on constraint push_devices_endpoint_key do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
end $$;

-- "Grace Church, Youth Conference", the same way the app writes it.
create function public.event_label(event uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case when c.name is null or position(lower(c.name) in lower(e.title)) > 0
              then e.title else c.name || ', ' || e.title end
    from public.events e left join public.clients c on c.id = e.client_id
   where e.id = event
$$;

-- Tells every active admin and finance person, except the one who did it and anyone told already.
create function public.tell_managers(title text, body text, link text, except_users uuid[])
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, title, body, link, roles)
  select p.id, tell_managers.title, tell_managers.body, tell_managers.link, array['admin','finance']::public.app_role[]
    from public.profiles p
   where p.active and p.role in ('admin', 'finance') and p.id <> all (array_remove(except_users, null))
$$;

create function public.notify_job()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actor  uuid := auth.uid();
  worker public.profiles;
  given  boolean := tg_op = 'INSERT';
  paid   boolean := false;
  job    text;
begin
  if tg_op = 'UPDATE' then
    given := new.team_member_id is distinct from old.team_member_id;
    paid  := new.pay_status = 'paid' and old.pay_status <> 'paid';
  end if;
  if not (given or paid) then return null; end if;

  select * into worker from public.profiles where id = new.team_member_id;
  job := initcap(new.job_role::text) || ' at ' || public.event_label(new.event_id)
         || ', ' || to_char(new.date_done, 'FMDD Mon YYYY');

  if worker.active and worker.id is distinct from actor then
    insert into public.notifications (user_id, title, body, link)
    values (worker.id,
      case when not given then 'You have been paid'
           when new.pay_status::text = 'voluntary' then 'New voluntary job for you'
           else 'New job for you' end,
      job, '/team');
  end if;
  if given then
    perform public.tell_managers(
      'New job: ' || coalesce(nullif(btrim(worker.full_name), ''), worker.email, 'Team member'),
      job, '/events/' || new.event_id, array[actor, worker.id]);
  end if;
  return null;
exception when others then
  -- An alert that fails must never stop the entry from being saved.
  raise warning 'notify_job: %', sqlerrm;
  return null;
end $$;
create trigger assignments_notify after insert or update on public.assignments
  for each row execute function public.notify_job();

create function public.notify_payment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.tell_managers(
    'Client payment received',
    (select currency_symbol from public.settings) || to_char(new.amount, 'FM999,999,999,990.00')
      || ' for ' || public.event_label(new.event_id),
    '/events/' || new.event_id, array[auth.uid()]);
  return null;
exception when others then
  raise warning 'notify_payment: %', sqlerrm;
  return null;
end $$;
create trigger client_payments_notify after insert on public.client_payments
  for each row execute function public.notify_payment();

-- Once a day: plans that renew in three days. Also clears alerts older than 90 days.
create function public.daily_notifications()
returns void language plpgsql security definer set search_path = '' as $$
declare
  due date := (now() at time zone 'Africa/Lagos')::date + 3;
  plan record;
begin
  for plan in select tool_name from public.subscriptions where status = 'active' and renewal_date = due loop
    perform public.tell_managers('Subscription due in 3 days',
      plan.tool_name || ' renews on ' || to_char(due, 'FMDD Mon YYYY'), '/entries/subscriptions', array[]::uuid[]);
  end loop;
  delete from public.notifications where created_at < now() - interval '90 days';
end $$;

-- "Send me a test" in the app. At most one every five seconds.
create function public.send_test_notification()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is null then raise exception 'You do not have access'; end if;
  if exists (select 1 from public.notifications
              where user_id = auth.uid() and title = 'Test alert' and created_at > now() - interval '5 seconds') then
    raise exception 'Wait a few seconds, then try again';
  end if;
  insert into public.notifications (user_id, title, body, link)
  values (auth.uid(), 'Test alert', 'Alerts are working on this device.', '/notifications');
end $$;

revoke execute on function public.save_push_device(text, text, text), public.event_label(uuid),
  public.tell_managers(text, text, text, uuid[]), public.notify_job(), public.notify_payment(),
  public.daily_notifications(), public.send_test_notification() from public, anon, authenticated;
grant execute on function public.save_push_device(text, text, text), public.send_test_notification() to authenticated;

commit;
