-- Apply 0156 as one transaction. Prepared only. HELD: do not apply from CI and
-- do not apply until Gary approves. Needs only the Supabase auth schema.

begin;

\ir ../supabase/migrations/0156_crm_google_connections.sql

commit;
