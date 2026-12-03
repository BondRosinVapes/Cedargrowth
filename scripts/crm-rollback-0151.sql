-- Manual rollback for 0151. Run only if 0151 must be removed, after a backup.
-- psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0151.sql
-- Restores the 0142 publish function under its own name with its 0142 grants.

begin;

drop function if exists public.crm_market_data_state();
drop trigger if exists hoodie_runs_refuse_self_approval on market_intel.hoodie_import_runs;
drop function if exists market_intel.hoodie_runs_refuse_self_approval();
drop function if exists public.hoodie_publish_import(uuid, text);
alter function public.hoodie_publish_import_core(uuid, text) rename to hoodie_publish_import;
revoke all on function public.hoodie_publish_import(uuid, text) from public, anon, authenticated;
grant execute on function public.hoodie_publish_import(uuid, text) to service_role;
comment on function public.hoodie_publish_import(uuid, text) is
  'Q-B1 PENDING. Publishes one staged file after a named staff approver. Upserts on natural keys. A second call keeps the original approver and time. Does not create accounts.';

commit;
