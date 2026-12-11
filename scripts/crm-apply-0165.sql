-- Apply 0165 as one transaction. Prepared only. Do not apply from CI.
-- Needs 0160 and the 0158 helpers. Needs Gary's approval before any hosted apply.

begin;

-- 0165: CRM Upgrade Requests per portal (Gary, Dec 10 2026).
-- Apply as one transaction: psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-apply-0165.sql
-- Rollback: scripts/crm-rollback-0165.sql
-- 1. crm_portal_requests.portal: which portal an upgrade request is for
--    (sales, purchasing, marketing, admin). Null for search requests and for
--    rows sent before 0165.
-- 2. The insert policy (Gary, Dec 11 2026):
--    Search requests: anyone signed in to a portal (the 0160 allowlist, the
--      sales manager, salespeople, Purchasing and Marketing staff, admins).
--    Upgrade requests, by portal:
--      sales:      the sales manager (0158 helper) and admins
--      purchasing: ben@, thomas@ and admins
--      marketing:  robyn@, torrie@ and admins
--      admin:      admins only
--    Rows with no portal (older clients) stay allowed for the 0160 allowlist.
--    Same rule as upgradePortalsFor in src/lib/portals/model.ts.
-- Select and update policies are unchanged. RLS stays forced. No grants change.

do $$
begin
  if to_regclass('public.crm_portal_requests') is null
     or to_regprocedure('public.crm_portal_is_admin()') is null
     or to_regprocedure('public.crm_portal_is_sales_manager()') is null
     or to_regprocedure('public.crm_portal_is_salesperson()') is null then
    raise exception '0165 needs 0160 and the 0158 portal helpers.';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'crm_portal_requests' and column_name = 'portal'
  ) then
    raise exception '0165 is already applied.';
  end if;
end
$$;

alter table public.crm_portal_requests
  add column portal text check (portal is null or portal in ('sales', 'purchasing', 'marketing', 'admin'));

comment on column public.crm_portal_requests.portal is 'Portal an upgrade request is for. Null for search requests and rows before 0165.';

drop policy crm_portal_requests_insert on public.crm_portal_requests;

create policy crm_portal_requests_insert on public.crm_portal_requests
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and pg_catalog.lower(pg_catalog.btrim(created_by_email)) = public.crm_portal_email()
    and public.crm_portal_confirmed_self()
    and (
      -- Older clients: no portal, the 0160 allowlist.
      portal is null and public.crm_portal_email() in (
        'gary@cedargrowthco.com',
        'nick@cedargrowthco.com',
        'thomas@cedargrowthco.com',
        'kevin@cedargrowthco.com',
        'ops@cedargrowthco.com'
      )
      -- Search requests: anyone signed in to a portal.
      or kind = 'search' and (
        public.crm_portal_is_admin()
        or public.crm_portal_is_sales_manager()
        or public.crm_portal_is_salesperson()
        or public.crm_portal_email() in ('ben@cedargrowthco.com', 'robyn@cedargrowthco.com', 'torrie@cedargrowthco.com')
      )
      -- Upgrade requests: by portal.
      or kind = 'upgrade' and (
        public.crm_portal_is_admin() and portal is not null
        or portal = 'sales' and public.crm_portal_is_sales_manager()
        or portal = 'purchasing' and public.crm_portal_email() in ('ben@cedargrowthco.com', 'thomas@cedargrowthco.com')
        or portal = 'marketing' and public.crm_portal_email() in ('robyn@cedargrowthco.com', 'torrie@cedargrowthco.com')
      )
    )
  );

commit;
