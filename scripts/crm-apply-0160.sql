-- Apply 0160 as one transaction. Prepared only. Do not apply from CI.
-- Apply only after review and Gary's call. auth.users must already exist.

begin;

\ir ../supabase/migrations/0160_crm_portal_temp_passwords.sql

commit;
