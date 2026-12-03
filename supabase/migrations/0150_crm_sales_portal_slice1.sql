-- Sales portal slice 1: account stages, next step and follow-up, priority and
-- wave, the one-tap Sales update, crossover alerts, and the reviewed seed
-- import path (stage, review queue, named approver, uploader is not approver).
-- Depends on 0120 through 0142. Prepared only. Do not apply from CI.
-- Apply by hand after LITMUS, SENTINEL, VERNIER and Gary:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-apply-0150.sql
-- Rollback: scripts/crm-rollback-0150.sql (manual).
-- No seed rows. No cron. No schedule. No account is ever created here.
-- Auto approval of priority thresholds is OFF and cannot be turned on without
-- a later migration (crm_priority_settings check).
-- Email is not configured: crossover alerts are queue rows only. Nothing sends.

do $$
begin
  if to_regclass('public.crm_accounts') is null
     or to_regclass('public.crm_tasks') is null
     or to_regclass('public.crm_activity') is null
     or to_regclass('public.crm_contacts') is null
     or to_regprocedure('crm_private.guard_account()') is null then
    raise exception '0150 needs 0120 through 0141. Apply the bundle first.';
  end if;
  if to_regclass('market_intel.hoodie_import_runs') is null then
    raise exception '0150 needs 0142 (market_intel).';
  end if;
  if to_regclass('public.crm_seed_runs') is not null then
    raise exception '0150 is already applied.';
  end if;
end $$;

-- ---------------------------------------------------------------- accounts
alter table public.crm_accounts
  add column account_stage text,
  add column wave smallint,
  add column priority text,
  add column priority_source text,
  add column priority_set_by text,
  add column priority_set_at timestamptz,
  add column next_step text,
  add column follow_up_on date,
  add column stage_changed_at timestamptz,
  add column last_touch_at timestamptz,
  add column last_touch_by text;

alter table public.crm_accounts add constraint crm_accounts_account_stage_check check (account_stage is null or account_stage in (
  'target', 'buyer_identified', 'pitched', 'sampling', 'vendor_setup',
  'first_order', 'active_account', 'lapsed', 'not_now', 'not_a_fit'
));
alter table public.crm_accounts add constraint crm_accounts_wave_check check (wave is null or wave between 1 and 3);
alter table public.crm_accounts add constraint crm_accounts_priority_check check (priority is null or priority in ('A', 'B', 'C', 'verify_open'));
alter table public.crm_accounts add constraint crm_accounts_priority_source_check check (
  (priority is null and priority_source is null)
  or (priority is not null and priority_source in ('manual', 'seed_suggested', 'threshold_suggested'))
);
alter table public.crm_accounts add constraint crm_accounts_next_step_len check (next_step is null or char_length(next_step) <= 200);
alter table public.crm_accounts add constraint crm_accounts_priority_set_by_len check (priority_set_by is null or char_length(priority_set_by) <= 320);
alter table public.crm_accounts add constraint crm_accounts_last_touch_by_len check (last_touch_by is null or char_length(last_touch_by) <= 320);

comment on column public.crm_accounts.account_stage is 'Account progress stage (Target through Not a fit). Separate from opportunity deal stages, which are unchanged.';
comment on column public.crm_accounts.priority_source is 'manual = set by the sales manager or an admin. seed_suggested = from the reviewed target list. threshold_suggested = market threshold suggestion. There is no auto-approved value while auto approval is off.';
comment on column public.crm_accounts.last_touch_by is 'Email of the last person who logged a Sales update. Used for crossover detection.';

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
       and new.request_opt_out is not distinct from old.request_opt_out
       and new.account_stage is not distinct from old.account_stage
       and new.wave is not distinct from old.wave
       and new.priority is not distinct from old.priority
       and new.priority_source is not distinct from old.priority_source
       and new.priority_set_by is not distinct from old.priority_set_by
       and new.priority_set_at is not distinct from old.priority_set_at
       and new.next_step is not distinct from old.next_step
       and new.follow_up_on is not distinct from old.follow_up_on
       and new.stage_changed_at is not distinct from old.stage_changed_at
       and new.last_touch_at is not distinct from old.last_touch_at
       and new.last_touch_by is not distinct from old.last_touch_by then
      return old;
    end if;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

revoke all on function crm_private.guard_account() from public, anon, authenticated;
grant execute on function crm_private.guard_account() to service_role;

-- Activity kinds for this slice. Keeps every earlier kind.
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
  'inquiry_received',
  'sales_update', 'crossover_detected', 'priority_set', 'seed_import_published'
));

-- Priority auto approval stays off. Turning it on needs a later migration that
-- relaxes this check, after Gary and Nick confirm the thresholds.
create table public.crm_priority_settings (
  brand text primary key check (brand = 'cedargrowth'),
  auto_approval_enabled boolean not null default false check (auto_approval_enabled = false),
  thresholds_version text,
  updated_by text not null check (char_length(updated_by) between 3 and 320),
  updated_at timestamptz not null default now()
);
comment on table public.crm_priority_settings is 'Auto approval of market-threshold priorities. Locked off by a check constraint. Not seeded.';

-- ---------------------------------------------------------------- crossover
create table public.crm_crossover_alerts (
  id uuid primary key default gen_random_uuid(),
  brand text not null default 'cedargrowth' check (brand = 'cedargrowth'),
  account_id uuid not null references public.crm_accounts (id),
  account_label text not null check (char_length(account_label) between 1 and 160),
  working_rep text not null check (char_length(working_rep) between 3 and 320),
  other_rep text not null check (char_length(other_rep) between 1 and 320),
  reason text not null check (reason in ('recent_touch_by_other', 'contact_attempt_on_other_rep_account')),
  detected_on date not null default current_date,
  detected_at timestamptz not null default now(),
  recipients text[] not null check (cardinality(recipients) between 1 and 5),
  delivery text not null default 'queued_email_not_configured' check (delivery in ('queued_email_not_configured', 'acknowledged')),
  acknowledged_by text check (acknowledged_by is null or char_length(acknowledged_by) between 3 and 320),
  acknowledged_at timestamptz,
  check ((delivery = 'acknowledged') = (acknowledged_by is not null and acknowledged_at is not null)),
  check (lower(working_rep) <> lower(other_rep)),
  unique (account_id, working_rep, other_rep, detected_on)
);
comment on table public.crm_crossover_alerts is 'Two reps on one account. Addressed to Nick and Gary. Queue rows only: email is not configured and nothing is sent. Not seeded.';

-- ---------------------------------------------------------------- seed import
create table public.crm_seed_runs (
  id uuid primary key default gen_random_uuid(),
  brand text not null default 'cedargrowth' check (brand = 'cedargrowth'),
  kind text not null check (kind in ('target_list', 'name_map', 'contacts', 'activity_seed', 'store_sales')),
  source_tag text not null check (source_tag ~ '^[a-z0-9_:-]{3,80}$'),
  provenance text not null check (provenance in ('unconfirmed', 'hoodie_share', 'hoodie_mcp', 'crm_internal')),
  provenance_confirmed_by text check (provenance_confirmed_by is null or char_length(provenance_confirmed_by) between 3 and 320),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  file_name text not null check (char_length(file_name) between 1 and 300),
  row_count integer not null check (row_count >= 0),
  stats jsonb not null default '{}'::jsonb check (jsonb_typeof(stats) = 'object'),
  status text not null default 'staged' check (status in ('staged', 'published', 'rejected')),
  uploaded_by text not null check (char_length(uploaded_by) between 3 and 320),
  approved_by text check (approved_by is null or char_length(approved_by) between 3 and 320),
  approved_at timestamptz,
  published_counts jsonb check (published_counts is null or jsonb_typeof(published_counts) = 'object'),
  created_at timestamptz not null default now(),
  unique (kind, sha256),
  check ((status = 'published') = (approved_by is not null and approved_at is not null)),
  check (approved_by is null or lower(approved_by) <> lower(uploaded_by)),
  check (kind <> 'store_sales' or status <> 'published' or (provenance in ('hoodie_share', 'hoodie_mcp') and provenance_confirmed_by is not null)),
  check (kind = 'store_sales' or provenance in ('unconfirmed', 'crm_internal'))
);
comment on table public.crm_seed_runs is 'One staged file. Nothing leaves staging until a named approver who is not the uploader publishes. store_sales also needs confirmed Hoodie provenance (ToS 4(b)). Not seeded.';

create table public.crm_seed_rows (
  run_id uuid not null references public.crm_seed_runs (id),
  row_num integer not null check (row_num > 0),
  license text check (license is null or char_length(license) between 1 and 80),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  primary key (run_id, row_num)
);
comment on table public.crm_seed_rows is 'Staged rows. May hold contact PII for matching only. Deleted when imported or rejected. Never read by a rep route.';

create table public.crm_seed_review (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.crm_seed_runs (id),
  row_num integer not null,
  kind text not null check (kind in ('target_list', 'contacts')),
  reason text not null check (reason in ('no_unique_account', 'multiple_accounts', 'license_not_in_crm', 'flagged_in_source')),
  candidate_account_ids uuid[] not null default '{}',
  status text not null default 'open' check (status in ('open', 'resolved_linked', 'resolved_rejected')),
  resolved_account_id uuid references public.crm_accounts (id),
  resolved_by text check (resolved_by is null or char_length(resolved_by) between 3 and 320),
  resolved_at timestamptz,
  unique (run_id, row_num),
  check ((status = 'open') = (resolved_by is null and resolved_at is null)),
  check ((status = 'resolved_linked') = (resolved_account_id is not null))
);
comment on table public.crm_seed_review is 'Rows a person must resolve. Resolving links to an existing account or rejects. Never creates an account.';

create table public.crm_store_name_map (
  license text primary key check (char_length(license) between 1 and 80),
  store_name text not null check (char_length(store_name) between 1 and 200),
  run_id uuid not null references public.crm_seed_runs (id)
);
comment on table public.crm_store_name_map is 'Published store name to license map. A match aid only; it never skips the review queue.';

create table market_intel.store_metrics (
  run_id uuid not null references public.crm_seed_runs (id),
  license text not null check (char_length(license) between 1 and 80),
  brand text not null default 'cedargrowth' check (brand = 'cedargrowth'),
  store_name text not null check (char_length(store_name) between 1 and 200),
  period_end_month date not null check (extract(day from period_end_month) = 1),
  lookback_months integer not null check (lookback_months between 1 and 36),
  stores_in_state integer check (stores_in_state is null or stores_in_state > 0),
  total_lookback_k numeric check (total_lookback_k is null or total_lookback_k >= 0),
  total_rank integer,
  vape_lookback_k numeric check (vape_lookback_k is null or vape_lookback_k >= 0),
  vape_rank integer,
  vape_last_month_k numeric,
  vape_last3_k numeric,
  vape_prior3_k numeric,
  vape_share_pct numeric check (vape_share_pct is null or (vape_share_pct >= 0 and vape_share_pct <= 100)),
  rosin_lookback_k numeric check (rosin_lookback_k is null or rosin_lookback_k >= 0),
  rosin_rank integer,
  rosin_last_month_k numeric,
  rosin_last3_k numeric,
  rosin_prior3_k numeric,
  top_brands jsonb not null default '[]'::jsonb check (jsonb_typeof(top_brands) = 'array'),
  primary key (run_id, license)
);
comment on table market_intel.store_metrics is 'Published store-level market figures in USD thousands. Written only by crm_seed_publish for a store_sales run with confirmed Hoodie provenance. Field meanings are working definitions until Hoodie confirms them.';

-- RLS: forced, nobody but the owner and service_role through functions.
alter table public.crm_priority_settings enable row level security;
alter table public.crm_priority_settings force row level security;
alter table public.crm_crossover_alerts enable row level security;
alter table public.crm_crossover_alerts force row level security;
alter table public.crm_seed_runs enable row level security;
alter table public.crm_seed_runs force row level security;
alter table public.crm_seed_rows enable row level security;
alter table public.crm_seed_rows force row level security;
alter table public.crm_seed_review enable row level security;
alter table public.crm_seed_review force row level security;
alter table public.crm_store_name_map enable row level security;
alter table public.crm_store_name_map force row level security;
alter table market_intel.store_metrics enable row level security;
alter table market_intel.store_metrics force row level security;

revoke all on table public.crm_priority_settings, public.crm_crossover_alerts, public.crm_seed_runs, public.crm_seed_rows, public.crm_seed_review, public.crm_store_name_map from public, anon, authenticated;
revoke all on table market_intel.store_metrics from public, anon, authenticated, service_role;
-- The app reads these through the service role, like every CRM table.
grant select on table public.crm_crossover_alerts, public.crm_seed_runs, public.crm_seed_review, public.crm_store_name_map, public.crm_priority_settings to service_role;
revoke insert, update, delete on table public.crm_crossover_alerts, public.crm_seed_runs, public.crm_seed_rows, public.crm_seed_review, public.crm_store_name_map, public.crm_priority_settings from service_role;
revoke all on table public.crm_seed_rows from service_role;

-- ---------------------------------------------------------------- functions
-- All SECURITY DEFINER with search_path pinned to pg_catalog and every object
-- schema qualified. EXECUTE is granted to service_role only. The application
-- checks who the caller is (portal role, ownership) before calling.

create or replace function public.crm_norm_license(p text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$ select nullif(upper(regexp_replace(coalesce(p, ''), '\s+', '', 'g')), '') $$;

-- One-tap Sales update. One transaction: activity row, account stage, next
-- step and follow-up, last touch, a follow-up task, and crossover detection.
create or replace function public.crm_sales_update(
  p_account_id uuid,
  p_actor_id text,
  p_actor_email text,
  p_enforce_owner boolean,
  p_detect_crossover boolean,
  p_channel text,
  p_outcome text,
  p_summary text,
  p_note text,
  p_account_stage text,
  p_follow_up_on date,
  p_next_step text,
  p_recipients text[]
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_acc public.crm_accounts%rowtype;
  v_me text := lower(btrim(coalesce(p_actor_email, '')));
  v_other text;
  v_task uuid;
  v_alert uuid;
  v_summary text;
begin
  if v_me = '' or char_length(v_me) < 3 then
    raise exception 'actor email is required';
  end if;
  if p_channel not in ('visit', 'call', 'text', 'email') then
    raise exception 'channel is not recognized';
  end if;
  select * into v_acc from public.crm_accounts where id = p_account_id for update;
  if not found or v_acc.brand <> 'cedargrowth' then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if p_enforce_owner and lower(btrim(coalesce(v_acc.assigned_rep, ''))) <> v_me then
    return jsonb_build_object('ok', false, 'reason', 'not_owner');
  end if;

  if p_detect_crossover
     and v_acc.last_touch_by is not null
     and lower(v_acc.last_touch_by) <> v_me
     and v_acc.last_touch_at > now() - interval '30 days' then
    v_other := v_acc.last_touch_by;
    insert into public.crm_crossover_alerts (account_id, account_label, working_rep, other_rep, reason, recipients)
    values (v_acc.id, left(v_acc.display_name, 160), v_me, v_other, 'recent_touch_by_other', p_recipients)
    on conflict (account_id, working_rep, other_rep, detected_on) do nothing
    returning id into v_alert;
    if v_alert is not null then
      insert into public.crm_activity (brand, account_id, kind, summary, actor)
      values ('cedargrowth', v_acc.id, 'crossover_detected', left('Another rep was in contact in the last 30 days: ' || v_other, 400), v_me);
    end if;
  end if;

  v_summary := left(btrim(p_summary || case when coalesce(btrim(p_note), '') <> '' then '. ' || btrim(p_note) else '' end), 400);
  insert into public.crm_activity (brand, account_id, kind, summary, actor)
  values ('cedargrowth', v_acc.id, 'sales_update', v_summary, v_me);

  update public.crm_accounts set
    account_stage = coalesce(p_account_stage, account_stage),
    stage_changed_at = case when p_account_stage is not null and p_account_stage is distinct from account_stage then now() else stage_changed_at end,
    next_step = case when p_next_step is null then next_step else nullif(left(btrim(p_next_step), 200), '') end,
    follow_up_on = p_follow_up_on,
    last_touch_at = now(),
    last_touch_by = v_me,
    updated_by = v_me
  where id = v_acc.id;

  -- Close earlier open follow-ups from Sales updates, then open the new one.
  update public.crm_tasks set status = 'done', completed_at = now(), updated_by = v_me
  where account_id = v_acc.id and brand = 'cedargrowth' and status = 'open' and title like 'Follow up: %';
  if p_follow_up_on is not null then
    insert into public.crm_tasks (brand, account_id, title, due_on, status, owner_actor, created_by, updated_by)
    values ('cedargrowth', v_acc.id, left('Follow up: ' || coalesce(nullif(btrim(p_next_step), ''), 'check in'), 160), p_follow_up_on, 'open', p_actor_id, v_me, v_me)
    returning id into v_task;
  end if;

  return jsonb_build_object(
    'ok', true,
    'taskId', v_task,
    'crossover', case when v_other is null then null else jsonb_build_object('otherRep', v_other, 'reason', 'recent_touch_by_other', 'alertId', v_alert) end
  );
end;
$$;

-- A rep about to contact a store that another rep is working. Records the
-- alert for Nick and Gary and returns who is in contact. Never reveals more
-- than the store name and the rep.
create or replace function public.crm_record_contact_attempt(
  p_account_id uuid,
  p_actor_email text,
  p_recipients text[]
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_acc public.crm_accounts%rowtype;
  v_me text := lower(btrim(coalesce(p_actor_email, '')));
  v_other text;
  v_alert uuid;
begin
  select * into v_acc from public.crm_accounts where id = p_account_id;
  if not found or v_acc.brand <> 'cedargrowth' then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_acc.assigned_rep is not null and lower(btrim(v_acc.assigned_rep)) <> v_me then
    v_other := btrim(v_acc.assigned_rep);
  elsif v_acc.last_touch_by is not null and lower(v_acc.last_touch_by) <> v_me and v_acc.last_touch_at > now() - interval '30 days' then
    v_other := v_acc.last_touch_by;
  end if;
  if v_other is null then
    return jsonb_build_object('ok', true, 'otherRep', null);
  end if;
  insert into public.crm_crossover_alerts (account_id, account_label, working_rep, other_rep, reason, recipients)
  values (v_acc.id, left(v_acc.display_name, 160), v_me, v_other, 'contact_attempt_on_other_rep_account', p_recipients)
  on conflict (account_id, working_rep, other_rep, detected_on) do nothing
  returning id into v_alert;
  if v_alert is not null then
    insert into public.crm_activity (brand, account_id, kind, summary, actor)
    values ('cedargrowth', v_acc.id, 'crossover_detected', left(v_me || ' tried to contact a store ' || v_other || ' is working', 400), v_me);
  end if;
  return jsonb_build_object('ok', true, 'otherRep', v_other, 'alertId', v_alert);
end;
$$;

create or replace function public.crm_ack_crossover(p_alert_id uuid, p_actor text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  update public.crm_crossover_alerts
  set delivery = 'acknowledged', acknowledged_by = lower(btrim(p_actor)), acknowledged_at = now()
  where id = p_alert_id and delivery <> 'acknowledged';
  return found;
end;
$$;

-- Manual priority and wave (sales manager or admin; the app checks the role).
create or replace function public.crm_set_priority(p_account_id uuid, p_wave smallint, p_priority text, p_actor text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  update public.crm_accounts set
    wave = p_wave,
    priority = p_priority,
    priority_source = case when p_priority is null then null else 'manual' end,
    priority_set_by = case when p_priority is null then null else lower(btrim(p_actor)) end,
    priority_set_at = case when p_priority is null then null else now() end,
    updated_by = lower(btrim(p_actor))
  where id = p_account_id and brand = 'cedargrowth';
  if not found then return false; end if;
  insert into public.crm_activity (brand, account_id, kind, summary, actor)
  values ('cedargrowth', p_account_id, 'priority_set', left('Wave ' || coalesce(p_wave::text, 'none') || ', priority ' || coalesce(p_priority, 'none'), 400), lower(btrim(p_actor)));
  return true;
end;
$$;

-- Stage a file. Rows are validated and stripped in the application first; this
-- re-checks the shape and refuses repeats.
create or replace function public.crm_seed_stage(
  p_kind text,
  p_source_tag text,
  p_provenance text,
  p_sha256 text,
  p_file_name text,
  p_uploaded_by text,
  p_stats jsonb,
  p_rows jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_run uuid;
  v_row jsonb;
  v_i integer := 0;
begin
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'rows must be an array';
  end if;
  insert into public.crm_seed_runs (kind, source_tag, provenance, sha256, file_name, row_count, stats, uploaded_by)
  values (p_kind, p_source_tag, p_provenance, p_sha256, p_file_name, jsonb_array_length(p_rows), coalesce(p_stats, '{}'::jsonb), lower(btrim(p_uploaded_by)))
  returning id into v_run;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_i := v_i + 1;
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'row % is not an object', v_i;
    end if;
    insert into public.crm_seed_rows (run_id, row_num, license, payload)
    values (v_run, v_i, public.crm_norm_license(v_row ->> 'license'), v_row);
  end loop;
  return v_run;
end;
$$;

-- Confirm where a store_sales file came from. The confirmer is recorded and
-- must not be the uploader.
create or replace function public.crm_seed_confirm_provenance(p_run_id uuid, p_provenance text, p_actor text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_run public.crm_seed_runs%rowtype;
begin
  select * into v_run from public.crm_seed_runs where id = p_run_id for update;
  if not found or v_run.kind <> 'store_sales' or v_run.status <> 'staged' then
    return false;
  end if;
  if p_provenance not in ('hoodie_share', 'hoodie_mcp') then
    raise exception 'provenance must be an official Hoodie share or MCP pull';
  end if;
  if lower(btrim(p_actor)) = lower(v_run.uploaded_by) then
    raise exception 'the uploader cannot confirm provenance';
  end if;
  update public.crm_seed_runs set provenance = p_provenance, provenance_confirmed_by = lower(btrim(p_actor)) where id = p_run_id;
  return true;
end;
$$;

create or replace function public.crm_seed_reject(p_run_id uuid, p_actor text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  update public.crm_seed_runs set status = 'rejected', stats = stats || jsonb_build_object('rejected_by', lower(btrim(p_actor)))
  where id = p_run_id and status = 'staged';
  if not found then return false; end if;
  delete from public.crm_seed_rows where run_id = p_run_id;
  return true;
end;
$$;

-- Apply one target-list row to one account. Fills empty fields only: never
-- overwrites what the sales manager set, never creates an account.
create or replace function public.crm_seed_apply_target(p_account_id uuid, p_payload jsonb, p_actor text)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_wave smallint := nullif(p_payload ->> 'wave', '')::smallint;
  v_priority text := nullif(p_payload ->> 'priority', '');
  v_stage text := nullif(p_payload ->> 'accountStage', '');
begin
  update public.crm_accounts set
    wave = coalesce(wave, v_wave),
    priority = coalesce(priority, v_priority),
    priority_source = case when priority is null and v_priority is not null then 'seed_suggested' else priority_source end,
    priority_set_by = case when priority is null and v_priority is not null then lower(btrim(p_actor)) else priority_set_by end,
    priority_set_at = case when priority is null and v_priority is not null then now() else priority_set_at end,
    account_stage = coalesce(account_stage, v_stage),
    updated_by = lower(btrim(p_actor))
  where id = p_account_id and brand = 'cedargrowth';
end;
$$;

create or replace function public.crm_seed_insert_contact(p_account_id uuid, p_payload jsonb, p_source_tag text, p_actor text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_email text := nullif(lower(btrim(coalesce(p_payload ->> 'email', ''))), '');
  v_name text := nullif(btrim(coalesce(p_payload ->> 'name', '')), '');
begin
  if v_name is null and v_email is null then
    return false;
  end if;
  if v_email is not null and exists (
    select 1 from public.crm_contacts where account_id = p_account_id and lower(coalesce(email, '')) = v_email
  ) then
    return false;
  end if;
  insert into public.crm_contacts (brand, account_id, name, title, email, phone, notes, created_by, updated_by)
  values (
    'cedargrowth', p_account_id,
    left(coalesce(v_name, v_email), 160),
    nullif(left(btrim(coalesce(p_payload ->> 'title', '')), 120), ''),
    left(v_email, 200),
    nullif(left(btrim(coalesce(p_payload ->> 'phone', '')), 40), ''),
    left('Imported from ' || p_source_tag || ' for matching. Storing is not consent to contact.', 4000),
    lower(btrim(p_actor)), lower(btrim(p_actor))
  );
  return true;
end;
$$;

-- Publish a staged run. Named approver, not the uploader. Never creates an
-- account. Unmatched or ambiguous rows go to the review queue.
create or replace function public.crm_seed_publish(p_run_id uuid, p_approver text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_run public.crm_seed_runs%rowtype;
  v_me text := lower(btrim(coalesce(p_approver, '')));
  r record;
  v_ids uuid[];
  v_applied integer := 0;
  v_queued integer := 0;
  v_skipped integer := 0;
  v_reason text;
  v_period date;
begin
  select * into v_run from public.crm_seed_runs where id = p_run_id for update;
  if not found or v_run.status <> 'staged' then
    raise exception 'run is not staged';
  end if;
  if v_me = '' or v_me = lower(v_run.uploaded_by) then
    raise exception 'the uploader cannot approve their own file';
  end if;
  if v_run.kind = 'store_sales' and (v_run.provenance not in ('hoodie_share', 'hoodie_mcp') or v_run.provenance_confirmed_by is null) then
    raise exception 'store sales stay staged until provenance is confirmed as an official Hoodie share or MCP pull';
  end if;

  for r in select row_num, license, payload from public.crm_seed_rows where run_id = p_run_id order by row_num loop
    if v_run.kind = 'name_map' then
      if r.license is null or coalesce(r.payload ->> 'name', '') = '' then
        v_skipped := v_skipped + 1;
      else
        insert into public.crm_store_name_map (license, store_name, run_id)
        values (r.license, left(r.payload ->> 'name', 200), p_run_id)
        on conflict (license) do update set store_name = excluded.store_name, run_id = excluded.run_id;
        v_applied := v_applied + 1;
      end if;
    elsif v_run.kind = 'store_sales' then
      v_period := nullif(r.payload ->> 'periodEndMonth', '')::date;
      insert into market_intel.store_metrics (
        run_id, license, store_name, period_end_month, lookback_months, stores_in_state,
        total_lookback_k, total_rank, vape_lookback_k, vape_rank, vape_last_month_k, vape_last3_k, vape_prior3_k, vape_share_pct,
        rosin_lookback_k, rosin_rank, rosin_last_month_k, rosin_last3_k, rosin_prior3_k, top_brands
      ) values (
        p_run_id, r.license, left(r.payload ->> 'name', 200), v_period, (r.payload ->> 'lookbackMonths')::integer, nullif(r.payload ->> 'storesInState', '')::integer,
        (r.payload ->> 'totalLookbackK')::numeric, (r.payload ->> 'totalRank')::integer, (r.payload ->> 'vapeLookbackK')::numeric, (r.payload ->> 'vapeRank')::integer,
        (r.payload ->> 'vapeLastMonthK')::numeric, (r.payload ->> 'vapeLast3K')::numeric, (r.payload ->> 'vapePrior3K')::numeric, (r.payload ->> 'vapeSharePct')::numeric,
        (r.payload ->> 'rosinLookbackK')::numeric, (r.payload ->> 'rosinRank')::integer, (r.payload ->> 'rosinLastMonthK')::numeric, (r.payload ->> 'rosinLast3K')::numeric,
        (r.payload ->> 'rosinPrior3K')::numeric, coalesce(r.payload -> 'topBrands', '[]'::jsonb)
      );
      v_applied := v_applied + 1;
    elsif v_run.kind = 'activity_seed' then
      v_skipped := v_skipped + 1;
    else
      -- target_list and contacts: match by license only, exactly one account.
      v_reason := null;
      v_ids := array(select a.id from public.crm_accounts a where a.brand = 'cedargrowth' and r.license is not null and public.crm_norm_license(a.license_ref) = r.license);
      if v_run.kind = 'target_list' and coalesce(r.payload ->> 'flagged', 'false') = 'true' then
        v_reason := 'flagged_in_source';
      elsif r.license is null then
        v_reason := case when coalesce(r.payload ->> 'reviewHint', '') = 'multiple' then 'multiple_accounts' else 'no_unique_account' end;
      elsif cardinality(v_ids) = 0 then
        v_reason := 'license_not_in_crm';
      elsif cardinality(v_ids) > 1 then
        v_reason := 'multiple_accounts';
      end if;
      if v_reason is not null then
        insert into public.crm_seed_review (run_id, row_num, kind, reason, candidate_account_ids)
        values (p_run_id, r.row_num, v_run.kind, v_reason, coalesce(v_ids, '{}'));
        v_queued := v_queued + 1;
      elsif v_run.kind = 'target_list' then
        perform public.crm_seed_apply_target(v_ids[1], r.payload, v_me);
        v_applied := v_applied + 1;
      else
        if public.crm_seed_insert_contact(v_ids[1], r.payload, v_run.source_tag, v_me) then
          v_applied := v_applied + 1;
        else
          v_skipped := v_skipped + 1;
        end if;
        delete from public.crm_seed_rows where run_id = p_run_id and row_num = r.row_num;
      end if;
    end if;
  end loop;

  -- Rows not waiting in review are no longer needed in staging.
  delete from public.crm_seed_rows s
  where s.run_id = p_run_id
    and not exists (select 1 from public.crm_seed_review q where q.run_id = s.run_id and q.row_num = s.row_num);

  update public.crm_seed_runs set
    status = 'published', approved_by = v_me, approved_at = now(),
    published_counts = jsonb_build_object('applied', v_applied, 'queued', v_queued, 'skipped', v_skipped)
  where id = p_run_id;

  insert into public.crm_activity (brand, account_id, kind, summary, actor)
  values ('cedargrowth', null, 'seed_import_published', left(v_run.kind || ' from ' || v_run.source_tag || ': ' || v_applied || ' applied, ' || v_queued || ' to review, ' || v_skipped || ' skipped', 400), v_me);

  return jsonb_build_object('applied', v_applied, 'queued', v_queued, 'skipped', v_skipped);
end;
$$;

-- Resolve one review item: link to an existing account, or reject. Never creates an account.
create or replace function public.crm_seed_resolve(p_review_id uuid, p_account_id uuid, p_actor text)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_item public.crm_seed_review%rowtype;
  v_run public.crm_seed_runs%rowtype;
  v_payload jsonb;
  v_me text := lower(btrim(coalesce(p_actor, '')));
begin
  select * into v_item from public.crm_seed_review where id = p_review_id for update;
  if not found or v_item.status <> 'open' then
    return 'not_open';
  end if;
  select * into v_run from public.crm_seed_runs where id = v_item.run_id;
  select payload into v_payload from public.crm_seed_rows where run_id = v_item.run_id and row_num = v_item.row_num;
  if p_account_id is null then
    update public.crm_seed_review set status = 'resolved_rejected', resolved_by = v_me, resolved_at = now() where id = p_review_id;
  else
    if not exists (select 1 from public.crm_accounts where id = p_account_id and brand = 'cedargrowth') then
      return 'account_not_found';
    end if;
    if v_payload is null then
      return 'row_missing';
    end if;
    if v_item.kind = 'target_list' then
      perform public.crm_seed_apply_target(p_account_id, v_payload, v_me);
    else
      perform public.crm_seed_insert_contact(p_account_id, v_payload, v_run.source_tag, v_me);
    end if;
    update public.crm_seed_review set status = 'resolved_linked', resolved_account_id = p_account_id, resolved_by = v_me, resolved_at = now() where id = p_review_id;
  end if;
  delete from public.crm_seed_rows where run_id = v_item.run_id and row_num = v_item.row_num;
  return 'ok';
end;
$$;

-- Review queue for admins: only the fields needed to decide.
create or replace function public.crm_seed_review_open(p_limit integer)
returns table (id uuid, run_id uuid, kind text, reason text, candidate_account_ids uuid[], label text, company text, license text)
language sql
security definer
set search_path = pg_catalog
as $$
  select q.id, q.run_id, q.kind, q.reason, q.candidate_account_ids,
         left(coalesce(s.payload ->> 'name', s.payload ->> 'store', ''), 160),
         left(coalesce(s.payload ->> 'company', s.payload ->> 'city', ''), 160),
         s.license
  from public.crm_seed_review q
  join public.crm_seed_rows s on s.run_id = q.run_id and s.row_num = q.row_num
  where q.status = 'open'
  order by q.run_id, q.row_num
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
$$;

-- Published market figures, latest published store_sales run only.
create or replace function public.crm_store_metrics_latest()
returns setof market_intel.store_metrics
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select m.* from market_intel.store_metrics m
  where m.run_id = (
    select r.id from public.crm_seed_runs r
    where r.kind = 'store_sales' and r.status = 'published'
    order by r.approved_at desc limit 1
  )
$$;

revoke all on function public.crm_norm_license(text) from public, anon, authenticated;
revoke all on function public.crm_sales_update(uuid, text, text, boolean, boolean, text, text, text, text, text, date, text, text[]) from public, anon, authenticated;
revoke all on function public.crm_record_contact_attempt(uuid, text, text[]) from public, anon, authenticated;
revoke all on function public.crm_ack_crossover(uuid, text) from public, anon, authenticated;
revoke all on function public.crm_set_priority(uuid, smallint, text, text) from public, anon, authenticated;
revoke all on function public.crm_seed_stage(text, text, text, text, text, text, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.crm_seed_confirm_provenance(uuid, text, text) from public, anon, authenticated;
revoke all on function public.crm_seed_reject(uuid, text) from public, anon, authenticated;
revoke all on function public.crm_seed_apply_target(uuid, jsonb, text) from public, anon, authenticated, service_role;
revoke all on function public.crm_seed_insert_contact(uuid, jsonb, text, text) from public, anon, authenticated, service_role;
revoke all on function public.crm_seed_publish(uuid, text) from public, anon, authenticated;
revoke all on function public.crm_seed_resolve(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.crm_seed_review_open(integer) from public, anon, authenticated;
revoke all on function public.crm_store_metrics_latest() from public, anon, authenticated;

grant execute on function public.crm_norm_license(text) to service_role;
grant execute on function public.crm_sales_update(uuid, text, text, boolean, boolean, text, text, text, text, text, date, text, text[]) to service_role;
grant execute on function public.crm_record_contact_attempt(uuid, text, text[]) to service_role;
grant execute on function public.crm_ack_crossover(uuid, text) to service_role;
grant execute on function public.crm_set_priority(uuid, smallint, text, text) to service_role;
grant execute on function public.crm_seed_stage(text, text, text, text, text, text, jsonb, jsonb) to service_role;
grant execute on function public.crm_seed_confirm_provenance(uuid, text, text) to service_role;
grant execute on function public.crm_seed_reject(uuid, text) to service_role;
grant execute on function public.crm_seed_publish(uuid, text) to service_role;
grant execute on function public.crm_seed_resolve(uuid, uuid, text) to service_role;
grant execute on function public.crm_seed_review_open(integer) to service_role;
grant execute on function public.crm_store_metrics_latest() to service_role;
