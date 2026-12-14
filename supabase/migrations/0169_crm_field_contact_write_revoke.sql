-- 0169: close direct writes on crm_account_field and crm_portal_contacts,
-- and add the discount and wholesale price a rep sets with payment terms.
-- Prepared only. Do not apply from CI.
-- Apply by hand, after Gary approves:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-apply-0169.sql
-- Rollback: scripts/crm-rollback-0169.sql
--
-- 0158 granted authenticated INSERT and UPDATE on both tables. Those grants
-- let a signed-in user write payment_terms, created_by, and any other column
-- without the portal checking who the store is assigned to.
-- The Sales portal writes both tables with the service key, and only after
-- the save path checks the account. A rep may set payment terms, discount
-- and wholesale price on an assigned store. A manager or an admin may set
-- them on any store. Help chat only SELECTs, so SELECT stays.
-- Policies are left in place. Without the grant they cannot write.
-- Rollback re-grants what 0158 gave authenticated and drops the two new columns.

do $$
begin
  if to_regclass('public.crm_account_field') is null
     or to_regclass('public.crm_portal_contacts') is null then
    raise exception '0169 needs 0157 (crm_account_field and crm_portal_contacts).';
  end if;
  if not has_table_privilege('authenticated', 'public.crm_account_field', 'insert')
     and not has_table_privilege('authenticated', 'public.crm_account_field', 'update')
     and not has_table_privilege('authenticated', 'public.crm_portal_contacts', 'insert')
     and not has_table_privilege('authenticated', 'public.crm_portal_contacts', 'update')
     and exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'crm_account_field' and column_name = 'discount_percent'
     )
     and exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'crm_account_field' and column_name = 'wholesale_price_cents'
     ) then
    raise exception '0169 is already applied.';
  end if;
end
$$;

revoke insert, update on table public.crm_account_field from authenticated;
revoke insert, update on table public.crm_portal_contacts from authenticated;

alter table public.crm_account_field
  add column if not exists discount_percent numeric(5,2),
  add column if not exists wholesale_price_cents integer;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'crm_account_field_discount_percent_range') then
    alter table public.crm_account_field
      add constraint crm_account_field_discount_percent_range
      check (discount_percent is null or (discount_percent >= 0 and discount_percent <= 100));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'crm_account_field_wholesale_price_cents_range') then
    alter table public.crm_account_field
      add constraint crm_account_field_wholesale_price_cents_range
      check (wholesale_price_cents is null or (wholesale_price_cents >= 0 and wholesale_price_cents <= 100000000));
  end if;
end
$$;

comment on column public.crm_account_field.discount_percent is
  'Percent off wholesale, 0 to 100. Null is not set. Set through the sales portal save by the assigned rep, or by a manager or admin.';
comment on column public.crm_account_field.wholesale_price_cents is
  'Wholesale price in cents. Null is not set. Set through the sales portal save by the assigned rep, or by a manager or admin.';

do $$
begin
  if has_table_privilege('authenticated', 'public.crm_account_field', 'insert')
     or has_table_privilege('authenticated', 'public.crm_account_field', 'update')
     or has_table_privilege('authenticated', 'public.crm_portal_contacts', 'insert')
     or has_table_privilege('authenticated', 'public.crm_portal_contacts', 'update')
     or has_column_privilege('authenticated', 'public.crm_portal_contacts', 'created_by', 'update')
     or has_column_privilege('authenticated', 'public.crm_account_field', 'discount_percent', 'update')
     or has_column_privilege('authenticated', 'public.crm_account_field', 'wholesale_price_cents', 'update')
     or not has_table_privilege('authenticated', 'public.crm_account_field', 'select')
     or not has_table_privilege('authenticated', 'public.crm_portal_contacts', 'select')
     or not has_table_privilege('service_role', 'public.crm_account_field', 'update')
     or not has_table_privilege('service_role', 'public.crm_portal_contacts', 'insert') then
    raise exception '0169 grants are wrong.';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'crm_account_field' and column_name = 'payment_terms'
  ) and has_column_privilege('authenticated', 'public.crm_account_field', 'payment_terms', 'update') then
    raise exception '0169 still allows payment_terms updates.';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'crm_account_field' and column_name = 'discount_percent'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'crm_account_field' and column_name = 'wholesale_price_cents'
  ) then
    raise exception '0169 did not add discount and wholesale price.';
  end if;
end
$$;
