#!/bin/sh
# Proves 0161 on a throwaway LOCAL database: applies 0120 through 0142, 0150,
# then 0161. Checks that pre-rolls attach only to a staged store_sales run,
# stay unreadable until a non-uploader confirms provenance and publishes, that
# the market series reads from the published run only, then rolls back and
# re-applies. Local Postgres only. Does not touch a hosted project.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=crm_0161_selftest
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
' "${ROOT}/scripts/crm-apply-bundle.sql" > /tmp/crm-0161-bundle.sql
run --single-transaction -f /tmp/crm-0161-bundle.sql >/tmp/crm-0161-bundle.log 2>&1 || { cat /tmp/crm-0161-bundle.log; fail 'base bundle did not apply'; }
run --single-transaction -f "${ROOT}/supabase/migrations/0142_market_intel_hoodie.sql" >/tmp/crm-0161-0142.log 2>&1 || fail '0142 did not apply'
run -f "${ROOT}/scripts/crm-apply-0150.sql" >/tmp/crm-0161-0150.log 2>&1 || fail '0150 did not apply'
run -f "${ROOT}/scripts/crm-apply-0161.sql" >/tmp/crm-0161-apply.log 2>&1 || { cat /tmp/crm-0161-apply.log; fail '0161 did not apply'; }
echo 'ok: 0161 applies on top of 0150'

set +e
run -f "${ROOT}/scripts/crm-apply-0161.sql" >/tmp/crm-0161-twice.log 2>&1
TWICE=$?
set -e
if [ "$TWICE" -eq 0 ] || ! grep -q 'already applied' /tmp/crm-0161-twice.log; then fail '0161 applied twice'; fi
echo 'ok: 0161 refuses to apply twice'

run <<'SQL' >/tmp/crm-0161-behavior.log 2>&1 || { cat /tmp/crm-0161-behavior.log; fail 'behavior checks'; }
do $$
declare
  v_run uuid;
  other uuid;
  n integer;
  m jsonb;
begin
  v_run := public.crm_seed_stage('store_sales', 'test_source', 'unconfirmed', repeat('e', 64), 'sales.json', 'uploader@example.test',
    '{"market":{"months":["Nov 2025","Dec 2025"],"monthly":{"rosin":{"all":[10,12]},"vape":{"all":[100,110]}},"brands":{"all":[{"b":"TEST BRAND","t":22,"o":12,"l3":22,"p3":0,"n":3}]},"prerollBrands":["TEST PR"],"prerollKief":["TEST KIEF"]}}'::jsonb,
    '[{"license":"OCM-T-1","name":"TEST ONLY Store One","periodEndMonth":"2026-10-01","lookbackMonths":12,"storesInState":740,"totalLookbackK":100,"totalRank":5,"vapeLookbackK":40,"vapeRank":7,"vapeLastMonthK":4,"vapeLast3K":12,"vapePrior3K":10,"vapeSharePct":40,"rosinLookbackK":50,"rosinRank":3,"rosinLastMonthK":5,"rosinLast3K":15,"rosinPrior3K":9,"topBrands":[["TEST BRAND",22]]}]'::jsonb);
  n := public.crm_seed_attach_prerolls(v_run, '2026-12-07', '[{"license":"ocm-t-1","skus":4,"brands":[["TEST PR",3],["TEST KIEF",1]]},{"license":"","skus":2}]'::jsonb, 'uploader@example.test');
  if n <> 1 then raise exception 'attach count %', n; end if;
  n := public.crm_seed_attach_prerolls(v_run, '2026-12-07', '[{"license":"OCM-T-1","skus":5,"brands":[["TEST PR",5]]}]'::jsonb, 'uploader@example.test');
  if n <> 1 or (select skus from market_intel.store_prerolls p where p.run_id = v_run and license = 'OCM-T-1') <> 5 then raise exception 're-attach did not replace'; end if;
  select count(*) into n from public.crm_store_prerolls_latest();
  if n <> 0 then raise exception 'staged pre-rolls are readable'; end if;
  if public.crm_store_market_latest() <> '{}'::jsonb then raise exception 'staged market series is readable'; end if;
  raise notice 'ok: pre-rolls and market stay unreadable while the run is staged';
  other := public.crm_seed_stage('target_list', 'test_source', 'unconfirmed', repeat('f', 64), 't.json', 'u@example.test', '{}'::jsonb, '[]'::jsonb);
  begin
    perform public.crm_seed_attach_prerolls(other, '2026-12-07', '[]'::jsonb, 'u@example.test');
    raise exception 'attached to a non-sales run';
  exception when raise_exception then
    if sqlerrm not like '%store_sales run only%' then raise; end if;
  end;
  if not public.crm_seed_confirm_provenance(v_run, 'hoodie_mcp', 'approver@example.test') then raise exception 'confirm failed'; end if;
  perform public.crm_seed_publish(v_run, 'approver@example.test');
  select count(*) into n from public.crm_store_prerolls_latest() where license = 'OCM-T-1' and skus = 5;
  if n <> 1 then raise exception 'published pre-rolls not readable'; end if;
  m := public.crm_store_market_latest();
  if m -> 'market' -> 'brands' -> 'all' -> 0 ->> 'b' <> 'TEST BRAND' then raise exception 'market series not readable: %', m; end if;
  raise notice 'ok: after a non-uploader publishes, pre-rolls and the market series are readable';
  begin
    perform public.crm_seed_attach_prerolls(v_run, '2026-12-07', '[]'::jsonb, 'uploader@example.test');
    raise exception 'attached to a published run';
  exception when raise_exception then
    if sqlerrm not like '%staged run only%' then raise; end if;
  end;
  raise notice 'ok: a published run cannot be changed';
end $$;
SQL
grep -o 'ok: [^"]*' /tmp/crm-0161-behavior.log | sed 's/^/  /' || true
echo 'ok: 0161 behavior checks passed'

GRANTS=$(run -t -A -c "select count(*) from information_schema.role_table_grants where table_schema = 'market_intel' and table_name = 'store_prerolls' and grantee in ('anon', 'authenticated', 'service_role');")
[ "$GRANTS" = "0" ] || fail 'store_prerolls has table grants'
EXEC=$(run -t -A -c "select has_function_privilege('anon', 'public.crm_store_prerolls_latest()', 'execute') or has_function_privilege('authenticated', 'public.crm_store_market_latest()', 'execute');")
[ "$EXEC" = "f" ] || fail 'anon or authenticated can run the 0161 functions'
echo 'ok: no table grants; functions run for service_role only'

run -f "${ROOT}/scripts/crm-rollback-0161.sql" >/tmp/crm-0161-rollback.log 2>&1 || fail 'rollback failed'
LEFT=$(run -t -A -c "select (to_regclass('market_intel.store_prerolls') is null) and (to_regprocedure('public.crm_store_market_latest()') is null);")
[ "$LEFT" = "t" ] || fail 'rollback left objects behind'
STILL=$(run -t -A -c "select count(*) from public.crm_store_metrics_latest();")
[ "$STILL" = "1" ] || fail 'rollback touched store_metrics'
run -f "${ROOT}/scripts/crm-apply-0161.sql" >/tmp/crm-0161-reapply.log 2>&1 || fail 're-apply failed'
echo 'ok: rollback drops only 0161 objects, store metrics stay, and 0161 re-applies'
sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null
echo 'crm 0161 selftest passed'
