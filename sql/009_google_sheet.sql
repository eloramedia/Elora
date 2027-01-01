-- A one-way record in the admin's own Google Sheet. The sheet asks the sheet-record function for the rows, so the
-- app never gets access to a Google account. Only adds. Run after 005_clients_and_events.sql.
begin;

-- The sheet is connected only while this row exists.
create table public.sheet_link (
  id           int primary key default 1 check (id = 1),
  token        text not null,
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  last_read_at timestamptz
);
alter table public.sheet_link enable row level security;
revoke all on public.sheet_link from anon, authenticated;
grant select on public.sheet_link to authenticated;
grant select, insert, update, delete on public.sheet_link to service_role;
create policy "sheet link: admin reads" on public.sheet_link for select to authenticated
  using ((select public.has_role('admin')));

-- Connects the sheet, or makes a new key, which stops the old one. The activity log never holds the key.
create function public.connect_sheet()
returns void language plpgsql security definer set search_path = '' as $$
declare fresh text := replace(gen_random_uuid()::text, '-', '');
begin
  if not public.has_role('admin') then raise exception 'Only an admin can connect the Google Sheet'; end if;
  perform pg_advisory_xact_lock(hashtext('elora_sheet_link'));
  update public.sheet_link set token = fresh, last_read_at = null where id = 1;
  if found then
    insert into public.activity_log (user_id, action, table_name, row_id, changed_fields)
    values (auth.uid(), 'updated', 'sheet_link', '1', '{"link": {"old": "Old key", "new": "New key"}}');
  else
    insert into public.sheet_link (token, created_by) values (fresh, auth.uid());
    insert into public.activity_log (user_id, action, table_name, row_id, changed_fields)
    values (auth.uid(), 'created', 'sheet_link', '1', '{}');
  end if;
end $$;

create function public.disconnect_sheet()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role('admin') then raise exception 'Only an admin can connect the Google Sheet'; end if;
  delete from public.sheet_link where id = 1;
  if found then
    insert into public.activity_log (user_id, action, table_name, row_id, changed_fields)
    values (auth.uid(), 'deleted', 'sheet_link', '1', '{}');
  end if;
end $$;

-- The rows for one tab, headings first. Empty when the key is wrong. Only the sheet-record function may call it.
create function public.read_sheet(sheet_token text, part text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  headings jsonb;
  lines    jsonb;
begin
  update public.sheet_link l set last_read_at = now() where l.token = sheet_token;
  if not found then return null; end if;

  if part = 'events' then
    headings := '["First day","Last day","Event","Client","Work","Location","Fee charged","Received","Still owed","Costs","Profit","Notes"]';
    select jsonb_agg(jsonb_build_array(p.event_date, p.end_date, p.title, p.client_name,
        case when p.work_type = 'voluntary' then 'Voluntary' else 'Paid event' end, e.location, p.fee_charged,
        r.received, greatest(p.fee_charged - r.received, 0), p.fee_charged - p.profit,
        case when p.work_type = 'voluntary' then null else p.profit end, e.notes) order by p.event_date desc, p.title)
      into lines
      from public.event_profit p
      join public.events e on e.id = p.event_id
      cross join lateral (select coalesce(sum(c.amount), 0) as received
                            from public.client_payments c where c.event_id = p.event_id) r;
  elsif part = 'payments' then
    headings := '["Date","Event","Client","Amount received","Notes"]';
    select jsonb_agg(jsonb_build_array(p.paid_on, e.title, c.name, p.amount, p.notes) order by p.paid_on desc, p.created_at desc)
      into lines
      from public.client_payments p
      join public.events e on e.id = p.event_id
      left join public.clients c on c.id = e.client_id;
  elsif part = 'jobs' then
    headings := '["Date","Team member","Job","Event","Client","Task","Hours","Pay","Status","Paid on","Notes"]';
    select jsonb_agg(jsonb_build_array(a.date_done, coalesce(nullif(btrim(w.full_name), ''), w.email),
        initcap(a.job_role::text), e.title, c.name, a.task_description, a.hours_worked, a.pay_amount,
        initcap(a.pay_status::text), a.paid_date, a.notes) order by a.date_done desc, a.created_at desc)
      into lines
      from public.assignments a
      join public.events e on e.id = a.event_id
      join public.profiles w on w.id = a.team_member_id
      left join public.clients c on c.id = e.client_id;
  elsif part = 'videos' then
    headings := '["Video","Event","Client","Status","Shot on","Delivered on","Views","Likes","Comments","Shares","Notes"]';
    select jsonb_agg(jsonb_build_array(v.title, e.title, c.name, initcap(v.status::text), v.shoot_date, v.delivery_date,
        n.views, n.likes, n.comments, n.shares, v.notes)
        order by coalesce(v.delivery_date, v.shoot_date) desc nulls last, v.title)
      into lines
      from public.records v
      left join public.events e on e.id = v.event_id
      left join public.clients c on c.id = e.client_id
      cross join lateral (
        -- Running totals, so only the newest check on each platform counts.
        select sum(k.views) as views, sum(k.likes) as likes, sum(k.comments) as comments, sum(k.shares) as shares
          from (select distinct on (m.platform) m.* from public.video_metrics m where m.record_id = v.id
                 order by m.platform, m.date_checked desc, m.created_at desc) k) n;
  else
    -- "spending" is the same list with only the money that went out.
    headings := case when part = 'spending'
      then '["Date","Type","Category","Amount","Event","Client","Person","Status","Details"]'::jsonb
      else '["Date","Type","Name or category","Fee charged","Money received","Money spent","Event","Client","Person","Status","Details"]'
    end;
    with people as (
      select id, coalesce(nullif(btrim(full_name), ''), email) as name from public.profiles
    ),
    everything as (
      select x.date as day, 'Expense' as type, initcap(x.category::text) as name, null::numeric as fee,
             null::numeric as money_in, x.amount as money_out, x.event_id, coalesce(x.paid_by, x.created_by) as person,
             null as status, x.notes as details, x.created_at
        from public.expenses x
      union all
      select p.purchase_date, 'Purchase', p.item, null, null, p.cost, p.event_id, coalesce(p.assigned_to, p.created_by),
             null, p.vendor, p.created_at from public.purchases p
      union all
      select l.date, 'Logistics', initcap(l.type::text), null, null, l.amount, l.event_id, l.created_by,
             null, l.description, l.created_at from public.logistics l
      union all
      select a.date_done, 'Team job', initcap(a.job_role::text), null, null, a.pay_amount, a.event_id, a.team_member_id,
             initcap(a.pay_status::text), a.task_description, a.created_at from public.assignments a
      union all
      select e.event_date, 'Event', case when e.work_type = 'voluntary' then 'Voluntary' else 'Paid event' end,
             e.fee_charged, null, null, e.id, null, null, e.notes, e.created_at
        from public.events e where part <> 'spending'
      union all
      select c.paid_on, 'Client payment', null, null, c.amount, null, c.event_id, null, null, c.notes, c.created_at
        from public.client_payments c where part <> 'spending'
      union all
      select coalesce(v.delivery_date, v.shoot_date), 'Video', v.title, null, null, null, v.event_id, null,
             initcap(v.status::text), v.notes, v.created_at from public.records v where part <> 'spending'
      union all
      -- Shown with its price in words, because the app never counts subscriptions as spending.
      select s.start_date, 'Subscription', s.tool_name, null, null, null, null, null, initcap(s.status::text),
             concat_ws(', ', s.plan, s.cost || ' ' || s.billing_cycle::text), s.created_at
        from public.subscriptions s where part <> 'spending'
    )
    select jsonb_agg(case when part = 'spending'
        then jsonb_build_array(x.day, x.type, x.name, x.money_out, e.title, c.name, w.name, x.status, x.details)
        else jsonb_build_array(x.day, x.type, x.name, x.fee, x.money_in, x.money_out, e.title, c.name, w.name, x.status, x.details)
        end order by x.day desc nulls last, x.created_at desc)
      into lines
      from everything x
      left join public.events e on e.id = x.event_id
      left join public.clients c on c.id = e.client_id
      left join people w on w.id = x.person;
  end if;
  return jsonb_build_array(headings) || coalesce(lines, '[]');
end $$;

revoke execute on function public.connect_sheet(), public.disconnect_sheet(), public.read_sheet(text, text)
  from public, anon, authenticated;
grant execute on function public.connect_sheet(), public.disconnect_sheet() to authenticated;
grant execute on function public.read_sheet(text, text) to service_role;

commit;
