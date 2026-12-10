-- Apply 0163 as one transaction. Prepared only. Do not apply from CI.
-- Needs 0160. Needs Gary's approval before any hosted apply.

begin;

\ir ../supabase/migrations/0163_crm_portal_request_files.sql

commit;
