-- Row policies for the Sales portal field tables created in 0157.
-- Prepared only. Do not apply from CI. Apply by hand:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-apply-0158.sql
-- Rollback: scripts/crm-rollback-0158.sql
-- 0158 has not been applied anywhere, so this revision replaces the first
-- draft in place. Apply-in-order never grants authenticated UPDATE on the
-- insert-only tables.
-- Does not change 0157 or earlier files. No seed. No Bond objects.
-- service_role bypasses RLS. The app still filters with filterAccountsForViewer.
-- Helpers that read crm_accounts, crm_sales_memberships or auth.users are
-- SECURITY DEFINER because those tables have no authenticated policies.
-- search_path is empty and every name is schema-qualified.
-- The applying role must be superuser or have BYPASSRLS, because FORCE RLS
-- on those tables would otherwise hide every row from the helper owner.

do $$
begin
  if to_regprocedure('auth.jwt()') is null or to_regprocedure('auth.uid()') is null then
    raise exception '0158 needs auth.jwt() and auth.uid().';
  end if;
  if to_regclass('auth.users') is null
     or to_regclass('public.crm_account_field') is null
     or to_regclass('public.crm_portal_contacts') is null
     or to_regclass('public.crm_sample_drops') is null
     or to_regclass('public.crm_field_routes') is null
     or to_regclass('public.crm_office_days') is null
     or to_regclass('public.crm_field_activity') is null
     or to_regclass('public.crm_accounts') is null
     or to_regclass('public.crm_sales_memberships') is null then
    raise exception '0158 needs auth.users, 0122 and 0157.';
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
set search_path = ''
as $$
  select nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(auth.jwt() ->> 'email', ''::text))), ''::text)
$$;

create function public.crm_portal_confirmed_self()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
      and pg_catalog.lower(pg_catalog.btrim(coalesce(u.email, ''::text))) = public.crm_portal_email()
  )
$$;

create function public.crm_portal_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.crm_portal_email() in (
    'gary@cedargrowthco.com',
    'kevin@cedargrowthco.com',
    'ops@cedargrowthco.com',
    'thomas@cedargrowthco.com'
  )
  and public.crm_portal_confirmed_self()
$$;

create function public.crm_portal_is_sales_manager()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.crm_portal_email() = 'nick@cedargrowthco.com'
    and public.crm_portal_confirmed_self()
$$;

create function public.crm_portal_is_salesperson()
returns boolean
language sql
stable
security definer
set search_path = ''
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
set search_path = ''
as $$
  select public.crm_portal_is_salesperson()
    and p_account_id is not null
    and exists (
      select 1
      from public.crm_accounts a
      where a.id = p_account_id
        and a.brand = 'cedargrowth'
        and pg_catalog.lower(pg_catalog.btrim(coalesce(a.assigned_rep, ''::text))) = public.crm_portal_email()
    )
$$;

revoke all on function public.crm_portal_email() from public, anon, authenticated;
revoke all on function public.crm_portal_confirmed_self() from public, anon, authenticated;
revoke all on function public.crm_portal_is_admin() from public, anon, authenticated;
revoke all on function public.crm_portal_is_sales_manager() from public, anon, authenticated;
revoke all on function public.crm_portal_is_salesperson() from public, anon, authenticated;
revoke all on function public.crm_portal_owns_account(uuid) from public, anon, authenticated;
grant execute on function public.crm_portal_email() to authenticated, service_role;
grant execute on function public.crm_portal_confirmed_self() to authenticated, service_role;
grant execute on function public.crm_portal_is_admin() to authenticated, service_role;
grant execute on function public.crm_portal_is_sales_manager() to authenticated, service_role;
grant execute on function public.crm_portal_is_salesperson() to authenticated, service_role;
grant execute on function public.crm_portal_owns_account(uuid) to authenticated, service_role;

comment on function public.crm_portal_email() is 'Lowercased email from the top-level JWT claim. Invoker. Not access by itself.';
comment on function public.crm_portal_confirmed_self() is 'True when auth.users for auth.uid() is confirmed and its email matches the JWT. Definer so authenticated can read auth.users. Allowlist roles require this, matching the app emailConfirmed gate.';
comment on function public.crm_portal_is_admin() is 'Portal admins gary@, kevin@, ops@, thomas@, and only when crm_portal_confirmed_self() is true.';
comment on function public.crm_portal_is_sales_manager() is 'Sales manager nick@, and only when crm_portal_confirmed_self() is true. Not an admin.';
comment on function public.crm_portal_is_salesperson() is 'Active CedarGrowth salesperson or CRM desk administrator membership. Definer. Predicate unchanged from the first draft.';
comment on function public.crm_portal_owns_account(uuid) is 'Salesperson whose email is assigned_rep on that CedarGrowth account. Definer. Returns a boolean only.';

-- Insert-only tables (0157): select and insert. No update, no delete.
grant select, insert on table public.crm_sample_drops to authenticated;
grant select, insert on table public.crm_field_activity to authenticated;
-- Rows the app updates: select, insert and update. Still no delete.
grant select, insert, update on table public.crm_account_field to authenticated;
grant select, insert, update on table public.crm_portal_contacts to authenticated;
grant select, insert, update on table public.crm_field_routes to authenticated;
grant select, insert, update on table public.crm_office_days to authenticated;

-- account field
create policy crm_account_field_admin on public.crm_account_field
  for select to authenticated
  using (public.crm_portal_is_admin());
create policy crm_account_field_admin_write on public.crm_account_field
  for insert to authenticated
  with check (public.crm_portal_is_admin() and pg_catalog.lower(pg_catalog.btrim(updated_by)) = public.crm_portal_email());
create policy crm_account_field_admin_update on public.crm_account_field
  for update to authenticated
  using (public.crm_portal_is_admin())
  with check (public.crm_portal_is_admin() and pg_catalog.lower(pg_catalog.btrim(updated_by)) = public.crm_portal_email());
create policy crm_account_field_manager on public.crm_account_field
  for select to authenticated
  using (public.crm_portal_is_sales_manager() and brand = 'cedargrowth');
create policy crm_account_field_manager_write on public.crm_account_field
  for insert to authenticated
  with check (public.crm_portal_is_sales_manager() and brand = 'cedargrowth' and pg_catalog.lower(pg_catalog.btrim(updated_by)) = public.crm_portal_email());
create policy crm_account_field_manager_update on public.crm_account_field
  for update to authenticated
  using (public.crm_portal_is_sales_manager() and brand = 'cedargrowth')
  with check (public.crm_portal_is_sales_manager() and brand = 'cedargrowth' and pg_catalog.lower(pg_catalog.btrim(updated_by)) = public.crm_portal_email());
create policy crm_account_field_owner on public.crm_account_field
  for select to authenticated
  using (public.crm_portal_owns_account(account_id));
create policy crm_account_field_owner_write on public.crm_account_field
  for insert to authenticated
  with check (public.crm_portal_owns_account(account_id) and pg_catalog.lower(pg_catalog.btrim(updated_by)) = public.crm_portal_email());
create policy crm_account_field_owner_update on public.crm_account_field
  for update to authenticated
  using (public.crm_portal_owns_account(account_id))
  with check (public.crm_portal_owns_account(account_id) and pg_catalog.lower(pg_catalog.btrim(updated_by)) = public.crm_portal_email());

-- contacts
create policy crm_portal_contacts_admin on public.crm_portal_contacts
  for select to authenticated
  using (public.crm_portal_is_admin());
create policy crm_portal_contacts_admin_write on public.crm_portal_contacts
  for insert to authenticated
  with check (public.crm_portal_is_admin() and pg_catalog.lower(pg_catalog.btrim(created_by)) = public.crm_portal_email());
create policy crm_portal_contacts_admin_update on public.crm_portal_contacts
  for update to authenticated
  using (public.crm_portal_is_admin())
  with check (public.crm_portal_is_admin() and pg_catalog.lower(pg_catalog.btrim(created_by)) = public.crm_portal_email());
create policy crm_portal_contacts_manager on public.crm_portal_contacts
  for select to authenticated
  using (public.crm_portal_is_sales_manager() and brand = 'cedargrowth');
create policy crm_portal_contacts_manager_write on public.crm_portal_contacts
  for insert to authenticated
  with check (public.crm_portal_is_sales_manager() and brand = 'cedargrowth' and pg_catalog.lower(pg_catalog.btrim(created_by)) = public.crm_portal_email());
create policy crm_portal_contacts_manager_update on public.crm_portal_contacts
  for update to authenticated
  using (public.crm_portal_is_sales_manager() and brand = 'cedargrowth')
  with check (public.crm_portal_is_sales_manager() and brand = 'cedargrowth' and pg_catalog.lower(pg_catalog.btrim(created_by)) = public.crm_portal_email());
create policy crm_portal_contacts_owner on public.crm_portal_contacts
  for select to authenticated
  using (public.crm_portal_owns_account(account_id));
create policy crm_portal_contacts_owner_write on public.crm_portal_contacts
  for insert to authenticated
  with check (public.crm_portal_owns_account(account_id) and pg_catalog.lower(pg_catalog.btrim(created_by)) = public.crm_portal_email());
create policy crm_portal_contacts_owner_update on public.crm_portal_contacts
  for update to authenticated
  using (public.crm_portal_owns_account(account_id))
  with check (public.crm_portal_owns_account(account_id) and pg_catalog.lower(pg_catalog.btrim(created_by)) = public.crm_portal_email());

-- sample drops: select and insert only
create policy crm_sample_drops_admin on public.crm_sample_drops
  for select to authenticated
  using (public.crm_portal_is_admin());
create policy crm_sample_drops_admin_insert on public.crm_sample_drops
  for insert to authenticated
  with check (public.crm_portal_is_admin() and pg_catalog.lower(pg_catalog.btrim(created_by)) = public.crm_portal_email());
create policy crm_sample_drops_manager on public.crm_sample_drops
  for select to authenticated
  using (public.crm_portal_is_sales_manager() and brand = 'cedargrowth');
create policy crm_sample_drops_manager_insert on public.crm_sample_drops
  for insert to authenticated
  with check (public.crm_portal_is_sales_manager() and brand = 'cedargrowth' and pg_catalog.lower(pg_catalog.btrim(created_by)) = public.crm_portal_email());
create policy crm_sample_drops_owner on public.crm_sample_drops
  for select to authenticated
  using (public.crm_portal_owns_account(account_id));
create policy crm_sample_drops_owner_insert on public.crm_sample_drops
  for insert to authenticated
  with check (public.crm_portal_owns_account(account_id) and pg_catalog.lower(pg_catalog.btrim(created_by)) = public.crm_portal_email());

-- routes
create policy crm_field_routes_admin on public.crm_field_routes
  for select to authenticated
  using (public.crm_portal_is_admin());
create policy crm_field_routes_admin_write on public.crm_field_routes
  for insert to authenticated
  with check (public.crm_portal_is_admin() and pg_catalog.lower(pg_catalog.btrim(owner_email)) = public.crm_portal_email());
create policy crm_field_routes_admin_update on public.crm_field_routes
  for update to authenticated
  using (public.crm_portal_is_admin())
  with check (public.crm_portal_is_admin() and pg_catalog.lower(pg_catalog.btrim(owner_email)) = public.crm_portal_email());
create policy crm_field_routes_manager on public.crm_field_routes
  for select to authenticated
  using (public.crm_portal_is_sales_manager() and brand = 'cedargrowth');
create policy crm_field_routes_manager_write on public.crm_field_routes
  for insert to authenticated
  with check (public.crm_portal_is_sales_manager() and brand = 'cedargrowth' and pg_catalog.lower(pg_catalog.btrim(owner_email)) = public.crm_portal_email());
create policy crm_field_routes_manager_update on public.crm_field_routes
  for update to authenticated
  using (public.crm_portal_is_sales_manager() and brand = 'cedargrowth')
  with check (public.crm_portal_is_sales_manager() and brand = 'cedargrowth' and pg_catalog.lower(pg_catalog.btrim(owner_email)) = public.crm_portal_email());
create policy crm_field_routes_owner on public.crm_field_routes
  for select to authenticated
  using (public.crm_portal_is_salesperson() and pg_catalog.lower(pg_catalog.btrim(owner_email)) = public.crm_portal_email());
create policy crm_field_routes_owner_write on public.crm_field_routes
  for insert to authenticated
  with check (public.crm_portal_is_salesperson() and pg_catalog.lower(pg_catalog.btrim(owner_email)) = public.crm_portal_email());
create policy crm_field_routes_owner_update on public.crm_field_routes
  for update to authenticated
  using (public.crm_portal_is_salesperson() and pg_catalog.lower(pg_catalog.btrim(owner_email)) = public.crm_portal_email())
  with check (public.crm_portal_is_salesperson() and pg_catalog.lower(pg_catalog.btrim(owner_email)) = public.crm_portal_email());

-- office days
create policy crm_office_days_admin on public.crm_office_days
  for select to authenticated
  using (public.crm_portal_is_admin());
create policy crm_office_days_admin_write on public.crm_office_days
  for insert to authenticated
  with check (public.crm_portal_is_admin() and pg_catalog.lower(pg_catalog.btrim(owner_email)) = public.crm_portal_email());
create policy crm_office_days_admin_update on public.crm_office_days
  for update to authenticated
  using (public.crm_portal_is_admin())
  with check (public.crm_portal_is_admin() and pg_catalog.lower(pg_catalog.btrim(owner_email)) = public.crm_portal_email());
create policy crm_office_days_manager on public.crm_office_days
  for select to authenticated
  using (public.crm_portal_is_sales_manager() and brand = 'cedargrowth');
create policy crm_office_days_manager_write on public.crm_office_days
  for insert to authenticated
  with check (public.crm_portal_is_sales_manager() and brand = 'cedargrowth' and pg_catalog.lower(pg_catalog.btrim(owner_email)) = public.crm_portal_email());
create policy crm_office_days_manager_update on public.crm_office_days
  for update to authenticated
  using (public.crm_portal_is_sales_manager() and brand = 'cedargrowth')
  with check (public.crm_portal_is_sales_manager() and brand = 'cedargrowth' and pg_catalog.lower(pg_catalog.btrim(owner_email)) = public.crm_portal_email());
create policy crm_office_days_owner on public.crm_office_days
  for select to authenticated
  using (public.crm_portal_is_salesperson() and pg_catalog.lower(pg_catalog.btrim(owner_email)) = public.crm_portal_email());
create policy crm_office_days_owner_write on public.crm_office_days
  for insert to authenticated
  with check (public.crm_portal_is_salesperson() and pg_catalog.lower(pg_catalog.btrim(owner_email)) = public.crm_portal_email());
create policy crm_office_days_owner_update on public.crm_office_days
  for update to authenticated
  using (public.crm_portal_is_salesperson() and pg_catalog.lower(pg_catalog.btrim(owner_email)) = public.crm_portal_email())
  with check (public.crm_portal_is_salesperson() and pg_catalog.lower(pg_catalog.btrim(owner_email)) = public.crm_portal_email());

-- activity: select and insert only
create policy crm_field_activity_admin on public.crm_field_activity
  for select to authenticated
  using (public.crm_portal_is_admin());
create policy crm_field_activity_admin_insert on public.crm_field_activity
  for insert to authenticated
  with check (public.crm_portal_is_admin() and pg_catalog.lower(pg_catalog.btrim(actor)) = public.crm_portal_email());
create policy crm_field_activity_manager on public.crm_field_activity
  for select to authenticated
  using (public.crm_portal_is_sales_manager() and brand = 'cedargrowth');
create policy crm_field_activity_manager_insert on public.crm_field_activity
  for insert to authenticated
  with check (public.crm_portal_is_sales_manager() and brand = 'cedargrowth' and pg_catalog.lower(pg_catalog.btrim(actor)) = public.crm_portal_email());
create policy crm_field_activity_owner on public.crm_field_activity
  for select to authenticated
  using (public.crm_portal_owns_account(account_id));
create policy crm_field_activity_owner_insert on public.crm_field_activity
  for insert to authenticated
  with check (public.crm_portal_owns_account(account_id) and pg_catalog.lower(pg_catalog.btrim(actor)) = public.crm_portal_email());

do $$
declare
  helper text;
begin
  if has_table_privilege('anon', 'public.crm_account_field', 'select')
     or has_table_privilege('anon', 'public.crm_sample_drops', 'insert')
     or has_table_privilege('authenticated', 'public.crm_sample_drops', 'update')
     or has_table_privilege('authenticated', 'public.crm_sample_drops', 'delete')
     or has_table_privilege('authenticated', 'public.crm_field_activity', 'update')
     or has_table_privilege('authenticated', 'public.crm_field_activity', 'delete')
     or has_table_privilege('authenticated', 'public.crm_account_field', 'delete')
     or not has_table_privilege('authenticated', 'public.crm_sample_drops', 'insert')
     or not has_table_privilege('authenticated', 'public.crm_account_field', 'update')
     or has_function_privilege('anon', 'public.crm_portal_email()', 'execute')
     or has_function_privilege('public', 'public.crm_portal_owns_account(uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.crm_portal_is_admin()', 'execute') then
    raise exception '0158 grants are wrong.';
  end if;
  if (select count(*) from pg_policy where polrelid in (
        'public.crm_account_field'::regclass, 'public.crm_portal_contacts'::regclass,
        'public.crm_sample_drops'::regclass, 'public.crm_field_routes'::regclass,
        'public.crm_office_days'::regclass, 'public.crm_field_activity'::regclass
      )) <> 48 then
    raise exception '0158 policy count is wrong.';
  end if;
  if exists (
    select 1 from pg_proc
    where proname like 'crm_portal_%'
      and coalesce(proconfig::text, '') not like '%search_path=%'
  ) then
    raise exception '0158 helper is missing search_path.';
  end if;
  if exists (
    select 1 from pg_proc
    where proname like 'crm_portal_%'
      and not exists (
        select 1 from unnest(proconfig) cfg
        where cfg = 'search_path=""'
      )
  ) then
    raise exception '0158 helper search_path must be empty.';
  end if;
  if exists (
    select 1
    from pg_proc p
    join pg_roles r on r.oid = p.proowner
    where p.proname in ('crm_portal_confirmed_self', 'crm_portal_is_admin', 'crm_portal_is_sales_manager', 'crm_portal_is_salesperson', 'crm_portal_owns_account')
      and p.prosecdef
      and not (r.rolsuper or r.rolbypassrls)
  ) then
    raise exception '0158 definer owner needs BYPASSRLS or superuser.';
  end if;
  foreach helper in array array['crm_portal_email', 'crm_portal_confirmed_self', 'crm_portal_is_admin', 'crm_portal_is_sales_manager', 'crm_portal_is_salesperson']
  loop
    if not exists (select 1 from pg_proc where proname = helper) then
      raise exception '0158 missing helper %', helper;
    end if;
  end loop;
end $$;
