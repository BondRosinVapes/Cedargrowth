-- Manual rollback for 0164. Copies the districts into a backup table, then
-- removes the trigger, the two functions and the districts table. Store
-- assignments (assigned_rep) are left as they are; clear them by hand if
-- wanted, after backing up the rows.
--   psql -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0164.sql

begin;

do $$
begin
  if to_regclass('public.crm_rep_territories') is null then
    raise exception '0164 is not applied.';
  end if;
  if to_regclass('public.crm_rep_territories_0164_backup') is not null then
    raise exception '0164 backup table already exists.';
  end if;
end $$;

create table public.crm_rep_territories_0164_backup as table public.crm_rep_territories;
alter table public.crm_rep_territories_0164_backup enable row level security;
alter table public.crm_rep_territories_0164_backup force row level security;
revoke all on table public.crm_rep_territories_0164_backup from public, anon, authenticated, service_role;

drop trigger if exists crm_accounts_fill_rep_from_territory on public.crm_accounts;
drop function if exists crm_private.fill_rep_from_territory();
drop function if exists public.crm_assign_territory(text, text[], text);
drop function if exists public.crm_unassign_territory(text, text);
drop table public.crm_rep_territories;

commit;
