#!/bin/sh
# Proves migration 0154 on a throwaway local database: applies 0120 through
# 0142 and 0150 to 0153, then 0154; exercises metric choice and per-rep targets
# with synthetic values; checks the table checks, append-only choices, RLS and
# grants; rolls back and re-applies. Local Postgres only. No hosted project.
# No real data.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=crm_0154_selftest
run() { sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -q "$@"; }
fail() { echo "FAIL: $1"; sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null; exit 1; }
sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists ${DB};" >/dev/null
sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "create database ${DB};" >/dev/null
run -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if; if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if; if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if; end \$\$;" >/dev/null
run <<'SQL' >/dev/null
create schema if not exists storage;
create table if not exists storage.buckets (id text primary key, name text not null unique, public boolean not null default false, file_size_limit bigint, allowed_mime_types text[]);
create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text not null references storage.buckets (id), name text not null);
alter table storage.objects enable row level security;
alter table storage.objects force row level security;
grant usage on schema storage to anon, authenticated, service_role;
SQL
awk -v root="$ROOT" '
  /^\\ir / { sub(/^\\ir \.\.\//, "\\ir " root "/"); print; next }
  { print }
' "${ROOT}/scripts/crm-apply-bundle.sql" > /tmp/crm-0154-bundle.sql
run --single-transaction -f /tmp/crm-0154-bundle.sql >/tmp/crm-0154-bundle.log 2>&1
rm -f /tmp/crm-0154-bundle.sql
run --single-transaction -f "${ROOT}/supabase/migrations/0142_market_intel_hoodie.sql" >/tmp/crm-0154-0142.log 2>&1
run -f "${ROOT}/scripts/crm-apply-0150.sql" >/tmp/crm-0154-0150.log 2>&1
run -f "${ROOT}/scripts/crm-apply-0151.sql" >/tmp/crm-0154-0151.log 2>&1
run -f "${ROOT}/scripts/crm-apply-0152.sql" >/tmp/crm-0154-0152.log 2>&1
run -f "${ROOT}/scripts/crm-apply-0153.sql" >/tmp/crm-0154-0153.log 2>&1
run -f "${ROOT}/scripts/crm-apply-0154.sql" >/tmp/crm-0154-apply.log 2>&1 || { cat /tmp/crm-0154-apply.log; fail '0154 did not apply'; }
echo 'ok: 0154 applies on top of 0120 through 0142 and 0150 to 0153'
set +e
run -f "${ROOT}/scripts/crm-apply-0154.sql" >/tmp/crm-0154-twice.log 2>&1
TWICE=$?
if [ "$TWICE" -eq 0 ] || ! grep -q 'already applied' /tmp/crm-0154-twice.log; then fail '0154 applied twice'; fi
echo 'ok: 0154 refuses to apply twice'

svc() { run -tA -c "set role service_role; $1"; }
refused() {
  set +e
  run -c "set role service_role; $1" >/tmp/crm-0154-bad.log 2>&1
  RC=$?
  set -e
  [ "$RC" -ne 0 ] || fail "accepted: $2"
}
E=$(svc "select ((s->'active') is null or s->>'active' is null)::text || ',' || jsonb_array_length(s->'targets') from (select public.crm_targets_state('month', '2026-12-01') s) x;")
[ "$E" = "true,0" ] || fail "empty: ${E}"
echo 'ok: nothing is chosen or set until someone does it (no seed rows)'
svc "select public.crm_target_choose_metric('deals_won', 'Gary@CedarGrowthCo.com');" >/dev/null
svc "select pg_sleep(0.01); select public.crm_target_choose_metric('activities', 'kevin@cedargrowthco.com');" >/dev/null
A=$(svc "select (s->'active'->>'metric_id') || ',' || (s->'active'->>'chosen_by') || ',' || jsonb_array_length(s->'choices') from (select public.crm_targets_state('month', '2026-12-01') s) x;")
[ "$A" = "activities,kevin@cedargrowthco.com,2" ] || fail "active: ${A}"
echo 'ok: the latest choice is the active metric; earlier choices stay on record with who chose them'
svc "select public.crm_target_set('Rep1@CedarGrowthCo.com', 'deals_won', 'month', '2026-12-01', 5, 'nick@cedargrowthco.com');" >/dev/null
svc "select public.crm_target_set('rep1@cedargrowthco.com', 'activities', 'month', '2026-12-01', 40, 'nick@cedargrowthco.com');" >/dev/null
U=$(svc "select (public.crm_target_set('rep1@cedargrowthco.com', 'activities', 'month', '2026-12-01', 45, 'gary@cedargrowthco.com'))->>'target_value';")
[ "$U" = "45" ] || fail "update: ${U}"
T=$(svc "select string_agg((t->>'metric_id') || ':' || (t->>'target_value') || ':' || (t->>'set_by') || ':' || (t->>'updated_by'), ';' order by t->>'metric_id') from jsonb_array_elements((public.crm_targets_state('month', '2026-12-01'))->'targets') t;")
[ "$T" = "activities:45:nick@cedargrowthco.com:gary@cedargrowthco.com;deals_won:5:nick@cedargrowthco.com:nick@cedargrowthco.com" ] || fail "targets: ${T}"
echo 'ok: a target per rep, metric and period; setting it again updates the value and records who changed it; the older metric target keeps its label'
Q=$(svc "select (public.crm_target_set('rep1@cedargrowthco.com', 'deals_won', 'quarter', '2026-10-01', 12, 'nick@cedargrowthco.com'))->>'period';")
[ "$Q" = "quarter" ] || fail "quarter: ${Q}"
OTHER=$(svc "select jsonb_array_length((public.crm_targets_state('month', '2026-11-01'))->'targets');")
[ "$OTHER" = "0" ] || fail "period filter: ${OTHER}"
echo 'ok: quarter targets work and state is per period'
refused "select public.crm_target_set('rep1@cedargrowthco.com', 'deals_won', 'month', '2026-12-02', 1, 'nick@cedargrowthco.com');" 'a period start that is not the first'
refused "select public.crm_target_set('rep1@cedargrowthco.com', 'deals_won', 'quarter', '2026-11-01', 1, 'nick@cedargrowthco.com');" 'a quarter not starting Jan/Apr/Jul/Oct'
refused "select public.crm_target_set('rep1@cedargrowthco.com', 'deals_won', 'week', '2026-11-30', 1, 'nick@cedargrowthco.com');" 'a week period'
refused "select public.crm_target_set('rep1@cedargrowthco.com', 'gross_margin', 'month', '2026-12-01', 1, 'nick@cedargrowthco.com');" 'an unknown metric'
refused "select public.crm_target_set('rep1@cedargrowthco.com', 'deals_won', 'month', '2026-12-01', -1, 'nick@cedargrowthco.com');" 'a negative target'
refused "select public.crm_target_set('Sales team', 'deals_won', 'month', '2026-12-01', 1, 'nick@cedargrowthco.com');" 'a target without one rep'
refused "select public.crm_target_choose_metric('gross_margin', 'gary@cedargrowthco.com');" 'choosing an unknown metric'
refused "update public.crm_target_metric_choices set metric_id = 'samples';" 'changing a metric choice'
run -c "delete from public.crm_target_metric_choices;" >/tmp/crm-0154-bad.log 2>&1 && fail 'owner deleted a metric choice'
echo 'ok: bad periods, unknown metrics, negative values and unnamed reps are refused; metric choices are append only'

GR=$(run -tA -c "select has_table_privilege('service_role','public.crm_sales_targets','select')::text || ',' || has_table_privilege('authenticated','public.crm_target_metric_choices','insert')::text || ',' || has_function_privilege('anon','public.crm_targets_state(text,date)','execute')::text || ',' || has_function_privilege('authenticated','public.crm_target_set(text,text,text,date,bigint,text)','execute')::text || ',' || has_function_privilege('service_role','public.crm_target_set(text,text,text,date,bigint,text)','execute')::text || ',' || (select bool_and(relforcerowsecurity) from pg_class where relname in ('crm_sales_targets','crm_target_metric_choices'))::text;")
[ "$GR" = "false,false,false,false,true,true" ] || fail "grants: ${GR}"
set +e
run -c "set role service_role; select * from public.crm_sales_targets;" >/tmp/crm-0154-direct.log 2>&1
DIRECT=$?
set -e
[ "$DIRECT" -ne 0 ] || fail 'service_role read the table directly'
echo 'ok: the tables are closed to every API role (forced RLS, no grants); only the functions reach them'

run -f "${ROOT}/scripts/crm-rollback-0154.sql" >/tmp/crm-0154-rollback.log 2>&1 || fail 'rollback'
LEFT=$(run -tA -c "select (to_regclass('public.crm_sales_targets') is null and to_regclass('public.crm_target_metric_choices') is null and to_regprocedure('public.crm_targets_state(text,date)') is null and to_regclass('public.crm_threshold_versions') is not null)::text;")
[ "$LEFT" = "true" ] || fail "rollback left: ${LEFT}"
echo 'ok: rollback removes the 0154 tables and functions and leaves 0153 in place'
run -f "${ROOT}/scripts/crm-apply-0154.sql" >/tmp/crm-0154-reapply.log 2>&1 || fail 're-apply'
echo 'ok: 0154 re-applies after rollback'
sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null
rm -f /tmp/crm-0154-*.log
echo 'All 0154 migration checks passed.'
