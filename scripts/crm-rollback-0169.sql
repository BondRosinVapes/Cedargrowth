-- Manual rollback for 0169. Gives authenticated back the 0158 grants:
-- SELECT, INSERT and UPDATE on crm_account_field and crm_portal_contacts.
-- Drops discount_percent and wholesale_price_cents. Does not drop payment_terms.
-- Does not change other tables. Does not drop policies.
--   psql -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0169.sql

begin;

do $$
begin
  if to_regclass('public.crm_account_field') is null
     or to_regclass('public.crm_portal_contacts') is null then
    raise exception '0169 is not applied.';
  end if;
  if has_table_privilege('authenticated', 'public.crm_account_field', 'update')
     or has_table_privilege('authenticated', 'public.crm_portal_contacts', 'update') then
    raise exception '0169 is not applied.';
  end if;
end
$$;

alter table public.crm_account_field drop column if exists discount_percent;
alter table public.crm_account_field drop column if exists wholesale_price_cents;

grant select, insert, update on table public.crm_account_field to authenticated;
grant select, insert, update on table public.crm_portal_contacts to authenticated;

commit;
