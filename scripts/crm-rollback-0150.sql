-- Manual rollback for 0150. Run only if 0150 must be removed, after a backup.
-- psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0150.sql
-- Removes the slice 1 functions, tables and account columns, and restores the
-- 0139 account guard and the 0132 activity kinds. Activity rows written with the
-- new kinds are deleted first, because the old check would reject them.

begin;

drop function if exists public.crm_store_metrics_latest();
drop function if exists public.crm_seed_review_open(integer);
drop function if exists public.crm_seed_resolve(uuid, uuid, text);
drop function if exists public.crm_seed_publish(uuid, text);
drop function if exists public.crm_seed_insert_contact(uuid, jsonb, text, text);
drop function if exists public.crm_seed_apply_target(uuid, jsonb, text);
drop function if exists public.crm_seed_reject(uuid, text);
drop function if exists public.crm_seed_confirm_provenance(uuid, text, text);
drop function if exists public.crm_seed_stage(text, text, text, text, text, text, jsonb, jsonb);
drop function if exists public.crm_set_priority(uuid, smallint, text, text);
drop function if exists public.crm_ack_crossover(uuid, text);
drop function if exists public.crm_record_contact_attempt(uuid, text, text[]);
drop function if exists public.crm_sales_update(uuid, text, text, boolean, boolean, text, text, text, text, text, date, text, text[]);
drop function if exists public.crm_norm_license(text);

drop table if exists market_intel.store_metrics;
drop table if exists public.crm_store_name_map;
drop table if exists public.crm_seed_review;
drop table if exists public.crm_seed_rows;
drop table if exists public.crm_seed_runs;
drop table if exists public.crm_crossover_alerts;
drop table if exists public.crm_priority_settings;

-- crm_activity is append-only; lift the delete guard only for this cleanup if present.
alter table public.crm_activity disable trigger user;
delete from public.crm_activity where kind in ('sales_update', 'crossover_detected', 'priority_set', 'seed_import_published');
alter table public.crm_activity enable trigger user;
alter table public.crm_activity drop constraint if exists crm_activity_kind_check;
alter table public.crm_activity add constraint crm_activity_kind_check check (kind in (
  'account_created', 'account_updated',
  'contact_created', 'contact_updated',
  'opportunity_created', 'opportunity_updated',
  'task_created', 'task_updated',
  'note_recorded',
  'distributor_order_imported',
  'visit_logged', 'sample_left', 'media_added',
  'batch_recorded', 'batch_released', 'reorder_link_created', 'reorder_requested',
  'digest_sent',
  'inquiry_received'
));

create or replace function crm_private.guard_account()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.brand is distinct from old.brand then
    raise exception 'brand is immutable';
  end if;
  if tg_op = 'UPDATE' then
    if new.display_name is not distinct from old.display_name
       and new.status is not distinct from old.status
       and new.city is not distinct from old.city
       and new.county is not distinct from old.county
       and new.notes is not distinct from old.notes
       and new.license_ref is not distinct from old.license_ref
       and new.facility_ref is not distinct from old.facility_ref
       and new.license_jurisdiction is not distinct from old.license_jurisdiction
       and new.license_expiry is not distinct from old.license_expiry
       and new.assigned_rep is not distinct from old.assigned_rep
       and new.account_type is not distinct from old.account_type
       and new.lead_source is not distinct from old.lead_source
       and new.distributor is not distinct from old.distributor
       and new.distributor_account_ref is not distinct from old.distributor_account_ref
       and new.street is not distinct from old.street
       and new.state is not distinct from old.state
       and new.postal_code is not distinct from old.postal_code
       and new.consent_version is not distinct from old.consent_version
       and new.consent_received_at is not distinct from old.consent_received_at
       and new.intake_submitted_at is not distinct from old.intake_submitted_at
       and new.ocm_status is not distinct from old.ocm_status
       and new.record_marker is not distinct from old.record_marker
       and new.source_inquiry_id is not distinct from old.source_inquiry_id
       and new.latitude is not distinct from old.latitude
       and new.longitude is not distinct from old.longitude
       and new.geocode_source is not distinct from old.geocode_source
       and new.geocode_match is not distinct from old.geocode_match
       and new.geocoded_at is not distinct from old.geocoded_at
       and new.source_event is not distinct from old.source_event
       and new.request_contact_email is not distinct from old.request_contact_email
       and new.bond_carried_skus is not distinct from old.bond_carried_skus
       and new.request_opt_out is not distinct from old.request_opt_out then
      return old;
    end if;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

revoke all on function crm_private.guard_account() from public, anon, authenticated;
grant execute on function crm_private.guard_account() to service_role;

alter table public.crm_accounts
  drop constraint if exists crm_accounts_account_stage_check,
  drop constraint if exists crm_accounts_wave_check,
  drop constraint if exists crm_accounts_priority_check,
  drop constraint if exists crm_accounts_priority_source_check,
  drop constraint if exists crm_accounts_next_step_len,
  drop constraint if exists crm_accounts_priority_set_by_len,
  drop constraint if exists crm_accounts_last_touch_by_len,
  drop column if exists account_stage,
  drop column if exists wave,
  drop column if exists priority,
  drop column if exists priority_source,
  drop column if exists priority_set_by,
  drop column if exists priority_set_at,
  drop column if exists next_step,
  drop column if exists follow_up_on,
  drop column if exists stage_changed_at,
  drop column if exists last_touch_at,
  drop column if exists last_touch_by;

commit;
