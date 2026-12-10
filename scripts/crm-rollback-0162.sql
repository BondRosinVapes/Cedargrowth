-- Roll back 0162. Prepared only. Do not apply from CI.
-- Drops the temporary-password table and its functions. Does not drop auth users.
-- Does not touch 0160.

begin;

drop function if exists public.crm_portal_temp_clear(uuid);
drop function if exists public.crm_portal_temp_get(uuid);
drop function if exists public.crm_portal_temp_put(uuid, text, text, timestamptz);
drop function if exists public.crm_portal_auth_user_id(text);
drop table if exists public.crm_portal_temp_passwords;

commit;
