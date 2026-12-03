-- Manual rollback for 0152. Run only if 0152 must be removed, after a backup
-- (this deletes every purchasing inquiry row).
-- psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0152.sql

begin;

drop function if exists public.crm_purchasing_update(uuid, jsonb, text);
drop function if exists public.crm_purchasing_create(jsonb, text);
drop function if exists public.crm_purchasing_get(uuid);
drop function if exists public.crm_purchasing_list();
drop function if exists public.crm_purchasing_row(public.crm_purchasing_inquiries);
drop table if exists public.crm_purchasing_inquiries;

commit;
