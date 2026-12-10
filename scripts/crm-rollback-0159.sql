-- Manual rollback for 0159. Restores the 0157 checks on
-- crm_account_field.store_phone and website. Does not drop the table,
-- does not touch crm_accounts, and does not change RLS.
-- Run only after 0159 has been applied:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0159.sql

begin;

alter table public.crm_account_field drop constraint if exists crm_account_field_store_phone_check;
alter table public.crm_account_field add constraint crm_account_field_store_phone_check
  check (store_phone is null or char_length(store_phone) <= 40);

alter table public.crm_account_field drop constraint if exists crm_account_field_website_check;
alter table public.crm_account_field add constraint crm_account_field_website_check
  check (website is null or char_length(website) <= 200);

comment on column public.crm_account_field.store_phone is null;
comment on column public.crm_account_field.website is null;

commit;
