-- 0153: Sales sign-off, in-app opportunity acknowledgements and a shared
-- portal sign-in rate limit.
-- Prepared only. Do not apply from CI. Apply by hand as one transaction through
-- scripts/crm-apply-0153.sql, only after review and Gary's call. Needs 0150.
-- No seed rows. No cron. No Bond objects. Nothing is sent from here.
--
-- 1. crm_threshold_versions and crm_threshold_signoffs: the A/B/C priority cut
--    points as numbered, immutable versions, and Nick's and Gary's
--    approve / changes-needed decisions against a version. Editing the cut
--    points writes a new version, so earlier approvals no longer count.
--    Auto-approval is NOT turned on here: crm_priority_settings and its
--    auto_approval_enabled = false check (0150) are left exactly as they are.
-- 2. crm_opportunity_acks: who acknowledged which in-app opportunity alert.
--    Nothing is emailed, texted or posted. crm_intel_alerts (0121) is not
--    touched.
-- 3. crm_signin_attempts: sign-in attempt times per hashed client key, so the
--    portal sign-in limit holds across server instances. Only a SHA-256 hex
--    digest is stored, never an address.
--
-- Access: every table is closed to every API role (forced RLS, no grants). The
-- app reaches them only through the security definer functions below,
-- executable by service_role only. Who may edit or decide is checked in the
-- app (src/lib/sales/signoff.ts); the tables back that up.

do $$
begin
  if to_regclass('public.crm_priority_settings') is null then
    raise exception '0153 needs 0150 (Sales portal slice 1) applied first.';
  end if;
  if to_regclass('public.crm_threshold_versions') is not null then
    raise exception '0153 is already applied.';
  end if;
end $$;

-- ------------------------------------------------------------ thresholds
create table public.crm_threshold_versions (
  version integer primary key check (version >= 1),
  brand text not null default 'cedargrowth' check (brand = 'cedargrowth'),
  cuts jsonb not null check (
    jsonb_typeof(cuts) = 'object'
    and cuts ?& array['rosinTopK', 'rosinStrongK', 'rosinMedianK', 'vapeGapMinK', 'rosinGapMaxK']
    and (cuts - array['rosinTopK', 'rosinStrongK', 'rosinMedianK', 'vapeGapMinK', 'rosinGapMaxK']) = '{}'::jsonb
    and jsonb_typeof(cuts->'rosinTopK') = 'number'
    and jsonb_typeof(cuts->'rosinStrongK') = 'number'
    and jsonb_typeof(cuts->'rosinMedianK') = 'number'
    and jsonb_typeof(cuts->'vapeGapMinK') = 'number'
    and jsonb_typeof(cuts->'rosinGapMaxK') = 'number'
  ),
  note text not null default '' check (char_length(note) <= 500),
  created_by text not null check (created_by ~ '^[^[:space:]@]+@[^[:space:]@]+$'),
  created_at timestamptz not null default now()
);
comment on table public.crm_threshold_versions is
  'Sales A/B/C priority cut points as immutable numbered versions. A new version resets sign-off. Does not turn on auto-approval. Not seeded.';

create table public.crm_threshold_signoffs (
  id uuid primary key default gen_random_uuid(),
  version integer not null references public.crm_threshold_versions (version),
  approver text not null check (approver in ('gary@cedargrowthco.com', 'nick@cedargrowthco.com')),
  decision text not null check (decision in ('approve', 'changes_needed')),
  note text not null default '' check (char_length(note) <= 1000),
  decided_at timestamptz not null default now()
);
comment on table public.crm_threshold_signoffs is
  'Nick''s and Gary''s threshold decisions, append only. The latest row per approver for the current version counts. Not seeded.';
create index crm_threshold_signoffs_version_idx on public.crm_threshold_signoffs (version, approver, decided_at desc);

-- ------------------------------------------------------- opportunity acks
create table public.crm_opportunity_acks (
  alert_key text primary key check (alert_key ~ '^opp:[a-z_]{1,40}:[A-Za-z0-9._-]{1,80}:[0-9A-Za-z-]{1,20}$'),
  acked_by text not null check (acked_by ~ '^[^[:space:]@]+@[^[:space:]@]+$'),
  acked_at timestamptz not null default now()
);
comment on table public.crm_opportunity_acks is
  'In-app opportunity alerts acknowledged by Gary or Nick. Nothing is sent. Not seeded.';

-- ---------------------------------------------------- sign-in rate limit
create table public.crm_signin_attempts (
  id bigint generated always as identity primary key,
  bucket text not null check (bucket ~ '^[0-9a-f]{64}$'),
  attempted_at timestamptz not null default now()
);
comment on table public.crm_signin_attempts is
  'Portal sign-in attempt times per SHA-256 client key, for a limit shared across server instances. No addresses. Rows older than a day are pruned on use.';
create index crm_signin_attempts_bucket_idx on public.crm_signin_attempts (bucket, attempted_at);
create index crm_signin_attempts_time_idx on public.crm_signin_attempts (attempted_at);

-- --------------------------------------------------- append-only backstop
create function public.crm_signoff_refuse_change()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  raise exception '% rows cannot be changed or deleted.', tg_table_name;
end
$$;
revoke all on function public.crm_signoff_refuse_change() from public, anon, authenticated, service_role;

create trigger crm_threshold_versions_append_only before update or delete on public.crm_threshold_versions
  for each row execute function public.crm_signoff_refuse_change();
create trigger crm_threshold_signoffs_append_only before update or delete on public.crm_threshold_signoffs
  for each row execute function public.crm_signoff_refuse_change();
create trigger crm_opportunity_acks_append_only before update or delete on public.crm_opportunity_acks
  for each row execute function public.crm_signoff_refuse_change();

alter table public.crm_threshold_versions enable row level security;
alter table public.crm_threshold_versions force row level security;
alter table public.crm_threshold_signoffs enable row level security;
alter table public.crm_threshold_signoffs force row level security;
alter table public.crm_opportunity_acks enable row level security;
alter table public.crm_opportunity_acks force row level security;
alter table public.crm_signin_attempts enable row level security;
alter table public.crm_signin_attempts force row level security;
revoke all on table public.crm_threshold_versions, public.crm_threshold_signoffs, public.crm_opportunity_acks, public.crm_signin_attempts
  from public, anon, authenticated, service_role;

-- -------------------------------------------------------------- functions
-- Current version (highest number) with every decision recorded against it.
create function public.crm_threshold_state()
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select pg_catalog.jsonb_build_object(
    'current', (
      select pg_catalog.jsonb_build_object('version', v.version, 'cuts', v.cuts, 'note', v.note, 'created_by', v.created_by, 'created_at', v.created_at)
      from public.crm_threshold_versions v order by v.version desc limit 1
    ),
    'decisions', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('approver', s.approver, 'decision', s.decision, 'note', s.note, 'decided_at', s.decided_at, 'version', s.version) order by s.decided_at desc)
      from public.crm_threshold_signoffs s
      where s.version = (select max(version) from public.crm_threshold_versions)
    ), '[]'::jsonb),
    'versions', (select count(*) from public.crm_threshold_versions)
  )
$$;

-- Records new cut points as the next version. Earlier decisions stay on
-- record but no longer apply.
create function public.crm_threshold_propose(p_cuts jsonb, p_note text, p_actor text)
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_next integer;
begin
  if p_actor is null or p_actor !~ '^[^[:space:]@]+@[^[:space:]@]+$' then
    raise exception 'A named staff address is required.' using errcode = 'check_violation';
  end if;
  lock table public.crm_threshold_versions in exclusive mode;
  select coalesce(max(version), 0) + 1 into v_next from public.crm_threshold_versions;
  insert into public.crm_threshold_versions (version, cuts, note, created_by)
  values (v_next, p_cuts, coalesce(p_note, ''), pg_catalog.lower(p_actor));
  return v_next;
end
$$;

-- A decision counts only against the current version. A decision for an older
-- version is refused, so both approvals are always for the same numbers.
create function public.crm_threshold_decide(p_version integer, p_decision text, p_note text, p_actor text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_current integer;
begin
  lock table public.crm_threshold_versions in share mode;
  select max(version) into v_current from public.crm_threshold_versions;
  if v_current is null or p_version is distinct from v_current then
    raise exception 'Those thresholds have changed. Review the current version.';
  end if;
  insert into public.crm_threshold_signoffs (version, approver, decision, note)
  values (p_version, pg_catalog.lower(p_actor), p_decision, coalesce(p_note, ''));
  return true;
end
$$;

create function public.crm_opportunity_acks_for(p_keys text[])
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', a.alert_key, 'acked_by', a.acked_by, 'acked_at', a.acked_at)), '[]'::jsonb)
  from public.crm_opportunity_acks a
  where a.alert_key = any (p_keys)
$$;

-- True once the key is acknowledged (first acknowledgement is kept).
create function public.crm_opportunity_ack(p_key text, p_actor text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  insert into public.crm_opportunity_acks (alert_key, acked_by)
  values (p_key, pg_catalog.lower(p_actor))
  on conflict (alert_key) do nothing;
  return true;
end
$$;

-- Counts recent attempts for a hashed client key and records this one when it
-- is allowed. Refused attempts are not recorded. Serialized per key.
create function public.crm_signin_rate_hit(p_bucket text, p_window_seconds integer, p_limit integer)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_count integer;
begin
  if p_bucket is null or p_bucket !~ '^[0-9a-f]{64}$' then
    raise exception 'Bad sign-in key.' using errcode = 'check_violation';
  end if;
  if p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 or p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception 'Bad sign-in limit.' using errcode = 'check_violation';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('crm_signin:' || p_bucket));
  delete from public.crm_signin_attempts where attempted_at < pg_catalog.now() - interval '1 day';
  select count(*) into v_count from public.crm_signin_attempts
  where bucket = p_bucket and attempted_at > pg_catalog.now() - pg_catalog.make_interval(secs => p_window_seconds);
  if v_count >= p_limit then
    return false;
  end if;
  insert into public.crm_signin_attempts (bucket) values (p_bucket);
  return true;
end
$$;

revoke all on function public.crm_threshold_state() from public, anon, authenticated;
revoke all on function public.crm_threshold_propose(jsonb, text, text) from public, anon, authenticated;
revoke all on function public.crm_threshold_decide(integer, text, text, text) from public, anon, authenticated;
revoke all on function public.crm_opportunity_acks_for(text[]) from public, anon, authenticated;
revoke all on function public.crm_opportunity_ack(text, text) from public, anon, authenticated;
revoke all on function public.crm_signin_rate_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.crm_threshold_state() to service_role;
grant execute on function public.crm_threshold_propose(jsonb, text, text) to service_role;
grant execute on function public.crm_threshold_decide(integer, text, text, text) to service_role;
grant execute on function public.crm_opportunity_acks_for(text[]) to service_role;
grant execute on function public.crm_opportunity_ack(text, text) to service_role;
grant execute on function public.crm_signin_rate_hit(text, integer, integer) to service_role;

do $$
begin
  if has_table_privilege('service_role', 'public.crm_threshold_signoffs', 'select')
     or has_table_privilege('authenticated', 'public.crm_threshold_versions', 'select')
     or has_table_privilege('anon', 'public.crm_signin_attempts', 'select')
     or has_function_privilege('anon', 'public.crm_signin_rate_hit(text,integer,integer)', 'execute')
     or has_function_privilege('authenticated', 'public.crm_threshold_decide(integer,text,text,text)', 'execute')
     or not has_function_privilege('service_role', 'public.crm_opportunity_ack(text,text)', 'execute') then
    raise exception '0153 grants are wrong.';
  end if;
  if exists (select 1 from public.crm_priority_settings where auto_approval_enabled) then
    raise exception 'Auto-approval must stay off.';
  end if;
end $$;
