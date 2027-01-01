-- One view-only link to the charts, for people without a login. Only adds. Run after 005_clients_and_events.sql.
-- The link never shows names of clients, events, videos or people. Amounts leave the database only when an admin
-- has turned them on; otherwise everything about money is a percentage.
begin;

-- There is a link only while this row exists.
create table public.shared_charts (
  id           int primary key default 1 check (id = 1),
  token        text not null,
  show_amounts boolean not null default false,
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);
alter table public.shared_charts enable row level security;
revoke all on public.shared_charts from anon, authenticated;
grant select on public.shared_charts to authenticated;
grant select, insert, update, delete on public.shared_charts to service_role;
create policy "shared charts: admin reads" on public.shared_charts for select to authenticated
  using ((select public.has_role('admin')));

-- Makes the link, or changes it. A new link stops the old one. The activity log never holds the link itself.
create function public.share_charts(with_amounts boolean, new_link boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  old   public.shared_charts;
  fresh text := replace(gen_random_uuid()::text, '-', '');
  diff  jsonb := '{}';
begin
  if not public.has_role('admin') then raise exception 'Only an admin can share the charts'; end if;
  if with_amounts is null then raise exception 'Say whether amounts are shown'; end if;
  perform pg_advisory_xact_lock(hashtext('elora_shared_charts'));
  select * into old from public.shared_charts;
  if not found then
    insert into public.shared_charts (token, show_amounts, created_by) values (fresh, with_amounts, auth.uid());
    insert into public.activity_log (user_id, action, table_name, row_id, changed_fields)
    values (auth.uid(), 'created', 'shared_charts', '1', jsonb_build_object('show_amounts', with_amounts));
    return;
  end if;
  if with_amounts <> old.show_amounts then
    diff := diff || jsonb_build_object('show_amounts', jsonb_build_object('old', old.show_amounts, 'new', with_amounts));
  end if;
  if new_link then
    diff := diff || jsonb_build_object('link', jsonb_build_object('old', 'Old link', 'new', 'New link'));
  end if;
  if diff = '{}' then return; end if;
  update public.shared_charts
     set show_amounts = with_amounts, token = case when new_link then fresh else old.token end
   where id = 1;
  insert into public.activity_log (user_id, action, table_name, row_id, changed_fields)
  values (auth.uid(), 'updated', 'shared_charts', '1', diff);
end $$;

create function public.stop_sharing_charts()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role('admin') then raise exception 'Only an admin can share the charts'; end if;
  delete from public.shared_charts where id = 1;
  if found then
    insert into public.activity_log (user_id, action, table_name, row_id, changed_fields)
    values (auth.uid(), 'deleted', 'shared_charts', '1', '{}');
  end if;
end $$;

-- What someone with the link gets: totals for the last six months. Empty when the link is wrong or switched off.
-- Spending, income and views are counted the same way as in src/lib/calc.ts.
create function public.read_shared_charts(link_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  amounts    boolean;
  this_month date := date_trunc('month', now() at time zone 'Africa/Lagos')::date;
  first_day  date := (this_month - interval '5 months')::date;
  next_month date := (this_month + interval '1 month')::date;
  result     jsonb;
begin
  select s.show_amounts into amounts from public.shared_charts s where s.token = link_token;
  if not found then return null; end if;

  with spend as (
    select x.date as day, x.category::text as category, x.amount from public.expenses x
    union all select p.purchase_date, 'purchases', p.cost from public.purchases p
    union all select l.date, 'logistics', l.amount from public.logistics l
    union all select a.date_done, 'team_pay', a.pay_amount from public.assignments a
  ),
  recent as (select * from spend where day >= first_day and day < next_month),
  months as (
    select m::date as month,
      (select coalesce(sum(e.fee_charged), 0) from public.events e
        where e.event_date >= m and e.event_date < m + interval '1 month') as income,
      (select coalesce(sum(r.amount), 0) from recent r where r.day >= m and r.day < m + interval '1 month') as spending,
      (select count(*) from public.events e
        where e.event_date >= m and e.event_date < m + interval '1 month') as events,
      (select count(*) from public.events e where e.work_type = 'voluntary'
          and e.event_date >= m and e.event_date < m + interval '1 month') as voluntary,
      (select count(*) from public.records v where v.status = 'delivered'
          and v.delivery_date >= m and v.delivery_date < m + interval '1 month') as videos
    from generate_series(first_day::timestamp, this_month::timestamp, interval '1 month') m
  ),
  tallest as (select greatest(max(income), max(spending)) as amount from months),
  categories as (select category, sum(amount) as amount from recent group by category having sum(amount) > 0),
  everything as (select sum(amount) as amount from categories),
  checks as (
    select distinct on (v.record_id, v.platform) v.platform, v.views
      from public.video_metrics v
     order by v.record_id, v.platform, v.date_checked desc, v.created_at desc
  ),
  platforms as (select platform, sum(views) as views from checks group by platform having sum(views) > 0)
  select jsonb_build_object(
    'show_amounts', amounts,
    'currency_symbol', case when amounts then (select currency_symbol from public.settings) end,
    'locale', case when amounts then (select locale from public.settings) end,
    'months', (select jsonb_agg(jsonb_build_object(
        'month', to_char(month, 'YYYY-MM-DD'),
        'income', case when amounts then income else coalesce(ceil(100 * income / nullif(t.amount, 0)), 0) end,
        'spending', case when amounts then spending else coalesce(ceil(100 * spending / nullif(t.amount, 0)), 0) end,
        'events', events, 'voluntary', voluntary, 'videos', videos) order by month)
      from months, tallest t),
    'categories', (select coalesce(jsonb_agg(jsonb_build_object(
        'name', c.category,
        'amount', case when amounts then c.amount else greatest(round(100 * c.amount / e.amount), 1) end)
        order by c.amount desc, c.category), '[]')
      from categories c, everything e),
    'platforms', (select coalesce(jsonb_agg(jsonb_build_object('name', platform, 'views', views)
        order by views desc, platform), '[]') from platforms)
  ) into result;
  return result;
end $$;

revoke execute on function public.share_charts(boolean, boolean), public.stop_sharing_charts(),
  public.read_shared_charts(text) from public, anon, authenticated;
grant execute on function public.share_charts(boolean, boolean), public.stop_sharing_charts() to authenticated;
-- People with the link have no login.
grant usage on schema public to anon;
grant execute on function public.read_shared_charts(text) to anon, authenticated;

commit;
