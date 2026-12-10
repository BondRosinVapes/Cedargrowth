-- Apply 0160 as one transaction. Prepared only. Do not apply from CI.
-- Needs the 0158 portal helpers. Needs Gary's approval before any hosted apply.
-- The portal sends requests without this table. Apply when the admin list
-- should read from the database.

begin;

\ir ../supabase/migrations/0160_crm_portal_requests.sql

commit;
