#!/bin/sh
# Proves migration 0153 on a throwaway local database: applies 0120 through
# 0142 and 0150 to 0152, then 0153; exercises threshold versions and sign-offs,
# opportunity acknowledgements and the shared sign-in limit with synthetic
# values; checks append-only triggers, RLS and grants; checks the auto-approval
# lock from 0150 is untouched; rolls back and re-applies. Local Postgres only.
# No hosted project. No real data.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=crm_0153_selftest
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
' "${ROOT}/scripts/crm-apply-bundle.sql" > /tmp/crm-0153-bundle.sql
run --single-transaction -f /tmp/crm-0153-bundle.sql >/tmp/crm-0153-bundle.log 2>&1
rm -f /tmp/crm-0153-bundle.sql
run --single-transaction -f "${ROOT}/supabase/migrations/0142_market_intel_hoodie.sql" >/tmp/crm-0153-0142.log 2>&1
run -f "${ROOT}/scripts/crm-apply-0150.sql" >/tmp/crm-0153-0150.log 2>&1
run -f "${ROOT}/scripts/crm-apply-0151.sql" >/tmp/crm-0153-0151.log 2>&1
run -f "${ROOT}/scripts/crm-apply-0152.sql" >/tmp/crm-0153-0152.log 2>&1
run -f "${ROOT}/scripts/crm-apply-0153.sql" >/tmp/crm-0153-apply.log 2>&1 || { cat /tmp/crm-0153-apply.log; fail '0153 did not apply'; }
echo 'ok: 0153 applies on top of 0120 through 0142 and 0150 to 0152'
set +e
run -f "${ROOT}/scripts/crm-apply-0153.sql" >/tmp/crm-0153-twice.log 2>&1
TWICE=$?
set -e
if [ "$TWICE" -eq 0 ] || ! grep -q 'already applied' /tmp/crm-0153-twice.log; then fail '0153 applied twice'; fi
echo 'ok: 0153 refuses to apply twice'

svc() { run -tA -c "set role service_role; $1"; }
refused() {
  set +e
  run -c "set role service_role; $1" >/tmp/crm-0153-bad.log 2>&1
  RC=$?
  set -e
  [ "$RC" -ne 0 ] || fail "accepted: $2"
}
CUTS='{"rosinTopK":100,"rosinStrongK":40,"rosinMedianK":16,"vapeGapMinK":919,"rosinGapMaxK":16}'
EMPTY=$(svc "select (s->'current' is null or s->>'current' is null)::text || ',' || jsonb_array_length(s->'decisions') from (select public.crm_threshold_state() s) x;")
[ "$EMPTY" = "true,0" ] || fail "empty state: ${EMPTY}"
V1=$(svc "select public.crm_threshold_propose('${CUTS}'::jsonb, 'Built-in proposal', 'Nick@CedarGrowthCo.com');")
[ "$V1" = "1" ] || fail "first version: ${V1}"
svc "select public.crm_threshold_decide(1, 'approve', '', 'nick@cedargrowthco.com');" >/dev/null
svc "select public.crm_threshold_decide(1, 'changes_needed', 'Lower the top cut', 'gary@cedargrowthco.com');" >/dev/null
svc "select public.crm_threshold_decide(1, 'approve', '', 'gary@cedargrowthco.com');" >/dev/null
ST=$(svc "select (s->'current'->>'version') || ',' || (s->'current'->>'created_by') || ',' || jsonb_array_length(s->'decisions') || ',' || (s->'decisions'->0->>'approver') || ',' || (s->'decisions'->0->>'decision') from (select public.crm_threshold_state() s) x;")
[ "$ST" = "1,nick@cedargrowthco.com,3,gary@cedargrowthco.com,approve" ] || fail "state after decisions: ${ST}"
echo 'ok: a version records who proposed it; Nick and Gary decisions are stored with who, when and version, newest first'

V2=$(svc "select public.crm_threshold_propose('{\"rosinTopK\":90,\"rosinStrongK\":40,\"rosinMedianK\":16,\"vapeGapMinK\":919,\"rosinGapMaxK\":16}'::jsonb, '', 'gary@cedargrowthco.com');")
[ "$V2" = "2" ] || fail "second version: ${V2}"
RESET=$(svc "select (s->'current'->>'version') || ',' || jsonb_array_length(s->'decisions') || ',' || (s->'versions')::text from (select public.crm_threshold_state() s) x;")
[ "$RESET" = "2,0,2" ] || fail "reset: ${RESET}"
echo 'ok: editing the thresholds writes version 2 and the current version starts with no approvals'
refused "select public.crm_threshold_decide(1, 'approve', '', 'nick@cedargrowthco.com');" 'a decision on an old version'
grep -q 'have changed' /tmp/crm-0153-bad.log || fail 'old version refusal text'
refused "select public.crm_threshold_decide(2, 'approve', '', 'kevin@cedargrowthco.com');" 'a decision by someone other than Nick or Gary'
refused "select public.crm_threshold_decide(2, 'maybe', '', 'gary@cedargrowthco.com');" 'an unknown decision'
refused "select public.crm_threshold_propose('{\"rosinTopK\":\"100\",\"rosinStrongK\":40,\"rosinMedianK\":16,\"vapeGapMinK\":919,\"rosinGapMaxK\":16}'::jsonb, '', 'gary@cedargrowthco.com');" 'a text cut point'
refused "select public.crm_threshold_propose('{\"rosinTopK\":100,\"rosinStrongK\":40,\"rosinMedianK\":16,\"vapeGapMinK\":919,\"rosinGapMaxK\":16,\"autoApprove\":true}'::jsonb, '', 'gary@cedargrowthco.com');" 'an extra key'
refused "select public.crm_threshold_propose('{\"rosinTopK\":100}'::jsonb, '', 'gary@cedargrowthco.com');" 'missing cut points'
refused "select public.crm_threshold_propose('${CUTS}'::jsonb, '', 'Sales desk');" 'an unnamed proposer'
echo 'ok: decisions on an old version, by anyone but Nick or Gary, or with unknown values are refused; malformed cut points are refused'
refused "update public.crm_threshold_versions set cuts = cuts where version = 1;" 'updating a version' 
run -c "update public.crm_threshold_signoffs set decision = 'approve';" >/tmp/crm-0153-bad.log 2>&1 && fail 'owner updated a sign-off'
run -c "delete from public.crm_threshold_versions;" >/tmp/crm-0153-bad.log 2>&1 && fail 'owner deleted a version'
echo 'ok: versions and sign-offs are append only, even for the table owner'

LOCK=$(run -tA -c "select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.crm_priority_settings'::regclass and pg_get_constraintdef(oid) like '%auto_approval_enabled%';")
case "$LOCK" in *"auto_approval_enabled = false"*) ;; *) fail "auto-approval lock: ${LOCK}" ;; esac
set +e
run -c "insert into public.crm_priority_settings (brand, auto_approval_enabled, updated_by) values ('cedargrowth', true, 'gary@cedargrowthco.com');" >/tmp/crm-0153-bad.log 2>&1
RC=$?
set -e
[ "$RC" -ne 0 ] || fail 'auto-approval was turned on'
echo 'ok: the 0150 auto-approval lock is untouched and still refuses true'

svc "select public.crm_opportunity_ack('opp:top_rosin_unworked:OCM-TEST-01:2026-10', 'Gary@CedarGrowthCo.com');" >/dev/null
svc "select public.crm_opportunity_ack('opp:top_rosin_unworked:OCM-TEST-01:2026-10', 'nick@cedargrowthco.com');" >/dev/null
ACK=$(svc "select jsonb_array_length(a) || ',' || (a->0->>'acked_by') from (select public.crm_opportunity_acks_for(array['opp:top_rosin_unworked:OCM-TEST-01:2026-10','opp:vape_gap:OCM-TEST-02:2026-10']) a) x;")
[ "$ACK" = "1,gary@cedargrowthco.com" ] || fail "acks: ${ACK}"
refused "select public.crm_opportunity_ack('free text', 'gary@cedargrowthco.com');" 'a malformed alert key'
echo 'ok: an opportunity acknowledgement keeps the first person and time; malformed keys are refused'
INTEL=$(run -tA -c "select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relname = 'crm_intel_alerts' and t.tgname like '%0153%';")
[ "$INTEL" = "0" ] || fail 'crm_intel_alerts touched'

B=$(printf 'a%.0s' $(seq 1 64))
R=$(svc "select string_agg(public.crm_signin_rate_hit('${B}', 600, 3)::text, ',' order by g) from generate_series(1,5) g;")
[ "$R" = "true,true,true,false,false" ] || fail "rate: ${R}"
N=$(run -tA -c "select count(*) from public.crm_signin_attempts;")
[ "$N" = "3" ] || fail "refused attempts were recorded: ${N}"
OTHER=$(svc "select public.crm_signin_rate_hit('$(printf 'b%.0s' $(seq 1 64))', 600, 3)::text;")
[ "$OTHER" = "true" ] || fail 'other key limited'
run -c "update public.crm_signin_attempts set attempted_at = now() - interval '11 minutes' where bucket = '${B}';" >/dev/null
AGAIN=$(svc "select public.crm_signin_rate_hit('${B}', 600, 3)::text;")
[ "$AGAIN" = "true" ] || fail 'window did not expire'
run -c "update public.crm_signin_attempts set attempted_at = now() - interval '2 days' where bucket = '${B}';" >/dev/null
svc "select public.crm_signin_rate_hit('$(printf 'c%.0s' $(seq 1 64))', 600, 3);" >/dev/null
OLDN=$(run -tA -c "select count(*) from public.crm_signin_attempts where attempted_at < now() - interval '1 day';")
[ "$OLDN" = "0" ] || fail 'old attempts not pruned'
refused "select public.crm_signin_rate_hit('203.0.113.9', 600, 3);" 'a raw address as key'
refused "select public.crm_signin_rate_hit('${B}', 0, 3);" 'a zero window'
echo 'ok: the sign-in limit is shared per hashed key, refused attempts are not counted, the window expires, old rows are pruned, raw addresses are refused'

GR=$(run -tA -c "select has_table_privilege('service_role','public.crm_threshold_versions','select')::text || ',' || has_table_privilege('authenticated','public.crm_signin_attempts','insert')::text || ',' || has_function_privilege('anon','public.crm_threshold_state()','execute')::text || ',' || has_function_privilege('authenticated','public.crm_signin_rate_hit(text,integer,integer)','execute')::text || ',' || has_function_privilege('service_role','public.crm_threshold_decide(integer,text,text,text)','execute')::text || ',' || (select bool_and(relforcerowsecurity) from pg_class where relname in ('crm_threshold_versions','crm_threshold_signoffs','crm_opportunity_acks','crm_signin_attempts'))::text;")
[ "$GR" = "false,false,false,false,true,true" ] || fail "grants: ${GR}"
set +e
run -c "set role service_role; select * from public.crm_threshold_signoffs;" >/tmp/crm-0153-direct.log 2>&1
DIRECT=$?
set -e
[ "$DIRECT" -ne 0 ] || fail 'service_role read a table directly'
echo 'ok: the tables are closed to every API role (forced RLS, no grants); only the functions reach them'

run -f "${ROOT}/scripts/crm-rollback-0153.sql" >/tmp/crm-0153-rollback.log 2>&1 || fail 'rollback'
LEFT=$(run -tA -c "select (to_regclass('public.crm_threshold_versions') is null and to_regclass('public.crm_signin_attempts') is null and to_regprocedure('public.crm_threshold_state()') is null and to_regclass('public.crm_priority_settings') is not null)::text;")
[ "$LEFT" = "true" ] || fail "rollback left: ${LEFT}"
echo 'ok: rollback removes the 0153 tables and functions and leaves 0150 in place'
run -f "${ROOT}/scripts/crm-apply-0153.sql" >/tmp/crm-0153-reapply.log 2>&1 || fail 're-apply'
echo 'ok: 0153 re-applies after rollback'
sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null
rm -f /tmp/crm-0153-*.log
echo 'All 0153 migration checks passed.'
