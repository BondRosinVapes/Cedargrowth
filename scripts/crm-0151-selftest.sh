#!/bin/sh
# Proves migration 0151 on a throwaway local database: applies 0120 through
# 0142, then 0150, shows the 0142 self-approval gap, applies 0151, checks the
# refusal, the trigger backstop, the market state function and the grants,
# then rolls back and re-applies. Local Postgres only. No hosted project. No
# real file. Synthetic rows only.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=crm_0151_selftest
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
' "${ROOT}/scripts/crm-apply-bundle.sql" > /tmp/crm-0151-bundle.sql
run --single-transaction -f /tmp/crm-0151-bundle.sql >/tmp/crm-0151-bundle.log 2>&1
run --single-transaction -f "${ROOT}/supabase/migrations/0142_market_intel_hoodie.sql" >/tmp/crm-0151-0142.log 2>&1
run -f "${ROOT}/scripts/crm-apply-0150.sql" >/tmp/crm-0151-0150.log 2>&1
rm -f /tmp/crm-0151-bundle.sql

stage() {
  # $1 sha char, $2 uploader, $3 dollars
  SHA=$(printf "%064d" 0 | tr 0 "$1")
  run -tA -c "select public.hoodie_stage_import(jsonb_build_object(
    'sha256', '${SHA}', 'report_type', 'F1', 'geography', null, 'period_month', '2026-10-01', 'compare_month', null,
    'grain', 'month', 'file_name', 'fixture-$1.csv', 'column_signature', 'State|Category', 'uploaded_by', '$2',
    'validation_report', jsonb_build_object('errors', '[]'::jsonb, 'warnings', '[]'::jsonb),
    'rows', jsonb_build_array(jsonb_build_object('row_num', 1, 'raw', jsonb_build_object('Category','Vapes'), 'parsed', '[]'::jsonb)),
    'fact_rows', jsonb_build_array(jsonb_build_object('kind','market_sales','period_month','2026-10-01','state','NY','category','Vapes','dollars','$3')),
    'queue', '[]'::jsonb))->>'run_id';"
}

STATE0=$(run -tA -c "select to_regprocedure('public.crm_market_data_state()') is null;")
[ "$STATE0" = "t" ] || fail 'market state function existed before 0151'

A=$(stage a ops@cedargrowthco.com 20.50)
GAP=$(run -tA -c "select public.hoodie_publish_import('${A}'::uuid, 'ops@cedargrowthco.com')->>'published';")
[ "$GAP" = "true" ] || fail "expected the 0142 gap to be reproducible before 0151 (got ${GAP})"
echo 'ok: before 0151 the uploader can publish their own file (gap E2 reproduced)'

run -f "${ROOT}/scripts/crm-apply-0151.sql" >/tmp/crm-0151-apply.log 2>&1 || { cat /tmp/crm-0151-apply.log; fail '0151 did not apply'; }
echo 'ok: 0151 applies on top of 0120 through 0142 and 0150'
set +e
run -f "${ROOT}/scripts/crm-apply-0151.sql" >/tmp/crm-0151-twice.log 2>&1
TWICE=$?
set -e
if [ "$TWICE" -eq 0 ] || ! grep -q 'already applied' /tmp/crm-0151-twice.log; then fail '0151 applied twice'; fi
echo 'ok: 0151 refuses to apply twice'

B=$(stage b ops@cedargrowthco.com 30.00)
SELF=$(run -tA -c "select (r->>'published') || '|' || (r->>'reason') from (select public.hoodie_publish_import('${B}'::uuid, ' OPS@CedarGrowthCo.com ') r) x;")
case "$SELF" in false\|The\ uploader\ cannot\ approve*) ;; *) fail "self approval not refused: ${SELF}" ;; esac
BSTATUS=$(run -tA -c "select status || ',' || coalesce(approved_by, '-') from market_intel.hoodie_import_runs where id = '${B}'::uuid;")
DOLLARS=$(run -tA -c "select dollars::text from market_intel.hoodie_market_sales_month;")
[ "$BSTATUS" = "validated,-" ] && [ "$DOLLARS" = "20.50" ] || fail "refused publish changed data: ${BSTATUS} ${DOLLARS}"
echo 'ok: the uploader cannot approve their own file (case and spaces ignored) and nothing is written'

SVC=$(run -tA -c "set role service_role; select public.hoodie_publish_import('${B}'::uuid, 'gary@cedargrowthco.com')->>'published';")
[ "$SVC" = "true" ] || fail "a different approver could not publish via service_role: ${SVC}"
AFTER=$(run -tA -c "select (select dollars::text from market_intel.hoodie_market_sales_month) || ',' || (select status from market_intel.hoodie_import_runs where id = '${A}'::uuid) || ',' || (select approved_by from market_intel.hoodie_import_runs where id = '${B}'::uuid);")
[ "$AFTER" = "30.00,superseded,gary@cedargrowthco.com" ] || fail "publish by another person: ${AFTER}"
echo 'ok: a different named approver publishes through service_role, and the historical self-approved run can still be superseded'

AGAIN=$(run -tA -c "select (r->>'idempotent') || ',' || (r->>'approved_by') from (select public.hoodie_publish_import('${B}'::uuid, 'ops@cedargrowthco.com') r) x;")
[ "$AGAIN" = "true,gary@cedargrowthco.com" ] || fail "repeat publish: ${AGAIN}"
echo 'ok: a repeat publish stays idempotent and keeps the original approver'

C=$(stage c ben@cedargrowthco.com 40.00)
set +e
run -c "update market_intel.hoodie_import_runs set status = 'published', approved_by = 'Ben@cedargrowthco.com', approved_at = now() where id = '${C}'::uuid;" >/tmp/crm-0151-trigger.log 2>&1
TRIG=$?
set -e
if [ "$TRIG" -eq 0 ] || ! grep -q 'cannot approve their own' /tmp/crm-0151-trigger.log; then fail 'trigger backstop did not refuse a direct self-approval'; fi
echo 'ok: the table trigger refuses a direct self-approval as a backstop'

DENY=$(run -tA -c "select has_function_privilege('service_role','public.hoodie_publish_import_core(uuid,text)','execute')::text || ',' || has_function_privilege('anon','public.hoodie_publish_import(uuid,text)','execute')::text || ',' || has_function_privilege('anon','public.crm_market_data_state()','execute')::text || ',' || has_function_privilege('authenticated','public.crm_market_data_state()','execute')::text || ',' || has_schema_privilege('service_role','market_intel','usage')::text;")
[ "$DENY" = "false,false,false,false,false" ] || fail "grants: ${DENY}"
set +e
run -c "set role service_role; select public.hoodie_publish_import_core('${C}'::uuid, 'gary@cedargrowthco.com');" >/tmp/crm-0151-core.log 2>&1
CORE=$?
set -e
[ "$CORE" -ne 0 ] || fail 'service_role could call the core function'
echo 'ok: API roles cannot call the core, anon and authenticated cannot read the state, market_intel stays closed'

STATE=$(run -tA -c "set role service_role; select (s->>'hoodie_published_at' is not null)::text || ',' || (s->>'hoodie_staged') || ',' || coalesce(s->>'seed_published_at','null') || ',' || (s->>'seed_staged') from (select public.crm_market_data_state() s) x;")
[ "$STATE" = "true,1,null,0" ] || fail "market state: ${STATE}"
echo 'ok: crm_market_data_state returns counts and dates only (published, 1 staged, no seed runs)'

run -f "${ROOT}/scripts/crm-rollback-0151.sql" >/tmp/crm-0151-rollback.log 2>&1 || { cat /tmp/crm-0151-rollback.log; fail 'rollback'; }
RB=$(run -tA -c "select (to_regprocedure('public.hoodie_publish_import_core(uuid,text)') is null)::text || ',' || (to_regprocedure('public.crm_market_data_state()') is null)::text || ',' || has_function_privilege('service_role','public.hoodie_publish_import(uuid,text)','execute')::text || ',' || (select count(*) from pg_trigger where tgname = 'hoodie_runs_refuse_self_approval')::text;")
[ "$RB" = "true,true,true,0" ] || fail "rollback left: ${RB}"
echo 'ok: rollback restores the 0142 function and grants and removes the trigger and state function'
run -f "${ROOT}/scripts/crm-apply-0151.sql" >/tmp/crm-0151-reapply.log 2>&1 || fail 're-apply'
echo 'ok: 0151 re-applies after rollback'
sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null
rm -f /tmp/crm-0151-*.log
echo 'All 0151 migration checks passed.'
