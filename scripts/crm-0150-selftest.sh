#!/bin/sh
# Proves migration 0150 on a throwaway local database: applies 0120 through
# 0142, then 0150, exercises every function with synthetic rows, checks RLS and
# grants, then runs the rollback and re-applies. Local Postgres only. Does not
# touch a hosted project. Does not load any real file.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=crm_0150_selftest
run() { sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -q "$@"; }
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
' "${ROOT}/scripts/crm-apply-bundle.sql" > /tmp/crm-0150-bundle.sql
run --single-transaction -f /tmp/crm-0150-bundle.sql >/tmp/crm-0150-bundle.log 2>&1
run --single-transaction -f "${ROOT}/supabase/migrations/0142_market_intel_hoodie.sql" >/tmp/crm-0150-0142.log 2>&1
run -f "${ROOT}/scripts/crm-apply-0150.sql" >/tmp/crm-0150-apply.log 2>&1
echo 'ok: 0150 applies on top of 0120 through 0142'

set +e
run -f "${ROOT}/scripts/crm-apply-0150.sql" >/tmp/crm-0150-twice.log 2>&1
TWICE=$?
set -e
if [ "$TWICE" -eq 0 ] || ! grep -q 'already applied' /tmp/crm-0150-twice.log; then echo 'FAIL: 0150 applied twice'; exit 1; fi
echo 'ok: 0150 refuses to apply twice'

run -f "${ROOT}/scripts/crm-0150-behavior.sql" >/tmp/crm-0150-behavior.log 2>&1 || { cat /tmp/crm-0150-behavior.log; echo 'FAIL: behavior checks'; exit 1; }
grep -o 'NOTICE:  ok: .*' /tmp/crm-0150-behavior.log | sed 's/^NOTICE:  //'

run -f "${ROOT}/scripts/crm-rollback-0150.sql" >/tmp/crm-0150-rollback.log 2>&1
LEFT=$(run -tA -c "select count(*) from information_schema.columns where table_name = 'crm_accounts' and column_name in ('account_stage','wave','priority','next_step','follow_up_on','last_touch_by');")
T=$(run -tA -c "select count(*) from pg_class where relname in ('crm_seed_runs','crm_crossover_alerts','store_metrics');")
if [ "$LEFT" != "0" ] || [ "$T" != "0" ]; then echo "FAIL: rollback left columns ${LEFT} tables ${T}"; exit 1; fi
run -c "update public.crm_accounts set city = 'Rollback City' where license_ref = 'OCM-T-1';" >/dev/null
echo 'ok: rollback removes 0150 and the restored guard still accepts account edits'
run -f "${ROOT}/scripts/crm-apply-0150.sql" >/tmp/crm-0150-reapply.log 2>&1
echo 'ok: 0150 re-applies after rollback'
sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null
echo 'All 0150 migration checks passed.'
