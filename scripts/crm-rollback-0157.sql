-- Manual rollback for 0157. Drops only the tables that migration created.
-- Does not touch crm_accounts, crm_contacts, crm_activity or market data.
-- Run only after 0157 has been applied:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0157.sql

begin;

drop table if exists public.crm_field_activity;
drop table if exists public.crm_office_days;
drop table if exists public.crm_field_routes;
drop table if exists public.crm_sample_drops;
drop table if exists public.crm_portal_contacts;
drop table if exists public.crm_account_field;

commit;
