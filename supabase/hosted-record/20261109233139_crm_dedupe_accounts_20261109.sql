-- RECORD ONLY. Already applied on hosted project gncuknpulgzqnpxtxtry.
-- schema_migrations version 20261109233139, name crm_dedupe_accounts_20261109.
-- Copied from statements[1] on 2026-12-12. Do not run this again.

create temp table dup_ids on commit drop as select id from (select id, row_number() over (partition by lower(btrim(license_ref)) order by created_at, id) rn from public.crm_accounts where license_ref is not null) s where rn > 1;
do $$ declare n int; refs int; begin select count(*) into n from dup_ids; if n <> 913 then raise exception 'expected 913 duplicate rows, found %', n; end if; select (select count(*) from public.crm_contacts where account_id in (select id from dup_ids)) + (select count(*) from public.crm_notes where account_id in (select id from dup_ids)) + (select count(*) from public.crm_opportunities where account_id in (select id from dup_ids)) + (select count(*) from public.crm_tasks where account_id in (select id from dup_ids)) into refs; if refs <> 0 then raise exception 'duplicates are referenced by other records: %', refs; end if; if exists (select 1 from public.crm_activity where account_id in (select id from dup_ids) and kind <> 'account_created') then raise exception 'duplicates have non-creation activity'; end if; end $$;
alter table public.crm_activity disable trigger crm_activity_no_delete;
alter table public.crm_accounts disable trigger crm_accounts_no_delete;
delete from public.crm_activity where account_id in (select id from dup_ids);
delete from public.crm_accounts where id in (select id from dup_ids);
alter table public.crm_accounts enable trigger crm_accounts_no_delete;
alter table public.crm_activity enable trigger crm_activity_no_delete;
do $$ begin if (select count(*) from public.crm_accounts) <> 1067 then raise exception 'account count is not 1067'; end if; if (select count(distinct lower(btrim(license_ref))) from public.crm_accounts) <> 1067 then raise exception 'licenses not unique'; end if; end $$;
