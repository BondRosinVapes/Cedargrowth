-- Apply 0159 as one transaction. Prepared only. Do not apply from CI.
-- Needs 0157 (crm_account_field). Does not need 0158.
-- Needs Gary's approval before any hosted apply.

begin;

\ir ../supabase/migrations/0159_crm_account_field_contact_checks.sql

commit;
