-- People the ministry reaches, and who on the team may see them. Only adds. Run after 006_notifications.sql.
-- Admins see everyone. Anyone else needs a line in people_access, which only an admin can add or take away.
-- The new "follow_up" role sees no money, events, clients or videos at all.
begin;

-- Compared as text below, because a new choice cannot be used in the step that adds it.
alter type public.app_role add value 'follow_up';

create table public.people_access (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null unique references public.profiles (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create function public.sees_people()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_role()::text = 'admin' or (public.my_role() is not null
    and exists (select 1 from public.people_access where user_id = auth.uid())), false)
$$;

create table public.people (
  id                uuid primary key default gen_random_uuid(),
  full_name         text not null check (btrim(full_name) <> '' and length(full_name) <= 120),
  -- Always with the country code, such as +2348031234567, so the same number is always written the same way.
  phone             text check (phone ~ '^\+[0-9]{6,15}$'),
  whatsapp          text check (whatsapp ~ '^\+[0-9]{6,15}$'),
  email             text check (email ~ '^[^@\s]+@[^@\s]+$' and length(email) <= 254),
  country           text check (country ~ '^[A-Z]{2}$'),
  city              text check (length(city) <= 120),
  found_through     text check (found_through in ('event', 'book', 'online_post', 'teaching', 'mentoring', 'friend', 'other')),
  event_ids         uuid[] not null default '{}',
  books             text[] not null default '{}' check (cardinality(books) <= 50),
  feelings          text[] not null default '{}' check (feelings <@ array['encouraged', 'fulfilled', 'happy', 'confused']),
  notes             text check (length(notes) <= 5000),
  last_contacted_at timestamptz,
  created_at        timestamptz not null default now(),
  created_by        uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at        timestamptz not null default now(),
  updated_by        uuid
);
create index on public.people (phone);

-- Each time someone on the team reached a person.
create table public.people_contacts (
  id           uuid primary key default gen_random_uuid(),
  person_id    uuid not null references public.people (id) on delete cascade,
  method       text not null check (method in ('whatsapp', 'call', 'email', 'in_person')),
  note         text check (length(note) <= 2000),
  contacted_at timestamptz not null default now(),
  created_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now()
);
create index on public.people_contacts (person_id, contacted_at desc);

-- The admins' own Google Sheet of people. Apart from the finance sheet, with its own key.
create table public.people_sheet_link (
  id           int primary key default 1 check (id = 1),
  token        text not null,
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  last_read_at timestamptz
);

-- ---------- Who can do what ----------
alter table public.people_access     enable row level security;
alter table public.people            enable row level security;
alter table public.people_contacts   enable row level security;
alter table public.people_sheet_link enable row level security;
revoke all on public.people_access, public.people, public.people_contacts, public.people_sheet_link from anon, authenticated;
grant select, insert, delete on public.people_access to authenticated;
grant select, insert, update, delete on public.people to authenticated;
grant select, insert, delete on public.people_contacts to authenticated;
grant select on public.people_sheet_link to authenticated;
grant select, insert, update, delete on public.people_access, public.people, public.people_contacts,
  public.people_sheet_link to service_role;

create policy "people access: admin reads" on public.people_access for select to authenticated
  using ((select public.has_role('admin')));
create policy "people access: admin gives" on public.people_access for insert to authenticated
  with check ((select public.has_role('admin')) and created_by = (select auth.uid()));
create policy "people access: admin takes away" on public.people_access for delete to authenticated
  using ((select public.has_role('admin')));

create policy "people: read" on public.people for select to authenticated using ((select public.sees_people()));
create policy "people: add" on public.people for insert to authenticated with check ((select public.sees_people()));
create policy "people: edit" on public.people for update to authenticated
  using ((select public.sees_people())) with check ((select public.sees_people()));
create policy "people: admin deletes" on public.people for delete to authenticated
  using ((select public.has_role('admin')));

create policy "people contacts: read" on public.people_contacts for select to authenticated
  using ((select public.sees_people()));
create policy "people contacts: add" on public.people_contacts for insert to authenticated
  with check ((select public.sees_people()) and created_by = (select auth.uid()));
create policy "people contacts: delete own or admin" on public.people_contacts for delete to authenticated
  using ((select public.has_role('admin')) or ((select public.sees_people()) and created_by = (select auth.uid())));

create policy "people sheet: admin reads" on public.people_sheet_link for select to authenticated
  using ((select public.has_role('admin')));

-- These come on top of the rules that are there already, and shut the follow-up role out of everything else.
do $$
declare t text;
begin
  foreach t in array array['clients', 'events', 'records', 'video_metrics', 'expenses', 'purchases', 'logistics',
                           'subscriptions', 'assignments', 'client_payments'] loop
    execute format($p$create policy %I on public.%I as restrictive for all to authenticated
      using ((select public.my_role())::text is distinct from 'follow_up')
      with check ((select public.my_role())::text is distinct from 'follow_up')$p$, t || ': not for follow-up', t);
  end loop;
end $$;

-- ---------- Kept up to date by itself ----------
create trigger people_stamp before insert or update on public.people
  for each row execute function public.stamp_row();

create function public.note_last_contact()
returns trigger language plpgsql security definer set search_path = '' as $$
declare person uuid := coalesce(new.person_id, old.person_id);
begin
  update public.people set last_contacted_at =
    (select max(contacted_at) from public.people_contacts where person_id = person) where id = person;
  return null;
end $$;
create trigger people_contacts_last after insert or delete on public.people_contacts
  for each row execute function public.note_last_contact();

create function public.forget_event()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.people set event_ids = array_remove(event_ids, old.id) where old.id = any (event_ids);
  return null;
end $$;
create trigger events_forget after delete on public.events for each row execute function public.forget_event();

-- Becoming "Follow-up team" brings access to people and ends the money report. Leaving that role ends the access.
create function public.follow_up_access()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role::text = 'follow_up' and old.role::text <> 'follow_up' then
    insert into public.people_access (user_id, created_by) values (new.id, auth.uid()) on conflict (user_id) do nothing;
    delete from public.report_recipients where user_id = new.id;
  elsif old.role::text = 'follow_up' and new.role::text <> 'follow_up' then
    delete from public.people_access where user_id = new.id;
  end if;
  return null;
end $$;
create trigger profiles_follow_up after update of role on public.profiles
  for each row execute function public.follow_up_access();

-- ---------- Activity log: who did something, and never what is written about a person ----------
create function public.log_people_added()
returns trigger language plpgsql security definer set search_path = '' as $$
declare added int; one uuid;
begin
  select count(*), min(id::text)::uuid into added, one from fresh;
  if added > 0 then
    insert into public.activity_log (user_id, action, table_name, row_id, changed_fields)
    values (auth.uid(), 'created', 'people', case when added = 1 then one::text end, jsonb_build_object('count', added));
  end if;
  return null;
end $$;
create trigger people_added after insert on public.people referencing new table as fresh
  for each statement execute function public.log_people_added();

create function public.log_person_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
declare names text;
begin
  if tg_op = 'UPDATE' then
    select string_agg(replace(k, '_', ' '), ', ' order by k) into names from jsonb_object_keys(to_jsonb(new)) k
     where k not in ('updated_at', 'updated_by', 'last_contacted_at')
       and (to_jsonb(old) -> k) is distinct from (to_jsonb(new) -> k);
    if names is null then return null; end if;
  end if;
  insert into public.activity_log (user_id, action, table_name, row_id, changed_fields)
  values (auth.uid(), case tg_op when 'UPDATE' then 'updated' else 'deleted' end, 'people', old.id::text,
    case tg_op when 'UPDATE' then jsonb_build_object('what', jsonb_build_object('old', null, 'new', names)) else '{}' end);
  return null;
end $$;
create trigger people_changed after update or delete on public.people
  for each row execute function public.log_person_changed();
create trigger people_access_activity after insert or delete on public.people_access
  for each row execute function public.log_activity();

-- ---------- For the app ----------
-- Names and days only, so the follow-up team can say which event a person came to without seeing fees.
create function public.events_for_people()
returns table (id uuid, name text, event_date date) language sql stable security definer set search_path = '' as $$
  select e.id, public.event_label(e.id), e.event_date from public.events e
   where public.sees_people() order by e.event_date desc, e.title
$$;

create function public.connect_people_sheet()
returns void language plpgsql security definer set search_path = '' as $$
declare fresh text := replace(gen_random_uuid()::text, '-', '');
begin
  if not public.has_role('admin') then raise exception 'Only an admin can connect the Google Sheet'; end if;
  perform pg_advisory_xact_lock(hashtext('elora_people_sheet_link'));
  update public.people_sheet_link set token = fresh, last_read_at = null where id = 1;
  if found then
    insert into public.activity_log (user_id, action, table_name, row_id, changed_fields)
    values (auth.uid(), 'updated', 'people_sheet_link', '1', '{"link": {"old": "Old key", "new": "New key"}}');
  else
    insert into public.people_sheet_link (token, created_by) values (fresh, auth.uid());
    insert into public.activity_log (user_id, action, table_name, row_id, changed_fields)
    values (auth.uid(), 'created', 'people_sheet_link', '1', '{}');
  end if;
end $$;

create function public.disconnect_people_sheet()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role('admin') then raise exception 'Only an admin can connect the Google Sheet'; end if;
  delete from public.people_sheet_link where id = 1;
  if found then
    insert into public.activity_log (user_id, action, table_name, row_id, changed_fields)
    values (auth.uid(), 'deleted', 'people_sheet_link', '1', '{}');
  end if;
end $$;

-- The finance sheet's key does not open this one, and the other way round.
create function public.read_people_sheet(sheet_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare lines jsonb;
begin
  update public.people_sheet_link l set last_read_at = now() where l.token = sheet_token;
  if not found then return null; end if;
  select jsonb_agg(jsonb_build_array(p.full_name, p.phone, p.whatsapp, p.email, p.country, p.city,
      initcap(replace(p.found_through, '_', ' ')),
      (select string_agg(public.event_label(e), '; ') from unnest(p.event_ids) e),
      array_to_string(p.books, '; '), initcap(array_to_string(p.feelings, '; ')), p.notes,
      (p.last_contacted_at at time zone 'Africa/Lagos')::date, (p.created_at at time zone 'Africa/Lagos')::date)
      order by p.full_name, p.id)
    into lines from public.people p;
  return '[["Name","Phone","WhatsApp","Email","Country","City","Found us through","Events","Books","Feels","Notes","Last contacted","Added on"]]'::jsonb
    || coalesce(lines, '[]');
end $$;

revoke execute on function public.sees_people(), public.note_last_contact(), public.forget_event(), public.follow_up_access(),
  public.log_people_added(), public.log_person_changed(), public.events_for_people(), public.connect_people_sheet(),
  public.disconnect_people_sheet(), public.read_people_sheet(text) from public, anon, authenticated;
grant execute on function public.sees_people(), public.events_for_people(), public.connect_people_sheet(),
  public.disconnect_people_sheet() to authenticated;
grant execute on function public.read_people_sheet(text) to service_role;

commit;
