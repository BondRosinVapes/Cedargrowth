-- OPTIONAL. Not part of scripts/crm-apply-0159.sql. Do not apply from CI.
-- Does not update or delete any row.
--
-- One transaction. If any stored row fails the phone check or the website
-- check, this script raises and validates neither constraint. A failure
-- leaves both checks NOT VALID.

begin;

-- Violators. Rows here were allowed by 0157 and do not yet satisfy 0159.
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

do $$
declare
  n int;
  detail text;
begin
  select count(*),
         string_agg(
           account_id::text
           || ' phone=' || coalesce(store_phone, '')
           || ' website=' || coalesce(website, ''),
           '; ' order by account_id::text)
    into n, detail
    from public.crm_account_field
   where (store_phone is not null
          and not (char_length(store_phone) <= 32 and store_phone ~ '^[0-9 +().x-]+$'))
      or (website is not null
          and not (char_length(website) <= 500 and website ~* '^https?://'));
  if coalesce(n, 0) > 0 then
    raise exception '0159 validate refused. % row(s) still violate the phone check or the website check: %', n, detail;
  end if;
end $$;

alter table public.crm_account_field validate constraint crm_account_field_store_phone_check;
alter table public.crm_account_field validate constraint crm_account_field_website_check;

commit;
