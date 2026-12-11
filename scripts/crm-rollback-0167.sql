-- Manual rollback for 0167. Copies the farms and producers (with any
-- addresses Purchasing added) into a backup table, then drops the table.
-- Purchasing routes keep their stops but show "Farm" for each name.
--   psql -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0167.sql

begin;

do $$
begin
  if to_regclass('public.crm_producers') is null then
    raise exception '0167 is not applied.';
  end if;
  if to_regclass('public.crm_producers_0167_backup') is not null then
    raise exception '0167 backup table already exists.';
  end if;
end $$;

create table public.crm_producers_0167_backup as table public.crm_producers;
alter table public.crm_producers_0167_backup enable row level security;
alter table public.crm_producers_0167_backup force row level security;
revoke all on table public.crm_producers_0167_backup from public, anon, authenticated, service_role;

drop table public.crm_producers;

commit;
