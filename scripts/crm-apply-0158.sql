-- Apply 0158 as one transaction. Prepared only. Do not apply from CI.
-- Needs 0122 (memberships), 0157 (field tables), auth.users, and auth.jwt()/auth.uid().
-- Needs Gary's approval before any hosted apply.

begin;

\ir ../supabase/migrations/0158_crm_sales_portal_field_rls.sql

commit;
