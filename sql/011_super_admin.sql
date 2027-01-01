-- Super admins: the only people who can change roles. Only adds. Run after 010_people.sql.
-- A super admin is an admin with one right more, so everything that checks for "admin" keeps working.
begin;

create table public.super_admins (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null unique references public.profiles (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create function public.is_super_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_role('admin') and exists (select 1 from public.super_admins where user_id = auth.uid())
$$;

alter table public.super_admins enable row level security;
revoke all on public.super_admins from anon, authenticated;
grant select, insert, delete on public.super_admins to authenticated;
create policy "super admins: admin reads" on public.super_admins for select to authenticated
  using ((select public.has_role('admin')));
create policy "super admins: super admin adds" on public.super_admins for insert to authenticated
  with check ((select public.is_super_admin()) and created_by = (select auth.uid()));
create policy "super admins: super admin takes away" on public.super_admins for delete to authenticated
  using ((select public.is_super_admin()) and user_id <> (select auth.uid()));

-- Only an admin can be one, and there is always at least one.
create function public.guard_super_admins()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('elora_super_admins'));
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.profiles where id = new.user_id and role = 'admin' and active) then
      raise exception 'Make this person an admin first';
    end if;
    return new;
  end if;
  if not exists (select 1 from public.super_admins where id <> old.id) then
    raise exception 'There must be at least one super admin';
  end if;
  return old;
end $$;
create trigger super_admins_guard before insert or delete on public.super_admins
  for each row execute function public.guard_super_admins();
create trigger super_admins_activity after insert or delete on public.super_admins
  for each row execute function public.log_activity();

-- Comes on top of protect_profile, which keeps its own rules.
create function public.guard_roles()
returns trigger language plpgsql security definer set search_path = '' as $$
declare never_joined boolean;
begin
  if new.role is not distinct from old.role and new.active is not distinct from old.active then return new; end if;
  perform pg_advisory_xact_lock(hashtext('elora_super_admins'));
  if (new.role <> 'admin' or not new.active) and exists (select 1 from public.super_admins where user_id = old.id) then
    raise exception 'This is a super admin. Another super admin must take away that right first';
  end if;
  if new.role is distinct from old.role and auth.uid() is not null and not public.is_super_admin() then
    if new.role = 'admin' then raise exception 'Only a super admin can make someone an admin'; end if;
    -- An admin still picks the role in an invite. That is someone who never logged in, just added by the invite.
    -- The follow-up role is set in a second step, a moment later.
    select last_sign_in_at is null into never_joined from auth.users where id = old.id;
    if not coalesce(never_joined, false) or not (
         (old.role = 'viewer' and not old.active)
      or (old.role = 'member' and new.role::text = 'follow_up' and old.created_at > now() - interval '10 minutes')) then
      raise exception 'Only a super admin can change roles';
    end if;
  end if;
  return new;
end $$;
create trigger profiles_roles before update on public.profiles
  for each row execute function public.guard_roles();

-- "Remove access" first locks the log-in itself, so that is guarded too.
create function public.guard_super_admin_login()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.banned_until > now() and exists (select 1 from public.super_admins where user_id = new.id) then
    raise exception 'A super admin cannot be locked out';
  end if;
  return new;
end $$;
create trigger elora_super_admin_login before update of banned_until on auth.users
  for each row when (new.banned_until is distinct from old.banned_until)
  execute function public.guard_super_admin_login();

revoke execute on function public.is_super_admin(), public.guard_super_admins(), public.guard_roles(),
  public.guard_super_admin_login() from public, anon, authenticated;
grant execute on function public.is_super_admin() to authenticated;

-- The first one is added here, by hand, because the app only lets a super admin add another:
--   insert into public.super_admins (user_id) select id from public.profiles where email = 'you@example.com';
commit;
