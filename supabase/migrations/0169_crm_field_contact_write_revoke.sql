-- 0169: stop signed-in reps from writing crm_account_field and crm_portal_contacts.
-- Prepared only. Do not apply from CI.
-- Apply by hand, after Gary approves:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-apply-0169.sql
-- Rollback: scripts/crm-rollback-0169.sql
--
-- 0158 granted authenticated INSERT and UPDATE on both tables. 0166 then added
-- payment_terms on crm_account_field, so those grants include payment_terms.
-- A rep who owns the store can also change crm_portal_contacts.created_by.
-- The Sales portal writes both tables with the service key (portalStore).
-- Help chat only SELECTs them with the signed-in user, so SELECT stays.
-- Policies are left in place. Without the grant they cannot write, and
-- rollback is a re-grant of what 0158 gave authenticated.

do $$
begin
  if to_regclass('public.crm_account_field') is null
     or to_regclass('public.crm_portal_contacts') is null then
    raise exception '0169 needs 0157 (crm_account_field and crm_portal_contacts).';
  end if;
  if not has_table_privilege('authenticated', 'public.crm_account_field', 'insert')
     and not has_table_privilege('authenticated', 'public.crm_account_field', 'update')
     and not has_table_privilege('authenticated', 'public.crm_portal_contacts', 'insert')
     and not has_table_privilege('authenticated', 'public.crm_portal_contacts', 'update') then
    raise exception '0169 is already applied.';
  end if;
end
$$;

revoke insert, update on table public.crm_account_field from authenticated;
revoke insert, update on table public.crm_portal_contacts from authenticated;

do $$
begin
  if has_table_privilege('authenticated', 'public.crm_account_field', 'insert')
     or has_table_privilege('authenticated', 'public.crm_account_field', 'update')
     or has_table_privilege('authenticated', 'public.crm_portal_contacts', 'insert')
     or has_table_privilege('authenticated', 'public.crm_portal_contacts', 'update')
     or has_column_privilege('authenticated', 'public.crm_portal_contacts', 'created_by', 'update')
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
end
$$;
