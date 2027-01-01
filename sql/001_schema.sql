-- =====================================================================
-- Elora Media Tracker | 001_schema.sql
-- Complete database for a NEW, EMPTY Supabase project.
-- Run once: SQL Editor > New query > paste everything > Run.
-- Do not run it on the old live project: the tables already exist there.
-- =====================================================================
begin;

-- ---------- 1. Fixed choice lists ----------
create type public.app_role         as enum ('admin', 'finance', 'member', 'viewer');
create type public.expense_category as enum ('food', 'transport', 'data', 'tools', 'equipment', 'other');
create type public.logistics_type   as enum ('transport', 'food', 'accommodation', 'other');
create type public.billing_cycle    as enum ('monthly', 'yearly');
create type public.sub_status       as enum ('active', 'cancelled');
create type public.record_status    as enum ('planned', 'shot', 'editing', 'delivered');
create type public.job_role         as enum ('shooter', 'editor', 'producer', 'driver', 'assistant', 'other');
create type public.pay_status       as enum ('unpaid', 'paid');

-- ---------- 2. Tables ----------
-- active = false means "no access at all". Every new account starts that way;
-- only an invite (or the first-admin SQL) switches it on.
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text,
  email       text,
  role        public.app_role not null default 'viewer',
  active      boolean not null default false,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

create table public.clients (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (btrim(name) <> ''),
  contact     text,
  notes       text,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

create table public.events (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (btrim(title) <> ''),
  client_id   uuid references public.clients (id) on delete set null,
  event_date  date not null,
  location    text,
  fee_charged numeric(14,2) not null default 0 check (fee_charged >= 0),
  notes       text,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

create table public.records (
  id               uuid primary key default gen_random_uuid(),
  title            text not null check (btrim(title) <> ''),
  event_id         uuid references public.events (id) on delete set null,
  status           public.record_status not null default 'planned',
  shoot_date       date,
  delivery_date    date,
  duration_minutes numeric(8,2) check (duration_minutes >= 0),
  notes            text,
  created_at       timestamptz not null default now(),
  created_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at       timestamptz not null default now(),
  updated_by       uuid
);

create table public.video_metrics (
  id           uuid primary key default gen_random_uuid(),
  record_id    uuid not null references public.records (id) on delete cascade,
  platform     text not null check (platform in ('TikTok', 'Instagram', 'YouTube', 'Facebook', 'X', 'LinkedIn', 'Other')),
  video_url    text check (video_url ~* '^https?://'),
  views        integer not null default 0 check (views >= 0),
  likes        integer not null default 0 check (likes >= 0),
  comments     integer not null default 0 check (comments >= 0),
  shares       integer not null default 0 check (shares >= 0),
  date_checked date not null default current_date,
  created_at   timestamptz not null default now(),
  created_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at   timestamptz not null default now(),
  updated_by   uuid
);

create table public.expenses (
  id          uuid primary key default gen_random_uuid(),
  date        date not null default current_date,
  category    public.expense_category not null,
  amount      numeric(14,2) not null check (amount >= 0),
  paid_by     uuid references public.profiles (id) on delete set null,
  event_id    uuid references public.events (id) on delete set null,
  receipt_url text,  -- a path in the private "receipts" bucket, not a web link
  notes       text,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

create table public.purchases (
  id            uuid primary key default gen_random_uuid(),
  item          text not null check (btrim(item) <> ''),
  vendor        text,
  cost          numeric(14,2) not null check (cost >= 0),
  purchase_date date not null default current_date,
  assigned_to   uuid references public.profiles (id) on delete set null,
  event_id      uuid references public.events (id) on delete set null,
  receipt_url   text,  -- a path in the private "receipts" bucket
  created_at    timestamptz not null default now(),
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at    timestamptz not null default now(),
  updated_by    uuid
);

create table public.logistics (
  id          uuid primary key default gen_random_uuid(),
  date        date not null default current_date,
  type        public.logistics_type not null,
  amount      numeric(14,2) not null check (amount >= 0),
  event_id    uuid references public.events (id) on delete set null,
  description text,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

create table public.subscriptions (
  id            uuid primary key default gen_random_uuid(),
  tool_name     text not null check (btrim(tool_name) <> ''),
  plan          text,
  cost          numeric(14,2) not null check (cost >= 0),
  billing_cycle public.billing_cycle not null default 'monthly',
  start_date    date not null default current_date,
  renewal_date  date,
  status        public.sub_status not null default 'active',
  notes         text,
  created_at    timestamptz not null default now(),
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at    timestamptz not null default now(),
  updated_by    uuid
);

-- "restrict": an event or person with pay history cannot be deleted by accident
create table public.assignments (
  id               uuid primary key default gen_random_uuid(),
  event_id         uuid not null references public.events (id) on delete restrict,
  record_id        uuid references public.records (id) on delete set null,
  team_member_id   uuid not null references public.profiles (id) on delete restrict,
  job_role         public.job_role not null,
  task_description text,
  date_done        date not null default current_date,
  hours_worked     numeric(6,2) check (hours_worked >= 0),
  pay_amount       numeric(14,2) not null default 0 check (pay_amount >= 0),
  pay_status       public.pay_status not null default 'unpaid',
  paid_date        date,
  notes            text,
  created_at       timestamptz not null default now(),
  created_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at       timestamptz not null default now(),
  updated_by       uuid
);

-- App-wide settings (always exactly one row). Currency is display only, no conversion.
create table public.settings (
  id              int primary key default 1 check (id = 1),
  currency_code   text not null default 'NGN',
  currency_symbol text not null default '₦',
  locale          text not null default 'en-NG',
  created_at      timestamptz not null default now(),
  created_by      uuid,
  updated_at      timestamptz not null default now(),
  updated_by      uuid
);
insert into public.settings (id) values (1);

create table public.activity_log (
  id             bigint generated always as identity primary key,
  user_id        uuid,
  action         text not null check (action in ('created', 'updated', 'deleted')),
  table_name     text not null,
  row_id         text,
  changed_fields jsonb,
  created_at     timestamptz not null default now()
);

-- ---------- 3. Indexes ----------
create index on public.events (event_date);
create index on public.events (client_id);
create index on public.records (event_id);
create index on public.records (status);
create index on public.records (created_by);
create index on public.video_metrics (record_id);
create index on public.video_metrics (platform);
create index on public.video_metrics (date_checked);
create index on public.video_metrics (created_by);
create index on public.expenses (date);
create index on public.expenses (event_id);
create index on public.expenses (category);
create index on public.expenses (paid_by);
create index on public.expenses (created_by);
create index on public.purchases (purchase_date);
create index on public.purchases (event_id);
create index on public.purchases (assigned_to);
create index on public.purchases (created_by);
create index on public.logistics (date);
create index on public.logistics (event_id);
create index on public.logistics (created_by);
create index on public.subscriptions (renewal_date);
create index on public.subscriptions (created_by);
create index on public.assignments (event_id);
create index on public.assignments (record_id);
create index on public.assignments (team_member_id);
create index on public.assignments (date_done);
create index on public.assignments (pay_status);
create index on public.activity_log (created_at);
create index on public.activity_log (user_id);
create index on public.activity_log (table_name);

-- ---------- 4. Role helpers ----------
-- Returns nothing for a switched-off account, so every rule below refuses it.
create function public.my_role()
returns public.app_role language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid() and active
$$;

create function public.has_role(variadic roles public.app_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_role() = any (roles), false)
$$;

-- ---------- 5. New account -> profile with NO access ----------
create function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email, role, active, created_by)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), new.email, 'viewer', false, new.id);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- 6. Who can change what on a profile ----------
create function public.protect_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- auth.uid() is empty in the SQL Editor, which is how the first admin is made
  if tg_op = 'UPDATE' and auth.uid() is not null then
    if new.role is distinct from old.role or new.active is distinct from old.active then
      if not public.has_role('admin') then
        raise exception 'Only an admin can change roles or access';
      end if;
      if old.id = auth.uid() then
        raise exception 'You cannot change your own role or access';
      end if;
    end if;
    if new.id is distinct from old.id or new.email is distinct from old.email then
      raise exception 'This field cannot be changed';
    end if;
  end if;

  -- There must always be one working admin
  if old.role = 'admin' and old.active
     and (tg_op = 'DELETE' or new.role <> 'admin' or not new.active) then
    perform pg_advisory_xact_lock(hashtext('elora_last_admin'));
    if not exists (select 1 from public.profiles where role = 'admin' and active and id <> old.id) then
      raise exception 'There must be at least one active admin';
    end if;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

create trigger profiles_protect
  before update or delete on public.profiles
  for each row execute function public.protect_profile();

-- ---------- 7. Stamps: who and when ----------
-- From the app, created_by / created_at can never be faked or changed.
-- From the SQL Editor (auth.uid() is empty) given values are kept, so old data can be moved in.
create function public.stamp_row()
returns trigger language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.created_by := auth.uid();
      new.created_at := now();
    else
      new.created_by := old.created_by;
      new.created_at := old.created_at;
    end if;
    new.updated_by := auth.uid();
  end if;
  new.updated_at := now();
  return new;
end $$;

-- Paid jobs always have a paid date; unpaid jobs never do
create function public.sync_paid_date()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.pay_status = 'paid' then
    new.paid_date := coalesce(new.paid_date, current_date);
  else
    new.paid_date := null;
  end if;
  return new;
end $$;
create trigger assignments_paid_date before insert or update on public.assignments
  for each row execute function public.sync_paid_date();

-- ---------- 8. Activity log ----------
-- created: the new row | updated: only changed fields, old and new | deleted: the old row
create function public.log_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  old_j jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  new_j jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
  diff  jsonb;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, jsonb_build_object('old', old_j -> k, 'new', new_j -> k))
      into diff
      from jsonb_object_keys(new_j) k
     where k not in ('updated_at', 'updated_by')
       and (old_j -> k) is distinct from (new_j -> k);
    if diff is null then return null; end if;  -- nothing really changed
  end if;
  insert into public.activity_log (user_id, action, table_name, row_id, changed_fields)
  values (
    auth.uid(),
    case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end,
    tg_table_name,
    coalesce(new_j ->> 'id', old_j ->> 'id'),
    case tg_op when 'INSERT' then new_j when 'UPDATE' then diff else old_j end
  );
  return null;
end $$;

create function public.activity_log_read_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'The activity log cannot be changed or deleted';
end $$;
create trigger activity_log_no_change before update or delete on public.activity_log
  for each row execute function public.activity_log_read_only();
create trigger activity_log_no_truncate before truncate on public.activity_log
  for each statement execute function public.activity_log_read_only();

do $$
declare t text;
begin
  foreach t in array array['profiles','clients','events','records','video_metrics','expenses','purchases',
                           'logistics','subscriptions','assignments','settings'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.stamp_row()', t || '_stamp', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.log_activity()', t || '_activity', t);
  end loop;
end $$;

-- ---------- 9. Profit per event (obeys the reader's own access rules) ----------
create view public.event_profit with (security_invoker = true) as
with t as (
  select
    e.id, e.title, e.event_date, e.client_id, c.name as client_name, e.fee_charged,
    coalesce((select sum(x.amount)     from public.expenses    x where x.event_id = e.id), 0) as expenses_total,
    coalesce((select sum(p.cost)       from public.purchases   p where p.event_id = e.id), 0) as purchases_total,
    coalesce((select sum(l.amount)     from public.logistics   l where l.event_id = e.id), 0) as logistics_total,
    coalesce((select sum(a.pay_amount) from public.assignments a where a.event_id = e.id), 0) as team_pay_total
  from public.events e
  left join public.clients c on c.id = e.client_id
)
select
  id as event_id, title, event_date, client_id, client_name, fee_charged,
  expenses_total, purchases_total, logistics_total, team_pay_total,
  fee_charged - expenses_total - purchases_total - logistics_total - team_pay_total as profit
from t;

-- ---------- 10. Table access ----------
-- New Supabase projects do not open tables to the app automatically, so every grant is written out.
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on
  public.clients, public.events, public.records, public.video_metrics, public.expenses,
  public.purchases, public.logistics, public.subscriptions, public.assignments to authenticated;
grant select, update on public.profiles, public.settings to authenticated;
grant select on public.activity_log, public.event_profit to authenticated;
grant execute on function public.my_role(), public.has_role(public.app_role[]) to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to service_role;

-- ---------- 11. Row Level Security ----------
do $$
declare t text;
begin
  foreach t in array array['profiles','clients','events','records','video_metrics','expenses','purchases',
                           'logistics','subscriptions','assignments','settings','activity_log'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- profiles: read your own row always; read the rest only with access.
-- You may edit your own name; an admin may edit anyone (section 6 limits the fields).
create policy "profiles: read" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.my_role()) is not null);
create policy "profiles: update own or admin" on public.profiles for update to authenticated
  using ((id = (select auth.uid()) and (select public.my_role()) is not null) or (select public.has_role('admin')))
  with check ((id = (select auth.uid()) and (select public.my_role()) is not null) or (select public.has_role('admin')));

-- clients, events: everyone with access reads; admin and finance manage
-- assignments: admin, finance and viewer read all; a member reads only their own jobs
do $$
declare t text;
begin
  foreach t in array array['clients','events'] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select public.my_role()) is not null)', t || ': read', t);
  end loop;
  foreach t in array array['clients','events','assignments'] loop
    execute format('create policy %I on public.%I for insert to authenticated with check ((select public.has_role(''admin'',''finance'')))', t || ': add', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select public.has_role(''admin'',''finance''))) with check ((select public.has_role(''admin'',''finance'')))', t || ': edit', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select public.has_role(''admin'',''finance'')))', t || ': delete', t);
  end loop;
end $$;
create policy "assignments: read" on public.assignments for select to authenticated
  using ((select public.has_role('admin','finance','viewer'))
      or ((select public.has_role('member')) and team_member_id = (select auth.uid())));

-- Money tables: admin and finance everything | viewer read | member adds, and sees/edits/deletes only their own
do $$
declare
  t text;
  own text := '((select public.has_role(''admin'',''finance'')) or ((select public.has_role(''member'')) and created_by = (select auth.uid())))';
begin
  foreach t in array array['expenses','purchases','logistics','subscriptions'] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select public.has_role(''viewer'')) or %s)', t || ': read', t, own);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t || ': add', t, own);
    execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', t || ': edit', t, own, own);
    execute format('create policy %I on public.%I for delete to authenticated using (%s)', t || ': delete', t, own);
  end loop;
end $$;

-- Work tables: everyone with access reads; admin edits all; finance and members add, and edit/delete only their own
do $$
declare
  t text;
  own text := '((select public.has_role(''admin'')) or ((select public.has_role(''finance'',''member'')) and created_by = (select auth.uid())))';
begin
  foreach t in array array['records','video_metrics'] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select public.my_role()) is not null)', t || ': read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t || ': add', t, own);
    execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', t || ': edit', t, own, own);
    execute format('create policy %I on public.%I for delete to authenticated using (%s)', t || ': delete', t, own);
  end loop;
end $$;

create policy "settings: read" on public.settings for select to authenticated
  using ((select public.my_role()) is not null);
create policy "settings: admin edit" on public.settings for update to authenticated
  using ((select public.has_role('admin'))) with check ((select public.has_role('admin')));

-- Only admins read the log. Nobody can write to it from the app; section 8 writes it.
create policy "activity_log: admin read" on public.activity_log for select to authenticated
  using ((select public.has_role('admin')));

-- ---------- 12. Private receipts bucket: files are saved as <user id>/<file name> ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 10485760,
        array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "receipts: upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts'
    and (select public.has_role('admin','finance','member'))
    and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "receipts: read own or finance/admin" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (
    (select public.has_role('admin','finance'))
    or ((select public.has_role('member')) and (storage.foldername(name))[1] = (select auth.uid())::text)));

create policy "receipts: delete own or finance/admin" on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (
    (select public.has_role('admin','finance'))
    or ((select public.has_role('member')) and (storage.foldername(name))[1] = (select auth.uid())::text)));

commit;

-- NEXT: make the first admin (see "First admin" in the setup steps):
--   update public.profiles set role = 'admin', active = true, full_name = 'Your Name' where email = 'you@example.com';
