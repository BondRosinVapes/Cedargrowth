-- Manual rollback for 0161. Drops the pre-roll table (and the pre-roll rows
-- attached to any run) and the three functions. Does not touch crm_seed_runs,
-- store_metrics, accounts or RLS on any other table. Back up
-- market_intel.store_prerolls first if its rows matter.
--   psql -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0161.sql

begin;

drop function if exists public.crm_store_market_latest();
drop function if exists public.crm_store_prerolls_latest();
drop function if exists public.crm_seed_attach_prerolls(uuid, date, jsonb, text);
drop table if exists market_intel.store_prerolls;

commit;
