-- Manual rollback for 0158. Drops the policies and helpers and takes the
-- authenticated grants back off. Does not drop the 0157 tables or their
-- service_role grants. Does not touch earlier migrations.
--   psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0158.sql

begin;

drop policy if exists crm_account_field_admin on public.crm_account_field;
drop policy if exists crm_account_field_admin_write on public.crm_account_field;
drop policy if exists crm_account_field_admin_update on public.crm_account_field;
drop policy if exists crm_account_field_manager on public.crm_account_field;
drop policy if exists crm_account_field_manager_write on public.crm_account_field;
drop policy if exists crm_account_field_manager_update on public.crm_account_field;
drop policy if exists crm_account_field_owner on public.crm_account_field;
drop policy if exists crm_account_field_owner_write on public.crm_account_field;
drop policy if exists crm_account_field_owner_update on public.crm_account_field;

drop policy if exists crm_portal_contacts_admin on public.crm_portal_contacts;
drop policy if exists crm_portal_contacts_admin_write on public.crm_portal_contacts;
drop policy if exists crm_portal_contacts_admin_update on public.crm_portal_contacts;
drop policy if exists crm_portal_contacts_manager on public.crm_portal_contacts;
drop policy if exists crm_portal_contacts_manager_write on public.crm_portal_contacts;
drop policy if exists crm_portal_contacts_manager_update on public.crm_portal_contacts;
drop policy if exists crm_portal_contacts_owner on public.crm_portal_contacts;
drop policy if exists crm_portal_contacts_owner_write on public.crm_portal_contacts;
drop policy if exists crm_portal_contacts_owner_update on public.crm_portal_contacts;

drop policy if exists crm_sample_drops_admin on public.crm_sample_drops;
drop policy if exists crm_sample_drops_admin_insert on public.crm_sample_drops;
drop policy if exists crm_sample_drops_manager on public.crm_sample_drops;
drop policy if exists crm_sample_drops_manager_insert on public.crm_sample_drops;
drop policy if exists crm_sample_drops_owner on public.crm_sample_drops;
drop policy if exists crm_sample_drops_owner_insert on public.crm_sample_drops;

drop policy if exists crm_field_routes_admin on public.crm_field_routes;
drop policy if exists crm_field_routes_admin_write on public.crm_field_routes;
drop policy if exists crm_field_routes_admin_update on public.crm_field_routes;
drop policy if exists crm_field_routes_manager on public.crm_field_routes;
drop policy if exists crm_field_routes_manager_write on public.crm_field_routes;
drop policy if exists crm_field_routes_manager_update on public.crm_field_routes;
drop policy if exists crm_field_routes_owner on public.crm_field_routes;
drop policy if exists crm_field_routes_owner_write on public.crm_field_routes;
drop policy if exists crm_field_routes_owner_update on public.crm_field_routes;

drop policy if exists crm_office_days_admin on public.crm_office_days;
drop policy if exists crm_office_days_admin_write on public.crm_office_days;
drop policy if exists crm_office_days_admin_update on public.crm_office_days;
drop policy if exists crm_office_days_manager on public.crm_office_days;
drop policy if exists crm_office_days_manager_write on public.crm_office_days;
drop policy if exists crm_office_days_manager_update on public.crm_office_days;
drop policy if exists crm_office_days_owner on public.crm_office_days;
drop policy if exists crm_office_days_owner_write on public.crm_office_days;
drop policy if exists crm_office_days_owner_update on public.crm_office_days;

drop policy if exists crm_field_activity_admin on public.crm_field_activity;
drop policy if exists crm_field_activity_admin_insert on public.crm_field_activity;
drop policy if exists crm_field_activity_manager on public.crm_field_activity;
drop policy if exists crm_field_activity_manager_insert on public.crm_field_activity;
drop policy if exists crm_field_activity_owner on public.crm_field_activity;
drop policy if exists crm_field_activity_owner_insert on public.crm_field_activity;

revoke select, insert, update on table public.crm_account_field from authenticated;
revoke select, insert, update on table public.crm_portal_contacts from authenticated;
revoke select, insert on table public.crm_sample_drops from authenticated;
revoke update on table public.crm_sample_drops from authenticated;
revoke select, insert, update on table public.crm_field_routes from authenticated;
revoke select, insert, update on table public.crm_office_days from authenticated;
revoke select, insert on table public.crm_field_activity from authenticated;
revoke update on table public.crm_field_activity from authenticated;

drop function if exists public.crm_portal_owns_account(uuid);
drop function if exists public.crm_portal_is_salesperson();
drop function if exists public.crm_portal_is_sales_manager();
drop function if exists public.crm_portal_is_admin();
drop function if exists public.crm_portal_confirmed_self();
drop function if exists public.crm_portal_email();

commit;
