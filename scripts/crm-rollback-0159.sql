-- Manual rollback for 0159. Restores the 0157 checks on
-- crm_account_field.store_phone and website. Does not drop the table,
-- does not touch crm_accounts, and does not change RLS.
-- Run only after 0159 has been applied:
--   psql -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0159.sql
--
-- One transaction. If any statement fails, none of the drops or adds are
-- kept, and the 0159 checks stay in place.

begin;

-- NOT VALID so a website of 201 to 500 characters saved under 0159, or a
-- phone 0159 did not rewrite, does not abort the restore. New inserts and
-- updates use the 0157 rules again. Existing values are left as they are.

alter table public.crm_account_field drop constraint if exists crm_account_field_store_phone_check;
alter table public.crm_account_field add constraint crm_account_field_store_phone_check
  check (store_phone is null or char_length(store_phone) <= 40)
  not valid;

alter table public.crm_account_field drop constraint if exists crm_account_field_website_check;
alter table public.crm_account_field add constraint crm_account_field_website_check
  check (website is null or char_length(website) <= 200)
  not valid;

comment on column public.crm_account_field.store_phone is null;
comment on column public.crm_account_field.website is null;

commit;
