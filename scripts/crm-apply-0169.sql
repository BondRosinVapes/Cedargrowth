-- Apply 0169 as one transaction. Prepared only. Do not apply from CI.
-- Needs 0157 and 0158. Needs Gary's approval before any hosted apply.
-- Revokes authenticated INSERT and UPDATE on crm_account_field and
-- crm_portal_contacts. SELECT stays. service_role is unchanged.
-- Adds discount_percent and wholesale_price_cents. The portal save writes them.

begin;

\ir ../supabase/migrations/0169_crm_field_contact_write_revoke.sql

commit;
