-- Manual rollback for 0160. Copies every row into a backup table, then
-- drops the policies and the live table. Does not touch 0158 helpers.
-- Run only after 0160 has been applied:
--   psql -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0160.sql
--
-- One transaction. If any statement fails, the live table stays.
-- The backup is kept. Drop or rename it before rolling back again.

begin;

do $$
begin
  if to_regclass('public.crm_portal_requests') is null then
    raise exception '0160 is not applied.';
  end if;
  if to_regclass('public.crm_portal_requests_0160_backup') is not null then
    raise exception '0160 backup table already exists.';
  end if;
end $$;

create table public.crm_portal_requests_0160_backup as table public.crm_portal_requests;
alter table public.crm_portal_requests_0160_backup enable row level security;
alter table public.crm_portal_requests_0160_backup force row level security;
revoke all on table public.crm_portal_requests_0160_backup from public, anon, authenticated;

drop policy if exists crm_portal_requests_insert on public.crm_portal_requests;
drop policy if exists crm_portal_requests_select_own on public.crm_portal_requests;
drop policy if exists crm_portal_requests_admin_select on public.crm_portal_requests;
drop policy if exists crm_portal_requests_admin_update on public.crm_portal_requests;

drop table public.crm_portal_requests;

commit;
