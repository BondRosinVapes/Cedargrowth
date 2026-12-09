-- Row policies for the Sales portal field tables created in 0157.
-- 0157 turned RLS on and granted only service_role, with no policies. A later
-- grant to authenticated would have shown every row. This file adds the
-- policies and the authenticated grants they need.
-- Prepared only. Do not apply from CI. Apply by hand:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-apply-0158.sql
-- Rollback: scripts/crm-rollback-0158.sql
-- Does not change 0157 or earlier files. No seed. No Bond objects.
-- service_role bypasses RLS (the app still filters with filterAccountsForViewer).
-- Two helpers are SECURITY DEFINER because crm_accounts and
-- crm_sales_memberships have no authenticated policies, so an invoker read
-- would see nothing. search_path is pinned. They return a boolean, not a row.

do $$
begin
  if to_regprocedure('auth.jwt()') is null or to_regprocedure('auth.uid()') is null then
    raise exception '0158 needs auth.jwt() and auth.uid().';
  end if;
  if to_regclass('public.crm_account_field') is null
     or to_regclass('public.crm_portal_contacts') is null
     or to_regclass('public.crm_sample_drops') is null
     or to_regclass('public.crm_field_routes') is null
     or to_regclass('public.crm_office_days') is null
     or to_regclass('public.crm_field_activity') is null
     or to_regclass('public.crm_accounts') is null
     or to_regclass('public.crm_sales_memberships') is null then
    raise exception '0158 needs 0122 and 0157.';
  end if;
  if to_regprocedure('public.crm_portal_email()') is not null then
    raise exception '0158 is already applied.';
  end if;
end $$;

create function public.crm_portal_email()
returns text
language sql
stable
security invoker
set search_path = public, pg_catalog
as $$
  select nullif(lower(btrim(coalesce(auth.jwt() ->> 'email', ''))), '')
$$;

create function public.crm_portal_is_admin()
returns boolean
language sql
stable
security invoker
set search_path = public, pg_catalog
as $$
  select public.crm_portal_email() in (
    'gary@cedargrowthco.com',
    'kevin@cedargrowthco.com',
    'ops@cedargrowthco.com'
  )
$$;

create function public.crm_portal_is_sales_manager()
returns boolean
language sql
stable
security invoker
set search_path = public, pg_catalog
as $$
  select public.crm_portal_email() = 'nick@cedargrowthco.com'
$$;

create function public.crm_portal_is_salesperson()
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (
    select 1
    from public.crm_sales_memberships m
    where m.auth_user_id = auth.uid()
      and m.brand = 'cedargrowth'
      and m.revoked_at is null
      and m.desk_role in ('salesperson', 'administrator')
  )
$$;

create function public.crm_portal_owns_account(p_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select public.crm_portal_is_salesperson()
    and p_account_id is not null
    and exists (
      select 1
      from public.crm_accounts a
      where a.id = p_account_id
        and a.brand = 'cedargrowth'
        and lower(btrim(coalesce(a.assigned_rep, ''))) = public.crm_portal_email()
    )
$$;

revoke all on function public.crm_portal_email() from public, anon, authenticated;
revoke all on function public.crm_portal_is_admin() from public, anon, authenticated;
revoke all on function public.crm_portal_is_sales_manager() from public, anon, authenticated;
revoke all on function public.crm_portal_is_salesperson() from public, anon, authenticated;
revoke all on function public.crm_portal_owns_account(uuid) from public, anon, authenticated;
grant execute on function public.crm_portal_email() to authenticated, service_role;
grant execute on function public.crm_portal_is_admin() to authenticated, service_role;
grant execute on function public.crm_portal_is_sales_manager() to authenticated, service_role;
grant execute on function public.crm_portal_is_salesperson() to authenticated, service_role;
grant execute on function public.crm_portal_owns_account(uuid) to authenticated, service_role;

comment on function public.crm_portal_email() is 'Lowercased email from the verified JWT. Invoker. Not a grant of access by itself.';
comment on function public.crm_portal_is_admin() is 'Portal admins: gary@, kevin@, ops@ only.';
comment on function public.crm_portal_is_sales_manager() is 'Sales manager: nick@ only. Not an admin.';
comment on function public.crm_portal_is_salesperson() is 'Active CedarGrowth salesperson or CRM desk administrator membership. Definer because memberships are not readable by authenticated. search_path pinned.';
comment on function public.crm_portal_owns_account(uuid) is 'True when the caller is a salesperson and assigned_rep on that CedarGrowth account is their email. Definer because crm_accounts has no authenticated policy. Returns a boolean only.';

-- Authenticated may reach the tables. Policies decide the rows. Anon stays revoked.
grant select, insert, update on table public.crm_account_field to authenticated;
grant select, insert, update on table public.crm_portal_contacts to authenticated;
grant select, insert, update on table public.crm_sample_drops to authenticated;
grant select, insert, update on table public.crm_field_routes to authenticated;
grant select, insert, update on table public.crm_office_days to authenticated;
grant select, insert, update on table public.crm_field_activity to authenticated;

create policy crm_account_field_admin on public.crm_account_field
  for all to authenticated
  using (public.crm_portal_is_admin())
  with check (public.crm_portal_is_admin());
create policy crm_account_field_manager on public.crm_account_field
  for all to authenticated
  using (public.crm_portal_is_sales_manager() and brand = 'cedargrowth')
  with check (public.crm_portal_is_sales_manager() and brand = 'cedargrowth');
create policy crm_account_field_owner on public.crm_account_field
  for all to authenticated
  using (public.crm_portal_owns_account(account_id))
  with check (public.crm_portal_owns_account(account_id));

create policy crm_portal_contacts_admin on public.crm_portal_contacts
  for all to authenticated
  using (public.crm_portal_is_admin())
  with check (public.crm_portal_is_admin());
create policy crm_portal_contacts_manager on public.crm_portal_contacts
  for all to authenticated
  using (public.crm_portal_is_sales_manager() and brand = 'cedargrowth')
  with check (public.crm_portal_is_sales_manager() and brand = 'cedargrowth');
create policy crm_portal_contacts_owner on public.crm_portal_contacts
  for all to authenticated
  using (public.crm_portal_owns_account(account_id))
  with check (public.crm_portal_owns_account(account_id));

create policy crm_sample_drops_admin on public.crm_sample_drops
  for all to authenticated
  using (public.crm_portal_is_admin())
  with check (public.crm_portal_is_admin());
create policy crm_sample_drops_manager on public.crm_sample_drops
  for all to authenticated
  using (public.crm_portal_is_sales_manager() and brand = 'cedargrowth')
  with check (public.crm_portal_is_sales_manager() and brand = 'cedargrowth');
create policy crm_sample_drops_owner on public.crm_sample_drops
  for all to authenticated
  using (public.crm_portal_owns_account(account_id))
  with check (public.crm_portal_owns_account(account_id));

create policy crm_field_routes_admin on public.crm_field_routes
  for all to authenticated
  using (public.crm_portal_is_admin())
  with check (public.crm_portal_is_admin());
create policy crm_field_routes_manager on public.crm_field_routes
  for all to authenticated
  using (public.crm_portal_is_sales_manager() and brand = 'cedargrowth')
  with check (public.crm_portal_is_sales_manager() and brand = 'cedargrowth');
create policy crm_field_routes_owner on public.crm_field_routes
  for all to authenticated
  using (public.crm_portal_is_salesperson() and lower(btrim(owner_email)) = public.crm_portal_email())
  with check (public.crm_portal_is_salesperson() and lower(btrim(owner_email)) = public.crm_portal_email());

create policy crm_office_days_admin on public.crm_office_days
  for all to authenticated
  using (public.crm_portal_is_admin())
  with check (public.crm_portal_is_admin());
create policy crm_office_days_manager on public.crm_office_days
  for all to authenticated
  using (public.crm_portal_is_sales_manager() and brand = 'cedargrowth')
  with check (public.crm_portal_is_sales_manager() and brand = 'cedargrowth');
create policy crm_office_days_owner on public.crm_office_days
  for all to authenticated
  using (public.crm_portal_is_salesperson() and lower(btrim(owner_email)) = public.crm_portal_email())
  with check (public.crm_portal_is_salesperson() and lower(btrim(owner_email)) = public.crm_portal_email());

create policy crm_field_activity_admin on public.crm_field_activity
  for all to authenticated
  using (public.crm_portal_is_admin())
  with check (public.crm_portal_is_admin());
create policy crm_field_activity_manager on public.crm_field_activity
  for all to authenticated
  using (public.crm_portal_is_sales_manager() and brand = 'cedargrowth')
  with check (public.crm_portal_is_sales_manager() and brand = 'cedargrowth');
create policy crm_field_activity_owner on public.crm_field_activity
  for all to authenticated
  using (public.crm_portal_owns_account(account_id))
  with check (public.crm_portal_owns_account(account_id));
