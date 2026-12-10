-- 0159: tighter checks on crm_account_field.store_phone and website.
-- Prepared only. Do not apply from CI. Apply by hand as one transaction:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-apply-0159.sql
-- Rollback: scripts/crm-rollback-0159.sql
-- Optional VALIDATE, after a pre-check: scripts/crm-validate-0159.sql
--
-- Depends on 0157, which creates public.crm_account_field. Does not depend
-- on 0158. No new columns. No RLS changes. No seed rows.
--
-- Why this exists: 0157 allows any website text up to 200 characters and any
-- store phone up to 40. A rep call link needs a phone of at most 32 characters
-- using digits, spaces, and + ( ) - . x. A website link needs http or https
-- and may be up to 500 characters.

do $$
begin
  if to_regclass('public.crm_account_field') is null then
    raise exception '0159 needs crm_account_field from 0157.';
  end if;
end $$;

-- NOT VALID so rows that 0157 already allowed (a phone of 33 to 40 characters,
-- or a website that is not http or https) do not block this apply. New
-- inserts and updates are still checked. An optional later VALIDATE is in
-- scripts/crm-validate-0159.sql. This file does not change existing values.

alter table public.crm_account_field drop constraint if exists crm_account_field_store_phone_check;
alter table public.crm_account_field add constraint crm_account_field_store_phone_check
  check (store_phone is null or (char_length(store_phone) <= 32 and store_phone ~ '^[0-9 +().x-]+$'))
  not valid;

alter table public.crm_account_field drop constraint if exists crm_account_field_website_check;
alter table public.crm_account_field add constraint crm_account_field_website_check
  check (website is null or (char_length(website) <= 500 and website ~* '^https?://'))
  not valid;

comment on column public.crm_account_field.store_phone is
  'Store phone a rep can call. Digits, spaces, and + ( ) - . x, at most 32 characters. Null when unknown.';
comment on column public.crm_account_field.website is
  'Store website, http or https, at most 500 characters. Null when unknown.';
