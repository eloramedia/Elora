-- What clients have paid for each event. Only adds: nothing that is already there changes.
-- Run after 001_schema.sql.
begin;

-- "restrict": an event with payments cannot be deleted by accident
create table public.client_payments (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events (id) on delete restrict,
  amount     numeric(14,2) not null check (amount > 0),
  paid_on    date not null default current_date,
  notes      text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index on public.client_payments (event_id);
create index on public.client_payments (created_by);

create trigger client_payments_stamp before insert or update on public.client_payments
  for each row execute function public.stamp_row();
create trigger client_payments_activity after insert or update or delete on public.client_payments
  for each row execute function public.log_activity();

alter table public.client_payments enable row level security;
revoke all on public.client_payments from anon, authenticated;
grant select, insert, update, delete on public.client_payments to authenticated, service_role;

-- Admin and finance manage payments, viewers read them, members never see them.
create policy "client payments: read" on public.client_payments for select to authenticated
  using ((select public.has_role('admin', 'finance', 'viewer')));
create policy "client payments: add" on public.client_payments for insert to authenticated
  with check ((select public.has_role('admin', 'finance')));
create policy "client payments: edit" on public.client_payments for update to authenticated
  using ((select public.has_role('admin', 'finance'))) with check ((select public.has_role('admin', 'finance')));
create policy "client payments: delete" on public.client_payments for delete to authenticated
  using ((select public.has_role('admin', 'finance')));

commit;
