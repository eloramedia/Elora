-- Weekly report by email: who gets it, and a record of what was sent.
-- Run after 001_schema.sql. Admins always get the report, so they are not listed here.

create table public.report_recipients (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null unique references public.profiles(id) on delete cascade,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- One line per person and week, written just before the email goes out.
-- It is what makes sure that nobody gets the same report twice.
create table public.weekly_sends (
  week_start date not null,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  sent_at    timestamptz not null default now(),
  primary key (week_start, user_id)
);

create trigger report_recipients_activity after insert or update or delete on public.report_recipients
  for each row execute function public.log_activity();

alter table public.report_recipients enable row level security;
alter table public.weekly_sends      enable row level security;

revoke all on public.report_recipients, public.weekly_sends from anon, authenticated;
grant select, insert, delete on public.report_recipients to authenticated;
grant select on public.weekly_sends to authenticated;
grant select, insert, update, delete on public.report_recipients, public.weekly_sends to service_role;

create policy "report recipients: admin reads" on public.report_recipients for select to authenticated
  using ((select public.has_role('admin')));
create policy "report recipients: admin adds" on public.report_recipients for insert to authenticated
  with check ((select public.has_role('admin')) and created_by = (select auth.uid()));
create policy "report recipients: admin removes" on public.report_recipients for delete to authenticated
  using ((select public.has_role('admin')));
create policy "weekly sends: admin reads" on public.weekly_sends for select to authenticated
  using ((select public.has_role('admin')));
