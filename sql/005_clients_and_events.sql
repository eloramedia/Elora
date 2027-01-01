-- Client types, events over several days, and voluntary work.
-- Only adds: nothing that is already there changes. Run after 004_client_payments.sql.
begin;

create type public.client_type as enum ('church', 'company', 'program', 'channel', 'person', 'other');
create type public.work_type   as enum ('paid_event', 'voluntary');

-- A voluntary job has its own status, because nothing is paid and nothing is owed.
alter type public.pay_status add value 'voluntary';

-- Empty until someone picks a type.
alter table public.clients add column client_type public.client_type;

-- end_date is empty for an event of one day. Every event so far stays a paid event.
alter table public.events
  add column end_date  date,
  add column work_type public.work_type not null default 'paid_event',
  add constraint events_last_day      check (end_date >= event_date),
  add constraint events_voluntary_fee check (work_type = 'paid_event' or fee_charged = 0);

-- Compared as text, because a new choice cannot be used in the step that adds it.
alter table public.assignments
  add constraint assignments_voluntary_pay check (pay_status::text <> 'voluntary' or pay_amount = 0);

-- The same view with two more columns at the end. It still obeys the reader's own access rules.
create or replace view public.event_profit with (security_invoker = true) as
with t as (
  select
    e.id, e.title, e.event_date, e.client_id, c.name as client_name, e.fee_charged, e.end_date, e.work_type,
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
  fee_charged - expenses_total - purchases_total - logistics_total - team_pay_total as profit,
  end_date, work_type
from t;

commit;
