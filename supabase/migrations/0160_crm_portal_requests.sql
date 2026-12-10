-- Portal help requests: search lookups and upgrade asks.
-- Prepared only. Do not apply from CI. Apply by hand as one transaction:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-apply-0160.sql
-- Rollback: scripts/crm-rollback-0160.sql
-- Depends on 0158 helpers (crm_portal_email, crm_portal_confirmed_self,
-- crm_portal_is_admin). The sales portal still sends requests when this
-- table is absent: the webhook is the live path and the insert is best-effort.
-- Insert is limited to REQUEST_TAB_EMAILS in src/lib/portals/model.ts.
-- No delete.

do $$
begin
  if to_regprocedure('auth.uid()') is null
     or to_regprocedure('public.crm_portal_email()') is null
     or to_regprocedure('public.crm_portal_confirmed_self()') is null
     or to_regprocedure('public.crm_portal_is_admin()') is null then
    raise exception '0160 needs auth.uid() and the 0158 portal helpers.';
  end if;
  if to_regclass('public.crm_portal_requests') is not null then
    raise exception '0160 is already applied.';
  end if;
end $$;

create table public.crm_portal_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid(),
  created_by_email text not null check (char_length(btrim(created_by_email)) between 3 and 320),
  kind text not null check (kind in ('upgrade', 'search')),
  area text check (area is null or char_length(btrim(area)) between 1 and 80),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  status text not null default 'new' check (status in ('new', 'reviewing', 'planned', 'done', 'declined'))
);

comment on table public.crm_portal_requests is 'Sales portal search and upgrade requests. Insert allowlist matches REQUEST_TAB_EMAILS.';

create index crm_portal_requests_created_by_idx on public.crm_portal_requests (created_by);
create index crm_portal_requests_created_at_idx on public.crm_portal_requests (created_at desc);

alter table public.crm_portal_requests enable row level security;
alter table public.crm_portal_requests force row level security;

revoke all on table public.crm_portal_requests from public, anon, authenticated, service_role;
grant select, insert, update on table public.crm_portal_requests to authenticated, service_role;

-- Same addresses as REQUEST_TAB_EMAILS, compared after crm_portal_email() lowercases.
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

create policy crm_portal_requests_select_own on public.crm_portal_requests
  for select to authenticated
  using (created_by = auth.uid());

create policy crm_portal_requests_admin_select on public.crm_portal_requests
  for select to authenticated
  using (public.crm_portal_is_admin());

create policy crm_portal_requests_admin_update on public.crm_portal_requests
  for update to authenticated
  using (public.crm_portal_is_admin())
  with check (public.crm_portal_is_admin());
