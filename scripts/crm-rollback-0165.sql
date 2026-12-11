-- Manual rollback for 0165. Copies the requests (with their portal) into a
-- backup table, puts back the 0160 insert policy and drops the portal column.
-- Upgrade requests filed by people outside the 0160 allowlist stay in the
-- table; only new inserts are limited again.
--   psql -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0165.sql

begin;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'crm_portal_requests' and column_name = 'portal'
  ) then
    raise exception '0165 is not applied.';
  end if;
  if to_regclass('public.crm_portal_requests_0165_backup') is not null then
    raise exception '0165 backup table already exists.';
  end if;
end $$;

create table public.crm_portal_requests_0165_backup as table public.crm_portal_requests;
alter table public.crm_portal_requests_0165_backup enable row level security;
alter table public.crm_portal_requests_0165_backup force row level security;
revoke all on table public.crm_portal_requests_0165_backup from public, anon, authenticated, service_role;

drop policy crm_portal_requests_insert on public.crm_portal_requests;
create policy crm_portal_requests_insert on public.crm_portal_requests
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and pg_catalog.lower(pg_catalog.btrim(created_by_email)) = public.crm_portal_email()
    and public.crm_portal_confirmed_self()
    and public.crm_portal_email() in (
      'gary@cedargrowthco.com',
      'nick@cedargrowthco.com',
      'thomas@cedargrowthco.com',
      'kevin@cedargrowthco.com',
      'ops@cedargrowthco.com'
    )
  );

alter table public.crm_portal_requests drop column portal;

commit;
