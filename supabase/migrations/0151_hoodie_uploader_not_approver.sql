-- 0151: the older Hoodie import path (0142) also refuses self-approval, and a
-- read-only market data state for the CRM territory label.
-- Prepared only. Do not apply from CI. Apply by hand as one transaction through
-- scripts/crm-apply-0151.sql, only after review and Gary's call.
-- No seed rows. No cron. No account writes. No Bond objects.
--
-- Gap E2: public.hoodie_publish_import (0142) only required an email-shaped
-- approver; it never compared the approver with the uploader. The 0150 seed
-- path already enforces approved_by <> uploaded_by by a check constraint.
-- This file:
--   1. renames the 0142 function to hoodie_publish_import_core and revokes it
--      from every API role;
--   2. puts a wrapper with the original name and signature in front of it that
--      refuses when the approver is the uploader (case and space insensitive);
--   3. adds a trigger backstop on market_intel.hoodie_import_runs that refuses
--      a NEW approval by the uploader. Existing rows are not rewritten or
--      re-checked, so a historical self-approved run (if any) stays readable
--      and can still be superseded;
--   4. adds public.crm_market_data_state(): counts and dates only.

do $$
begin
  if to_regprocedure('public.hoodie_publish_import(uuid,text)') is null
     or to_regclass('market_intel.hoodie_import_runs') is null then
    raise exception '0151 needs 0142 applied first.';
  end if;
  if to_regclass('public.crm_seed_runs') is null then
    raise exception '0151 needs 0150 applied first.';
  end if;
  if to_regprocedure('public.hoodie_publish_import_core(uuid,text)') is not null then
    raise exception '0151 is already applied.';
  end if;
end $$;

alter function public.hoodie_publish_import(uuid, text) rename to hoodie_publish_import_core;
revoke all on function public.hoodie_publish_import_core(uuid, text) from public, anon, authenticated, service_role;
comment on function public.hoodie_publish_import_core(uuid, text) is
  '0142 publish body. Not callable by API roles since 0151; reached only through public.hoodie_publish_import, which refuses self-approval.';

create function public.hoodie_publish_import(p_run_id uuid, p_approved_by text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_status text;
  v_uploaded_by text;
begin
  select status, uploaded_by into v_status, v_uploaded_by
  from market_intel.hoodie_import_runs
  where id = p_run_id;
  -- A file that is already published returns the core's idempotent answer.
  if found and v_status <> 'published'
     and pg_catalog.lower(pg_catalog.btrim(coalesce(p_approved_by, ''))) = pg_catalog.lower(pg_catalog.btrim(v_uploaded_by)) then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'published', false,
      'run_id', p_run_id,
      'reason', 'The uploader cannot approve their own file. A different named staff person has to publish it.'
    );
  end if;
  return public.hoodie_publish_import_core(p_run_id, p_approved_by);
end
$$;
comment on function public.hoodie_publish_import(uuid, text) is
  'Q-B1 PENDING. 0151 wrapper: refuses when the approver uploaded the file, then publishes through hoodie_publish_import_core.';
revoke all on function public.hoodie_publish_import(uuid, text) from public, anon, authenticated;
grant execute on function public.hoodie_publish_import(uuid, text) to service_role;

create function market_intel.hoodie_runs_refuse_self_approval()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if new.approved_by is not null
     and new.approved_by is distinct from (case when tg_op = 'UPDATE' then old.approved_by else null end)
     and pg_catalog.lower(pg_catalog.btrim(new.approved_by)) = pg_catalog.lower(pg_catalog.btrim(new.uploaded_by)) then
    raise exception 'The uploader cannot approve their own Hoodie file.' using errcode = 'check_violation';
  end if;
  return new;
end
$$;
revoke all on function market_intel.hoodie_runs_refuse_self_approval() from public, anon, authenticated, service_role;

create trigger hoodie_runs_refuse_self_approval
before insert or update of approved_by on market_intel.hoodie_import_runs
for each row execute function market_intel.hoodie_runs_refuse_self_approval();

create function public.crm_market_data_state()
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select pg_catalog.jsonb_build_object(
    'hoodie_published_at', (select pg_catalog.max(approved_at) from market_intel.hoodie_import_runs where brand = 'cedargrowth' and status = 'published'),
    'hoodie_staged', (select pg_catalog.count(*) from market_intel.hoodie_import_runs where brand = 'cedargrowth' and status in ('staged', 'validated')),
    'seed_published_at', (select pg_catalog.max(approved_at) from public.crm_seed_runs where brand = 'cedargrowth' and kind = 'store_sales' and status = 'published'),
    'seed_staged', (select pg_catalog.count(*) from public.crm_seed_runs where brand = 'cedargrowth' and kind = 'store_sales' and status = 'staged')
  )
$$;
comment on function public.crm_market_data_state() is
  'Counts and latest publish dates of CedarGrowth Hoodie files (0142 runs and 0150 store_sales seed runs). No market numbers.';
revoke all on function public.crm_market_data_state() from public, anon, authenticated;
grant execute on function public.crm_market_data_state() to service_role;

-- Postcheck: API roles keep no access to market_intel and cannot call the core.
do $$
begin
  if has_function_privilege('service_role', 'public.hoodie_publish_import_core(uuid,text)', 'execute')
     or has_function_privilege('anon', 'public.hoodie_publish_import(uuid,text)', 'execute')
     or has_function_privilege('authenticated', 'public.hoodie_publish_import(uuid,text)', 'execute')
     or not has_function_privilege('service_role', 'public.hoodie_publish_import(uuid,text)', 'execute')
     or not has_function_privilege('service_role', 'public.crm_market_data_state()', 'execute')
     or has_function_privilege('anon', 'public.crm_market_data_state()', 'execute') then
    raise exception '0151 function grants are wrong.';
  end if;
  if has_schema_privilege('service_role', 'market_intel', 'usage') then
    raise exception '0151 found market_intel schema usage granted to service_role.';
  end if;
end $$;
