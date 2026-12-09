#!/bin/sh
# Proves 0158 on a throwaway LOCAL database only. Applies 0157 and 0158,
# checks each role, then drops one policy at a time and shows that role's
# test fails. Restores the policy before the next mutant. Drops the database.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=crm_0158_selftest
MIG="${ROOT}/supabase/migrations/0158_crm_sales_portal_field_rls.sql"
run() { sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -q "$@"; }
fail() { echo "FAIL: $1"; sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null; exit 1; }

sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists ${DB};" >/dev/null 2>&1
sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "create database ${DB};" >/dev/null
run -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if; if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if; if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if; end \$\$;" >/dev/null
run <<'SQL' >/dev/null
create schema if not exists auth;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select case when coalesce(current_setting('request.jwt.claims', true), '') = '' then '{}'::jsonb
              else current_setting('request.jwt.claims', true)::jsonb end
$$;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.jwt() to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
create table public.crm_accounts (
  id uuid primary key,
  brand text not null,
  assigned_rep text,
  display_name text not null,
  status text not null default 'prospect',
  notes text not null default '',
  created_by text not null default 'test',
  updated_by text not null default 'test'
);
create table public.crm_sales_memberships (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null,
  brand text not null,
  desk_role text not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
SQL

run -f "${ROOT}/supabase/migrations/0157_crm_sales_portal_field.sql" >/tmp/crm-0158-0157.log 2>&1 || { cat /tmp/crm-0158-0157.log; fail '0157 did not apply on the stub'; }
run -f "${ROOT}/scripts/crm-apply-0158.sql" >/tmp/crm-0158-apply.log 2>&1 || { cat /tmp/crm-0158-apply.log; fail '0158 did not apply'; }
echo 'ok: 0158 applies after 0157'
set +e
run -f "${ROOT}/scripts/crm-apply-0158.sql" >/tmp/crm-0158-twice.log 2>&1
TWICE=$?
set -e
if [ "$TWICE" -eq 0 ] || ! grep -q 'already applied' /tmp/crm-0158-twice.log; then fail '0158 applied twice'; fi
echo 'ok: 0158 refuses to apply twice'

REP1=11111111-1111-4111-8111-111111111111
REP2=22222222-2222-4222-8222-222222222222
A1=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1
A2=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2
run <<SQL >/dev/null
insert into public.crm_accounts (id, brand, assigned_rep, display_name) values
  ('${A1}', 'cedargrowth', 'rep1@cedargrowthco.com', 'Own Store'),
  ('${A2}', 'cedargrowth', 'rep2@cedargrowthco.com', 'Other Store');
insert into public.crm_sales_memberships (auth_user_id, brand, desk_role) values
  ('${REP1}', 'cedargrowth', 'salesperson'),
  ('${REP2}', 'cedargrowth', 'salesperson');
insert into public.crm_account_field (account_id, updated_by) values ('${A1}', 'rep1@cedargrowthco.com'), ('${A2}', 'rep2@cedargrowthco.com');
insert into public.crm_portal_contacts (account_id, name, created_by) values
  ('${A1}', 'Buyer One', 'rep1@cedargrowthco.com'),
  ('${A2}', 'Buyer Two', 'rep2@cedargrowthco.com'),
  (null, 'Unlinked', 'rep1@cedargrowthco.com');
insert into public.crm_sample_drops (account_id, dropped_on, given_to, lines, created_by) values
  ('${A1}', '2026-12-09', 'Buyer One', '[]', 'rep1@cedargrowthco.com'),
  ('${A2}', '2026-12-09', 'Buyer Two', '[]', 'rep2@cedargrowthco.com');
insert into public.crm_field_routes (owner_email, kind, route_on, label, start_from, radius_miles, status, stops) values
  ('rep1@cedargrowthco.com', 'day', '2026-12-09', 'r1', 'Buffalo', 40, 'planned', '[]'),
  ('rep2@cedargrowthco.com', 'day', '2026-12-09', 'r2', 'Buffalo', 40, 'planned', '[]');
insert into public.crm_office_days (owner_email, day) values
  ('rep1@cedargrowthco.com', '2026-12-09'),
  ('rep2@cedargrowthco.com', '2026-12-08');
insert into public.crm_field_activity (account_id, kind, summary, happened_on, actor) values
  ('${A1}', 'note', 'One', '2026-12-09', 'rep1@cedargrowthco.com'),
  ('${A2}', 'note', 'Two', '2026-12-09', 'rep2@cedargrowthco.com');
SQL

count_as() {
  email=$1
  sub=$2
  table=$3
  run -tA -c "set role authenticated; set request.jwt.claims to '{\"email\":\"${email}\",\"sub\":\"${sub}\"}'; select count(*) from public.${table};"
}

expect_role() {
  email=$1
  sub=$2
  field=$3
  contacts=$4
  drops=$5
  routes=$6
  office=$7
  activity=$8
  label=$9
  got="$(count_as "$email" "$sub" crm_account_field),$(count_as "$email" "$sub" crm_portal_contacts),$(count_as "$email" "$sub" crm_sample_drops),$(count_as "$email" "$sub" crm_field_routes),$(count_as "$email" "$sub" crm_office_days),$(count_as "$email" "$sub" crm_field_activity)"
  want="${field},${contacts},${drops},${routes},${office},${activity}"
  [ "$got" = "$want" ] || fail "${label}: got ${got} want ${want}"
  echo "ok: ${label}"
}

expect_role 'gary@cedargrowthco.com' '00000000-0000-4000-8000-0000000000a1' 2 3 2 2 2 2 'admin sees every field row'
expect_role 'kevin@cedargrowthco.com' '00000000-0000-4000-8000-0000000000a2' 2 3 2 2 2 2 'kevin sees every field row'
expect_role 'ops@cedargrowthco.com' '00000000-0000-4000-8000-0000000000a3' 2 3 2 2 2 2 'ops sees every field row'
expect_role 'nick@cedargrowthco.com' '00000000-0000-4000-8000-0000000000b1' 2 3 2 2 2 2 'sales manager sees every sales row and is not blocked'
expect_role 'rep1@cedargrowthco.com' "$REP1" 1 1 1 1 1 1 'salesperson sees only rows on their account'
expect_role 'rep2@cedargrowthco.com' "$REP2" 1 1 1 1 1 1 'the other salesperson sees only their account'
expect_role 'thomas@cedargrowthco.com' '00000000-0000-4000-8000-0000000000c1' 0 0 0 0 0 0 'purchasing sees nothing'
expect_role 'coord@cedargrowthco.com' '00000000-0000-4000-8000-0000000000c2' 0 0 0 0 0 0 'marketing sees nothing'
NONE=$(count_as '' '00000000-0000-4000-8000-0000000000c3' crm_account_field)
[ "$NONE" = "0" ] || fail "authenticated with no email: ${NONE}"
echo 'ok: an authenticated session with no email sees nothing'

set +e
run -c "set role anon; select count(*) from public.crm_account_field;" >/tmp/crm-0158-anon.log 2>&1
ANON=$?
set -e
[ "$ANON" -ne 0 ] || fail 'anon could read crm_account_field'
echo 'ok: anon is refused'

# One row of the other rep must not leak into rep1's field list.
OWN=$(run -tA -c "set role authenticated; set request.jwt.claims to '{\"email\":\"rep1@cedargrowthco.com\",\"sub\":\"${REP1}\"}'; select account_id::text from public.crm_account_field;")
[ "$OWN" = "$A1" ] || fail "rep1 field id: ${OWN}"
echo 'ok: salesperson row is the account assigned to them'

restore_policy() {
  name=$1
  awk -v p="$name" '
    index($0, "create policy " p " ") == 1 { grab=1 }
    grab { print }
    grab && $0 ~ /;$/ { exit }
  ' "$MIG" | run -f - >/dev/null
}

# table, policy suffix, email, sub, expected count while the policy exists
mutant() {
  table=$1
  suffix=$2
  email=$3
  sub=$4
  expect=$5
  policy="${table}_${suffix}"
  before=$(count_as "$email" "$sub" "$table")
  [ "$before" = "$expect" ] || fail "mutant setup ${policy}: ${before} != ${expect}"
  run -c "drop policy ${policy} on public.${table};" >/dev/null
  after=$(count_as "$email" "$sub" "$table")
  if [ "$after" = "$expect" ]; then
    restore_policy "$policy" || true
    fail "mutant ${policy}: dropping it still returned ${expect}"
  fi
  restore_policy "$policy"
  back=$(count_as "$email" "$sub" "$table")
  [ "$back" = "$expect" ] || fail "mutant ${policy}: restore returned ${back}"
  echo "ok: mutant ${policy} (dropped -> ${after}, restored -> ${back})"
}

mutant crm_account_field admin 'gary@cedargrowthco.com' '00000000-0000-4000-8000-0000000000a1' 2
mutant crm_account_field manager 'nick@cedargrowthco.com' '00000000-0000-4000-8000-0000000000b1' 2
mutant crm_account_field owner 'rep1@cedargrowthco.com' "$REP1" 1
mutant crm_portal_contacts admin 'gary@cedargrowthco.com' '00000000-0000-4000-8000-0000000000a1' 3
mutant crm_portal_contacts manager 'nick@cedargrowthco.com' '00000000-0000-4000-8000-0000000000b1' 3
mutant crm_portal_contacts owner 'rep1@cedargrowthco.com' "$REP1" 1
mutant crm_sample_drops admin 'kevin@cedargrowthco.com' '00000000-0000-4000-8000-0000000000a2' 2
mutant crm_sample_drops manager 'nick@cedargrowthco.com' '00000000-0000-4000-8000-0000000000b1' 2
mutant crm_sample_drops owner 'rep2@cedargrowthco.com' "$REP2" 1
mutant crm_field_routes admin 'ops@cedargrowthco.com' '00000000-0000-4000-8000-0000000000a3' 2
mutant crm_field_routes manager 'nick@cedargrowthco.com' '00000000-0000-4000-8000-0000000000b1' 2
mutant crm_field_routes owner 'rep1@cedargrowthco.com' "$REP1" 1
mutant crm_office_days admin 'gary@cedargrowthco.com' '00000000-0000-4000-8000-0000000000a1' 2
mutant crm_office_days manager 'nick@cedargrowthco.com' '00000000-0000-4000-8000-0000000000b1' 2
mutant crm_office_days owner 'rep1@cedargrowthco.com' "$REP1" 1
mutant crm_field_activity admin 'gary@cedargrowthco.com' '00000000-0000-4000-8000-0000000000a1' 2
mutant crm_field_activity manager 'nick@cedargrowthco.com' '00000000-0000-4000-8000-0000000000b1' 2
mutant crm_field_activity owner 'rep1@cedargrowthco.com' "$REP1" 1

DEFS=$(run -tA -c "select count(*) from pg_proc where proname like 'crm_portal_%' and prosecdef;")
[ "$DEFS" = "2" ] || fail "expected 2 security definer helpers, got ${DEFS}"
PATHS=$(run -tA -c "select count(*) from pg_proc where proname like 'crm_portal_%' and proconfig is not null and proconfig::text like '%search_path%';")
[ "$PATHS" = "5" ] || fail "every helper must pin search_path, got ${PATHS}"
echo 'ok: two definer helpers, all five pin search_path'

sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null
echo 'All 0158 self-tests passed.'
