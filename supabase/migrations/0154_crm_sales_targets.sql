-- 0154: Sales targets with an admin-selectable metric.
-- Prepared only. Do not apply from CI. Apply by hand as one transaction through
-- scripts/crm-apply-0154.sql, only after review and Gary's call. Needs 0150.
-- No seed rows: no metric is chosen and no target is set by this migration.
-- No Bond objects. Nothing is sent.
--
-- 1. crm_target_metric_choices: append-only record of which metric an admin
--    made active, by whom and when. The latest row is the active metric.
-- 2. crm_sales_targets: one target per rep, metric, period (month or quarter)
--    and period start. Each row keeps its own metric, so changing the active
--    metric leaves older targets labelled with the metric they were set in.
--
-- The metric ids match src/lib/sales/targetMetrics.ts. Whether a metric has a
-- data source (and so an attainment) is decided in the app; invoiced revenue
-- is listed but has no source (Nabis invoices) and shows "no data source yet".
--
-- Access: both tables are closed to every API role (forced RLS, no grants).
-- The app reaches them only through the security definer functions below,
-- executable by service_role only. Who may choose a metric (admins) or set a
-- target (the sales manager or an admin) is checked in the app.

do $$
begin
  if to_regclass('public.crm_priority_settings') is null then
    raise exception '0154 needs 0150 (Sales portal slice 1) applied first.';
  end if;
  if to_regclass('public.crm_sales_targets') is not null then
    raise exception '0154 is already applied.';
  end if;
end $$;

create table public.crm_target_metric_choices (
  id uuid primary key default gen_random_uuid(),
  brand text not null default 'cedargrowth' check (brand = 'cedargrowth'),
  metric_id text not null check (metric_id in ('forecast_cents', 'deals_won', 'new_accounts', 'activities', 'samples', 'invoiced_revenue')),
  chosen_by text not null check (chosen_by ~ '^[^[:space:]@A-Z]+@[^[:space:]@A-Z]+$'),
  chosen_at timestamptz not null default now()
);
comment on table public.crm_target_metric_choices is
  'Active sales-target metric chosen by an admin, append only; the latest row is active. Not seeded.';
create index crm_target_metric_choices_at_idx on public.crm_target_metric_choices (chosen_at desc);

create table public.crm_sales_targets (
  id uuid primary key default gen_random_uuid(),
  brand text not null default 'cedargrowth' check (brand = 'cedargrowth'),
  rep_email text not null check (rep_email ~ '^[^[:space:]@A-Z]+@[^[:space:]@A-Z]+$'),
  metric_id text not null check (metric_id in ('forecast_cents', 'deals_won', 'new_accounts', 'activities', 'samples', 'invoiced_revenue')),
  period text not null check (period in ('month', 'quarter')),
  period_start date not null check (
    extract(day from period_start) = 1
    and (period = 'month' or extract(month from period_start) in (1, 4, 7, 10))
  ),
  target_value bigint not null check (target_value between 0 and 1000000000000),
  set_by text not null check (set_by ~ '^[^[:space:]@A-Z]+@[^[:space:]@A-Z]+$'),
  set_at timestamptz not null default now(),
  updated_by text not null check (updated_by ~ '^[^[:space:]@A-Z]+@[^[:space:]@A-Z]+$'),
  updated_at timestamptz not null default now(),
  unique (brand, rep_email, metric_id, period, period_start)
);
comment on table public.crm_sales_targets is
  'Per-rep sales targets by metric and period (month or quarter). Each row keeps its metric. Not seeded.';
create index crm_sales_targets_period_idx on public.crm_sales_targets (period, period_start);

create function public.crm_target_choices_append_only()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  raise exception 'crm_target_metric_choices rows cannot be changed or deleted.';
end
$$;
revoke all on function public.crm_target_choices_append_only() from public, anon, authenticated, service_role;
create trigger crm_target_metric_choices_append_only before update or delete on public.crm_target_metric_choices
  for each row execute function public.crm_target_choices_append_only();

alter table public.crm_target_metric_choices enable row level security;
alter table public.crm_target_metric_choices force row level security;
alter table public.crm_sales_targets enable row level security;
alter table public.crm_sales_targets force row level security;
revoke all on table public.crm_target_metric_choices, public.crm_sales_targets from public, anon, authenticated, service_role;

create function public.crm_target_row(r public.crm_sales_targets)
returns jsonb
language sql
immutable
set search_path = pg_catalog
as $$
  select pg_catalog.jsonb_build_object(
    'id', r.id, 'rep_email', r.rep_email, 'metric_id', r.metric_id, 'period', r.period,
    'period_start', r.period_start, 'target_value', r.target_value,
    'set_by', r.set_by, 'set_at', r.set_at, 'updated_by', r.updated_by, 'updated_at', r.updated_at
  )
$$;
revoke all on function public.crm_target_row(public.crm_sales_targets) from public, anon, authenticated, service_role;

-- Active metric, recent choices, and every target for one period.
create function public.crm_targets_state(p_period text, p_start date)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select pg_catalog.jsonb_build_object(
    'active', (
      select pg_catalog.jsonb_build_object('metric_id', c.metric_id, 'chosen_by', c.chosen_by, 'chosen_at', c.chosen_at)
      from public.crm_target_metric_choices c order by c.chosen_at desc, c.id limit 1
    ),
    'choices', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('metric_id', x.metric_id, 'chosen_by', x.chosen_by, 'chosen_at', x.chosen_at) order by x.chosen_at desc)
      from (select * from public.crm_target_metric_choices order by chosen_at desc limit 20) x
    ), '[]'::jsonb),
    'targets', coalesce((
      select pg_catalog.jsonb_agg(public.crm_target_row(t) order by t.rep_email, t.metric_id)
      from public.crm_sales_targets t
      where t.brand = 'cedargrowth' and t.period = p_period and t.period_start = p_start
    ), '[]'::jsonb)
  )
$$;

create function public.crm_target_choose_metric(p_metric text, p_actor text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  insert into public.crm_target_metric_choices (metric_id, chosen_by) values (p_metric, pg_catalog.lower(p_actor));
  return true;
end
$$;

-- Sets (or changes) one rep's target for one metric and period.
create function public.crm_target_set(p_rep text, p_metric text, p_period text, p_start date, p_value bigint, p_actor text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v public.crm_sales_targets;
begin
  insert into public.crm_sales_targets (rep_email, metric_id, period, period_start, target_value, set_by, updated_by)
  values (pg_catalog.lower(p_rep), p_metric, p_period, p_start, p_value, pg_catalog.lower(p_actor), pg_catalog.lower(p_actor))
  on conflict (brand, rep_email, metric_id, period, period_start)
  do update set target_value = excluded.target_value, updated_by = excluded.updated_by, updated_at = pg_catalog.now()
  returning * into v;
  return public.crm_target_row(v);
end
$$;

revoke all on function public.crm_targets_state(text, date) from public, anon, authenticated;
revoke all on function public.crm_target_choose_metric(text, text) from public, anon, authenticated;
revoke all on function public.crm_target_set(text, text, text, date, bigint, text) from public, anon, authenticated;
grant execute on function public.crm_targets_state(text, date) to service_role;
grant execute on function public.crm_target_choose_metric(text, text) to service_role;
grant execute on function public.crm_target_set(text, text, text, date, bigint, text) to service_role;

do $$
begin
  if has_table_privilege('service_role', 'public.crm_sales_targets', 'select')
     or has_table_privilege('authenticated', 'public.crm_sales_targets', 'select')
     or has_table_privilege('anon', 'public.crm_target_metric_choices', 'select')
     or has_function_privilege('anon', 'public.crm_targets_state(text,date)', 'execute')
     or has_function_privilege('authenticated', 'public.crm_target_set(text,text,text,date,bigint,text)', 'execute')
     or not has_function_privilege('service_role', 'public.crm_target_choose_metric(text,text)', 'execute') then
    raise exception '0154 grants are wrong.';
  end if;
end $$;
