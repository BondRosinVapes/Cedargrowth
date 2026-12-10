-- 0161: Hoodie pre-roll menus per store and the market series for the Sales
-- portal (BOND CRM parity: Pre-roll data tab, Vape data trend and brand tables).
-- Prepared only. Do not apply from CI. Apply by hand as one transaction:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-apply-0161.sql
-- Rollback: scripts/crm-rollback-0161.sql
--
-- Depends on 0150 (crm_seed_runs, market_intel.store_metrics). No seed rows.
-- No change to existing tables, functions or policies.
--
-- How the data flows. Pre-roll rows hang off a store_sales seed run. They can
-- only be attached while that run is still staged, so the named approver who
-- publishes the run (never the uploader, 0150 and 0151) publishes the pre-roll
-- menus with it. The market series (monthly rosin and vape totals, the brand
-- table) rides in the run's stats under the key "market" and is read only
-- from the latest published run.

do $$
begin
  if to_regclass('public.crm_seed_runs') is null or to_regclass('market_intel.store_metrics') is null then
    raise exception '0161 needs 0150 (crm_seed_runs and market_intel.store_metrics).';
  end if;
  if to_regclass('market_intel.store_prerolls') is not null then
    raise exception '0161 is already applied.';
  end if;
end $$;

create table market_intel.store_prerolls (
  run_id uuid not null references public.crm_seed_runs (id),
  license text not null check (char_length(license) between 1 and 80),
  brand text not null default 'cedargrowth' check (brand = 'cedargrowth'),
  menu_week date not null,
  skus integer not null check (skus >= 0),
  brands jsonb not null default '[]'::jsonb check (jsonb_typeof(brands) = 'array'),
  primary key (run_id, license)
);
comment on table market_intel.store_prerolls is
  'Hash, rosin and kief infused pre-roll listings per store from Hoodie store menus (menu listings, not sales). brands is [[name, skus], ...]. Visible only once its store_sales run is published.';

alter table market_intel.store_prerolls enable row level security;
alter table market_intel.store_prerolls force row level security;
revoke all on table market_intel.store_prerolls from public, anon, authenticated, service_role;

-- Attach pre-roll rows to a staged store_sales run. Replaces any rows already
-- attached to that run. Refuses once the run is published or rejected.
create or replace function public.crm_seed_attach_prerolls(p_run_id uuid, p_menu_week date, p_rows jsonb, p_actor text)
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_run public.crm_seed_runs%rowtype;
  v_count integer;
begin
  if p_actor is null or char_length(btrim(p_actor)) < 3 then
    raise exception 'An actor is required.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Rows must be a JSON array.';
  end if;
  select * into v_run from public.crm_seed_runs where id = p_run_id for update;
  if not found then
    raise exception 'Seed run not found.';
  end if;
  if v_run.kind <> 'store_sales' then
    raise exception 'Pre-rolls attach to a store_sales run only.';
  end if;
  if v_run.status <> 'staged' then
    raise exception 'The run is %; pre-rolls attach to a staged run only.', v_run.status;
  end if;
  delete from market_intel.store_prerolls where run_id = p_run_id;
  insert into market_intel.store_prerolls (run_id, license, menu_week, skus, brands)
  select p_run_id,
         public.crm_norm_license(r ->> 'license'),
         p_menu_week,
         greatest(0, coalesce((r ->> 'skus')::integer, 0)),
         coalesce(r -> 'brands', '[]'::jsonb)
  from jsonb_array_elements(p_rows) as r
  where public.crm_norm_license(r ->> 'license') is not null;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

create or replace function public.crm_store_prerolls_latest()
returns setof market_intel.store_prerolls
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select p.* from market_intel.store_prerolls p
  where p.run_id = (
    select r.id from public.crm_seed_runs r
    where r.kind = 'store_sales' and r.status = 'published'
    order by r.approved_at desc limit 1
  )
$$;

-- Market series from the latest published store_sales run: stats -> 'market'.
create or replace function public.crm_store_market_latest()
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select coalesce(
    (select jsonb_build_object('market', r.stats -> 'market', 'approvedAt', r.approved_at, 'runId', r.id)
     from public.crm_seed_runs r
     where r.kind = 'store_sales' and r.status = 'published'
     order by r.approved_at desc limit 1),
    '{}'::jsonb)
$$;

revoke all on function public.crm_seed_attach_prerolls(uuid, date, jsonb, text) from public, anon, authenticated;
revoke all on function public.crm_store_prerolls_latest() from public, anon, authenticated;
revoke all on function public.crm_store_market_latest() from public, anon, authenticated;
grant execute on function public.crm_seed_attach_prerolls(uuid, date, jsonb, text) to service_role;
grant execute on function public.crm_store_prerolls_latest() to service_role;
grant execute on function public.crm_store_market_latest() to service_role;
