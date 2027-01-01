-- Recently deleted, full backup, follow-up reminders and unpaid balance reminders. Only adds.
-- Run after 011_super_admin.sql, and after the clear-receipts function is deployed.
begin;

-- ---------- 1. Recently deleted: everything that is deleted waits here for 30 days ----------
create table public.deleted_entries (
  id         uuid primary key default gen_random_uuid(),
  table_name text not null,
  row_id     uuid not null,
  data       jsonb not null,
  -- What was deleted together with it: a video's metrics, a person's contact history.
  children   jsonb not null default '[]',
  -- What pointed at it and stays: {"expenses": ["id", …]}. Linked again when it comes back.
  links      jsonb not null default '{}',
  owner      uuid,
  deleted_by uuid,
  deleted_at timestamptz not null default now()
);
create index on public.deleted_entries (deleted_at);
create index on public.deleted_entries (row_id);

-- Receipt files whose entry is gone for good. The clear-receipts function deletes the files.
create table public.old_receipts (path text primary key);

-- The same people who may delete an entry may see it here and bring it back.
create function public.can_restore(table_name text, owner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(case
    when table_name in ('events', 'clients', 'assignments', 'client_payments') then public.has_role('admin', 'finance')
    when table_name in ('expenses', 'purchases', 'logistics', 'subscriptions') then
      public.has_role('admin', 'finance') or (public.has_role('member') and owner = auth.uid())
    when table_name in ('records', 'video_metrics') then
      public.has_role('admin') or (public.has_role('finance', 'member') and owner = auth.uid())
    when table_name = 'people' then public.has_role('admin')
    when table_name = 'people_contacts' then
      public.has_role('admin') or (public.sees_people() and owner = auth.uid())
  end, false)
$$;

alter table public.deleted_entries enable row level security;
alter table public.old_receipts    enable row level security;
revoke all on public.deleted_entries, public.old_receipts from anon, authenticated;
grant select on public.deleted_entries to authenticated;
grant select, insert, update, delete on public.deleted_entries, public.old_receipts to service_role;
create policy "deleted entries: read what you may restore" on public.deleted_entries for select to authenticated
  using (deleted_at > now() - interval '30 days' and public.can_restore(table_name, owner));

create function public.keep_deleted()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  kids  jsonb := '[]';
  tied  jsonb := '{}';
  ids   jsonb;
  child text;
begin
  -- Deleted along with something else, which keeps a copy of it.
  if pg_trigger_depth() > 1 then return old; end if;
  if tg_table_name = 'events' then
    foreach child in array array['expenses', 'purchases', 'logistics', 'records'] loop
      execute format('select jsonb_agg(id) from public.%I where event_id = $1', child) into ids using old.id;
      if ids is not null then tied := tied || jsonb_build_object(child, ids); end if;
    end loop;
    select jsonb_agg(id) into ids from public.people where old.id = any (event_ids);
    if ids is not null then tied := tied || jsonb_build_object('people', ids); end if;
  elsif tg_table_name = 'clients' then
    select jsonb_agg(id) into ids from public.events where client_id = old.id;
    if ids is not null then tied := jsonb_build_object('events', ids); end if;
  elsif tg_table_name = 'records' then
    select jsonb_agg(id) into ids from public.assignments where record_id = old.id;
    if ids is not null then tied := jsonb_build_object('assignments', ids); end if;
    select coalesce(jsonb_agg(to_jsonb(m)), '[]') into kids from public.video_metrics m where record_id = old.id;
  elsif tg_table_name = 'people' then
    select coalesce(jsonb_agg(to_jsonb(c)), '[]') into kids from public.people_contacts c where person_id = old.id;
  end if;
  insert into public.deleted_entries (table_name, row_id, data, children, links, owner, deleted_by)
  values (tg_table_name, old.id, to_jsonb(old), kids, tied, old.created_by, auth.uid());
  return old;
end $$;

-- "elora.restored" holds the entry that is coming back. Only restore_deleted sets it, for one step at a time.
-- This runs after the stamps, and gives the entry its first "added by" and "added on" again.
create function public.keep_first_stamp()
returns trigger language plpgsql set search_path = '' as $$
declare was jsonb := nullif(current_setting('elora.restored', true), '')::jsonb;
begin
  if was ->> 'id' = new.id::text then
    new.created_by := (was ->> 'created_by')::uuid;
    new.created_at := (was ->> 'created_at')::timestamptz;
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['clients', 'events', 'records', 'video_metrics', 'expenses', 'purchases', 'logistics',
                           'subscriptions', 'assignments', 'client_payments', 'people', 'people_contacts'] loop
    execute format('create trigger %I before delete on public.%I for each row execute function public.keep_deleted()',
      t || '_keep_deleted', t);
    if t <> 'people_contacts' then
      execute format('create trigger %I before insert on public.%I for each row execute function public.keep_first_stamp()',
        t || '_zz_first_stamp', t);
    end if;
  end loop;
end $$;

-- Coming back is not news: nobody is told about the job or payment a second time.
create function public.no_alert_when_restoring()
returns trigger language plpgsql set search_path = '' as $$
begin
  return case when coalesce(current_setting('elora.restored', true), '') = '' then new end;
end $$;
create trigger notifications_not_when_restoring before insert on public.notifications
  for each row execute function public.no_alert_when_restoring();

-- The activity log says "restored" instead of "created".
alter table public.activity_log drop constraint activity_log_action_check;
alter table public.activity_log add constraint activity_log_action_check
  check (action in ('created', 'updated', 'deleted', 'restored'));
create function public.log_as_restored()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.action = 'created' and coalesce(current_setting('elora.restored', true), '') <> '' then
    new.action := 'restored';
  end if;
  return new;
end $$;
create trigger activity_log_restored before insert on public.activity_log
  for each row execute function public.log_as_restored();

create function public.restore_deleted(entry uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  kept  public.deleted_entries;
  was   jsonb;
  child jsonb;
  link  record;
begin
  select * into kept from public.deleted_entries
   where id = entry and deleted_at > now() - interval '30 days' for update;
  if not found or not public.can_restore(kept.table_name, kept.owner) then
    raise exception 'This is not in Recently deleted any more';
  end if;
  delete from public.deleted_entries where id = entry;
  was := kept.data;

  -- What it belonged to can be gone by now. Needed: bring that back first. Not needed: link it when that comes back.
  for link in
    select * from (values
      ('event_id',  'events',  kept.table_name in ('assignments', 'client_payments'), 'event'),
      ('client_id', 'clients', false,                                                 'client'),
      ('record_id', 'records', kept.table_name = 'video_metrics',                     'video record'),
      ('person_id', 'people',  true,                                                  'person')
    ) as v (col, parent, needed, word) where was ->> v.col is not null
  loop
    execute format('select to_jsonb(p.id) from public.%I p where id = $1', link.parent)
      into child using (was ->> link.col)::uuid;
    if child is null then
      if link.needed then raise exception 'Bring back the % first', link.word; end if;
      update public.deleted_entries d
         set links = jsonb_set(d.links, array[kept.table_name],
               coalesce(d.links -> kept.table_name, '[]') || to_jsonb(kept.row_id))
       where d.table_name = link.parent and d.row_id = (was ->> link.col)::uuid;
      was := was || jsonb_build_object(link.col, null);
    end if;
  end loop;
  if kept.table_name = 'people' then
    was := was || jsonb_build_object('event_ids', (select coalesce(jsonb_agg(e.id), '[]') from public.events e
      where was -> 'event_ids' ? e.id::text));
  end if;

  perform set_config('elora.restored', was::text, true);
  execute format('insert into public.%I select (jsonb_populate_record(null::public.%I, $1)).*', kept.table_name, kept.table_name)
    using was;
  for child in select * from jsonb_array_elements(kept.children) loop
    perform set_config('elora.restored', child::text, true);
    if kept.table_name = 'records' then
      insert into public.video_metrics select (jsonb_populate_record(null::public.video_metrics, child)).*;
    else
      insert into public.people_contacts select (jsonb_populate_record(null::public.people_contacts, child)).*;
    end if;
  end loop;

  -- Links again what is still there and has not been linked to something else since.
  for link in select key as name, array(select value::uuid from jsonb_array_elements_text(l.value)) as ids
                from jsonb_each(kept.links) l loop
    if link.name = 'people' then
      update public.people set event_ids = event_ids || kept.row_id
       where id = any (link.ids) and kept.row_id <> all (event_ids);
    else
      execute format('update public.%I set %I = $1 where id = any ($2) and %2$I is null', link.name,
        case kept.table_name when 'events' then 'event_id' when 'clients' then 'client_id' else 'record_id' end)
        using kept.row_id, link.ids;
    end if;
  end loop;
  perform set_config('elora.restored', '', true);
end $$;

-- Once a day. Receipts go with their entry.
create function public.clear_old_deleted()
returns void language plpgsql security definer set search_path = '' as $$
begin
  with gone as (
    delete from public.deleted_entries where deleted_at <= now() - interval '30 days' returning data ->> 'receipt_url' as path
  )
  insert into public.old_receipts select distinct path from gone where path is not null on conflict do nothing;
  if exists (select 1 from public.old_receipts) then
    perform net.http_post(
      url := 'https://gvvvgzpppftlkhqybsno.supabase.co/functions/v1/clear-receipts',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-push-key', (select decrypted_secret from vault.decrypted_secrets where name = 'push_key')),
      body := '{}'::jsonb, timeout_milliseconds := 30000);
  end if;
end $$;

-- ---------- 2. Full backup: super admins only, and the activity log says who took one ----------
create function public.full_backup()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t    text;
  part jsonb;
  everything jsonb := '{}';
begin
  if not public.is_super_admin() then raise exception 'Only a super admin can download the full backup'; end if;
  foreach t in array array['clients', 'events', 'client_payments', 'expenses', 'purchases', 'logistics', 'subscriptions',
                           'assignments', 'records', 'video_metrics', 'people', 'people_contacts'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at, r.id), ''[]'') from public.%I r', t) into part;
    everything := everything || jsonb_build_object(t, part);
  end loop;
  select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'email', p.email, 'role', p.role,
      'active', p.active, 'created_at', p.created_at,
      'super_admin', exists (select 1 from public.super_admins s where s.user_id = p.id)) order by p.created_at, p.id)
    into part from public.profiles p;
  insert into public.activity_log (user_id, action, table_name, changed_fields) values (auth.uid(), 'created', 'backup', '{}');
  return everything || jsonb_build_object('profiles', part);
end $$;

-- ---------- 3. Follow-up reminders ----------
alter table public.people add column follow_up_on date;
create index on public.people (follow_up_on);

-- Reaching someone on or after the day finishes the reminder.
create function public.follow_up_done()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('elora.restored', true), '') = '' then
    update public.people set follow_up_on = null
     where id = new.person_id and follow_up_on <= (now() at time zone 'Africa/Lagos')::date;
  end if;
  return null;
end $$;
create trigger people_contacts_follow_up after insert on public.people_contacts
  for each row execute function public.follow_up_done();

-- ---------- 4. The daily alerts ----------
create function public.daily_reminders()
returns void language plpgsql security definer set search_path = '' as $$
declare
  today   date := (now() at time zone 'Africa/Lagos')::date;
  due     int;
  waiting int;
  owed    record;
begin
  -- Never a name or a detail: alerts show on locked phones.
  select count(*) filter (where follow_up_on = today), count(*) filter (where follow_up_on < today)
    into due, waiting from public.people where follow_up_on <= today;
  if due > 0 then
    insert into public.notifications (user_id, title, body, link)
    select p.id, 'Follow-up today',
           due || case due when 1 then ' person' else ' people' end || ' to contact today.'
             || case when waiting > 0 then ' ' || waiting || ' still waiting from before.' else '' end
             || ' Open People to see who.',
           '/people?follow-up=due'
      from public.profiles p
     where p.active and (p.role = 'admin' or exists (select 1 from public.people_access a where a.user_id = p.id));
  end if;

  -- The day after the event ends, then once a week until it is paid.
  for owed in
    select e.id, e.fee_charged, coalesce(e.end_date, e.event_date) as ended,
           e.fee_charged - coalesce((select sum(c.amount) from public.client_payments c where c.event_id = e.id), 0) as balance
      from public.events e
     where e.work_type = 'paid_event' and coalesce(e.end_date, e.event_date) < today
       and (today - coalesce(e.end_date, e.event_date)) % 7 = 1
  loop
    if owed.balance > 0 then
      perform public.tell_managers('Client still owes you',
        (select currency_symbol from public.settings) || to_char(owed.balance, 'FM999,999,999,990.00') || ' of '
          || (select currency_symbol from public.settings) || to_char(owed.fee_charged, 'FM999,999,999,990.00')
          || ' for ' || public.event_label(owed.id) || '. It ended ' || to_char(owed.ended, 'FMDD Mon YYYY') || '.',
        '/events/' || owed.id, array[]::uuid[]);
    end if;
  end loop;
end $$;

revoke execute on function public.can_restore(text, uuid), public.keep_deleted(), public.keep_first_stamp(),
  public.no_alert_when_restoring(), public.log_as_restored(), public.restore_deleted(uuid), public.clear_old_deleted(),
  public.full_backup(), public.follow_up_done(), public.daily_reminders() from public, anon, authenticated;
grant execute on function public.can_restore(text, uuid), public.restore_deleted(uuid), public.full_backup() to authenticated;

-- 8 AM in Lagos, and the clearing at 2 AM.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('daily-reminders', '0 7 * * *', 'select public.daily_reminders()');
    perform cron.schedule('clear-old-deleted', '0 1 * * *', 'select public.clear_old_deleted()');
  end if;
end $$;

commit;
