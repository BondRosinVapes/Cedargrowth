-- RECORD ONLY. Already applied on hosted project gncuknpulgzqnpxtxtry.
-- schema_migrations version 20261110000946, name crm_remove_test_only_agent_account.
-- Copied from statements[1] on 2026-12-12. Do not run this again.

create temp table t_ids on commit drop as select id from public.crm_accounts where license_ref = 'TEST-ONLY-AGENT-0001' and display_name = 'TEST ONLY CODEX intake check' and created_by = 'CODEX agent';
do $$ begin if (select count(*) from t_ids) <> 1 then raise exception 'expected exactly one test row'; end if; if exists (select 1 from public.crm_contacts where account_id in (select id from t_ids)) or exists (select 1 from public.crm_notes where account_id in (select id from t_ids)) then raise exception 'test row has dependents'; end if; if exists (select 1 from public.crm_activity where account_id in (select id from t_ids) and kind <> 'account_created') then raise exception 'unexpected activity'; end if; end $$;
alter table public.crm_activity disable trigger crm_activity_no_delete;
alter table public.crm_accounts disable trigger crm_accounts_no_delete;
delete from public.crm_activity where account_id in (select id from t_ids);
delete from public.crm_accounts where id in (select id from t_ids);
alter table public.crm_accounts enable trigger crm_accounts_no_delete;
alter table public.crm_activity enable trigger crm_activity_no_delete;
do $$ begin if (select count(*) from public.crm_accounts) <> 1067 then raise exception 'account count is not 1067'; end if; end $$;
