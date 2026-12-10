-- Apply 0162 as one transaction. Prepared only. Do not apply from CI.
-- Apply only after review and Gary's call. auth.users must already exist.
-- Does not depend on 0160. 0160 (portal requests) may already be applied.

begin;

\ir ../supabase/migrations/0162_crm_portal_temp_passwords.sql

commit;
