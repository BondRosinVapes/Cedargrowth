#!/bin/sh
# Proves migration 0152 on a throwaway local database: applies 0120 through
# 0142, 0150 and 0151, then 0152; exercises the purchasing functions with
# synthetic rows, checks the table checks, RLS and grants, rolls back and
# re-applies. Local Postgres only. No hosted project. No real data.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=crm_0152_selftest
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
' "${ROOT}/scripts/crm-apply-bundle.sql" > /tmp/crm-0152-bundle.sql
run --single-transaction -f /tmp/crm-0152-bundle.sql >/tmp/crm-0152-bundle.log 2>&1
rm -f /tmp/crm-0152-bundle.sql
run --single-transaction -f "${ROOT}/supabase/migrations/0142_market_intel_hoodie.sql" >/tmp/crm-0152-0142.log 2>&1
run -f "${ROOT}/scripts/crm-apply-0150.sql" >/tmp/crm-0152-0150.log 2>&1
run -f "${ROOT}/scripts/crm-apply-0151.sql" >/tmp/crm-0152-0151.log 2>&1
run -f "${ROOT}/scripts/crm-apply-0152.sql" >/tmp/crm-0152-apply.log 2>&1 || { cat /tmp/crm-0152-apply.log; fail '0152 did not apply'; }
echo 'ok: 0152 applies on top of 0120 through 0142, 0150 and 0151'
set +e
run -f "${ROOT}/scripts/crm-apply-0152.sql" >/tmp/crm-0152-twice.log 2>&1
TWICE=$?
set -e
if [ "$TWICE" -eq 0 ] || ! grep -q 'already applied' /tmp/crm-0152-twice.log; then fail '0152 applied twice'; fi
echo 'ok: 0152 refuses to apply twice'

svc() { run -tA -c "set role service_role; $1"; }
ID=$(svc "select public.crm_purchasing_create('{\"category\":\"cured_trim\",\"supplier_name\":\" Test Farm \",\"quantity\":\"25.5\",\"quantity_unit\":\"lb\",\"quoted_price_cents\":\"12500\",\"price_basis\":\"per_lb\",\"notes\":\"First call\"}'::jsonb, 'Thomas@CedarGrowthCo.com')->>'id';")
[ -n "$ID" ] || fail 'create returned no id'
ROW=$(svc "select (r->>'supplier_name') || ',' || (r->>'status') || ',' || (r->>'quantity') || ',' || (r->>'quoted_price_cents') || ',' || (r->>'created_by') from (select public.crm_purchasing_get('${ID}'::uuid) r) x;")
[ "$ROW" = "Test Farm,new,25.500,12500,thomas@cedargrowthco.com" ] || fail "create/get: ${ROW}"
echo 'ok: service_role creates and reads an inquiry through the functions (trimmed name, default status new, actor lower-cased)'

UPD=$(svc "select (r->>'status') || ',' || coalesce(r->>'quantity','null') || ',' || (r->>'notes') || ',' || (r->>'updated_by') from (select public.crm_purchasing_update('${ID}'::uuid, '{\"status\":\"quoted\",\"quantity\":null,\"quantity_unit\":null}'::jsonb, 'ben@cedargrowthco.com') r) x;")
[ "$UPD" = "quoted,null,First call,ben@cedargrowthco.com" ] || fail "update: ${UPD}"
echo 'ok: update changes only the keys sent, clears a field sent as null, and records who changed it'

MISSING=$(svc "select coalesce(public.crm_purchasing_update(gen_random_uuid(), '{\"status\":\"closed\"}'::jsonb, 'ben@cedargrowthco.com')::text, 'null');")
[ "$MISSING" = "null" ] || fail "update of a missing row: ${MISSING}"
echo 'ok: updating an unknown id returns nothing'

LIST=$(svc "select jsonb_array_length(public.crm_purchasing_list());")
[ "$LIST" = "1" ] || fail "list: ${LIST}"
echo 'ok: list returns the rows'

bad() {
  set +e
  run -c "set role service_role; select public.crm_purchasing_create('$1'::jsonb, '$2');" >/tmp/crm-0152-bad.log 2>&1
  RC=$?
  set -e
  [ "$RC" -ne 0 ] || fail "accepted: $3"
}
bad '{"category":"orders","supplier_name":"X"}' 'ben@cedargrowthco.com' 'an unknown category'
bad '{"category":"other","supplier_name":"X"}' 'ben@cedargrowthco.com' 'other without a description'
bad '{"category":"hash","supplier_name":"X","category_other":"y"}' 'ben@cedargrowthco.com' 'a description on a listed category'
bad '{"category":"hash","supplier_name":"X","quantity":"5"}' 'ben@cedargrowthco.com' 'a quantity without a unit'
bad '{"category":"hash","supplier_name":"X","quoted_price_cents":"100"}' 'ben@cedargrowthco.com' 'a price without a basis'
bad '{"category":"hash","supplier_name":"X","quoted_price_cents":"-1","price_basis":"total"}' 'ben@cedargrowthco.com' 'a negative price'
bad '{"category":"hash","supplier_name":"  "}' 'ben@cedargrowthco.com' 'a blank supplier'
bad '{"category":"hash","supplier_name":"X","status":"ordered"}' 'ben@cedargrowthco.com' 'an order status'
bad '{"category":"hash","supplier_name":"X"}' 'Purchasing desk' 'an unnamed actor'
OTHER=$(svc "select public.crm_purchasing_create('{\"category\":\"other\",\"category_other\":\"Packaging\",\"supplier_name\":\"Y\"}'::jsonb, 'gary@cedargrowthco.com')->>'category_other';")
[ "$OTHER" = "Packaging" ] || fail "other: ${OTHER}"
echo 'ok: the table refuses unknown categories, order statuses, unpaired quantity or price, blank suppliers and unnamed actors; other needs a description'

GR=$(run -tA -c "select has_table_privilege('service_role','public.crm_purchasing_inquiries','select')::text || ',' || has_table_privilege('authenticated','public.crm_purchasing_inquiries','select')::text || ',' || has_function_privilege('anon','public.crm_purchasing_list()','execute')::text || ',' || has_function_privilege('authenticated','public.crm_purchasing_create(jsonb,text)','execute')::text || ',' || (select relforcerowsecurity from pg_class where relname = 'crm_purchasing_inquiries')::text;")
[ "$GR" = "false,false,false,false,true" ] || fail "grants: ${GR}"
set +e
run -c "set role service_role; select * from public.crm_purchasing_inquiries;" >/tmp/crm-0152-direct.log 2>&1
DIRECT=$?
set -e
[ "$DIRECT" -ne 0 ] || fail 'service_role read the table directly'
echo 'ok: the table is closed to every API role (forced RLS, no grants); only the functions reach it'

run -f "${ROOT}/scripts/crm-rollback-0152.sql" >/tmp/crm-0152-rollback.log 2>&1 || fail 'rollback'
LEFT=$(run -tA -c "select (to_regclass('public.crm_purchasing_inquiries') is null)::text || ',' || (to_regprocedure('public.crm_purchasing_list()') is null)::text;")
[ "$LEFT" = "true,true" ] || fail "rollback left: ${LEFT}"
echo 'ok: rollback removes the table and functions'
run -f "${ROOT}/scripts/crm-apply-0152.sql" >/tmp/crm-0152-reapply.log 2>&1 || fail 're-apply'
echo 'ok: 0152 re-applies after rollback'
sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null
rm -f /tmp/crm-0152-*.log
echo 'All 0152 migration checks passed.'
