-- OPTIONAL. Not part of scripts/crm-apply-0159.sql. Do not apply from CI.
-- Does not update or delete any row.
--
-- Run the pre-check first. If it returns rows, stop and fix those rows by
-- hand. Only then run the VALIDATE statements at the bottom of this file.
-- VALIDATE fails if any listed row is still present.

-- Pre-check. Rows here were allowed by 0157 and do not yet satisfy 0159.
select account_id,
       store_phone,
       char_length(store_phone) as phone_length,
       website,
       char_length(website) as website_length
  from public.crm_account_field
 where (store_phone is not null
        and not (char_length(store_phone) <= 32 and store_phone ~ '^[0-9 +().x-]+$'))
    or (website is not null
        and not (char_length(website) <= 500 and website ~* '^https?://'));

-- Optional VALIDATE. Run these two statements only after the pre-check
-- above returns no rows. They do not change stored values. If a listed row
-- is still there, VALIDATE stops and leaves the NOT VALID checks in place.
alter table public.crm_account_field validate constraint crm_account_field_store_phone_check;
alter table public.crm_account_field validate constraint crm_account_field_website_check;
