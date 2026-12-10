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
create table auth.users (
  id uuid primary key,
  email text,
  email_confirmed_at timestamptz
);
alter table auth.users enable row level security;
alter table auth.users force row level security;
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
alter table public.crm_accounts enable row level security;
alter table public.crm_accounts force row level security;
alter table public.crm_sales_memberships enable row level security;
alter table public.crm_sales_memberships force row level security;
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
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000a1', 'gary@cedargrowthco.com', now()),
  ('00000000-0000-4000-8000-0000000000a2', 'kevin@cedargrowthco.com', now()),
  ('00000000-0000-4000-8000-0000000000a3', 'ops@cedargrowthco.com', now()),
  ('00000000-0000-4000-8000-0000000000b1', 'nick@cedargrowthco.com', now()),
  ('${REP1}', 'rep1@cedargrowthco.com', now()),
  ('${REP2}', 'rep2@cedargrowthco.com', now()),
  ('00000000-0000-4000-8000-0000000000c1', 'thomas@cedargrowthco.com', now()),
  ('00000000-0000-4000-8000-0000000000c4', 'ben@cedargrowthco.com', now()),
  ('00000000-0000-4000-8000-0000000000c2', 'coord@cedargrowthco.com', now());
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
expect_role 'thomas@cedargrowthco.com' '00000000-0000-4000-8000-0000000000c1' 2 3 2 2 2 2 'thomas is an admin and sees every field row'
expect_role 'ben@cedargrowthco.com' '00000000-0000-4000-8000-0000000000c4' 0 0 0 0 0 0 'purchasing sees nothing and has no sales rows'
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

sql_file() { cat > /tmp/crm-0158-stmt.sql; }
must_ok() {
  label=$1
  run -f /tmp/crm-0158-stmt.sql >/tmp/crm-0158-try.log 2>&1 || { cat /tmp/crm-0158-try.log; fail "$label"; }
  echo "ok: $label"
}
must_fail() {
  label=$1
  set +e
  run -f /tmp/crm-0158-stmt.sql >/tmp/crm-0158-try.log 2>&1
  code=$?
  set -e
  [ "$code" -ne 0 ] || fail "${label} succeeded"
  echo "ok: $label"
}

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}';
insert into public.crm_sample_drops (account_id, dropped_on, given_to, lines, created_by)
values ('${A1}', '2026-12-10', 'Own Drop', '[]', 'rep1@cedargrowthco.com');
SQL
must_ok 'rep inserts a sample drop attributed to themselves'

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}';
insert into public.crm_sample_drops (account_id, dropped_on, given_to, lines, created_by)
values ('${A1}', '2026-12-11', 'Forged Drop', '[]', 'gary@cedargrowthco.com');
SQL
must_fail 'rep cannot insert a sample drop attributed to someone else'

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}';
insert into public.crm_sample_drops (account_id, dropped_on, given_to, lines, created_by)
values ('${A2}', '2026-12-11', 'Other Store Drop', '[]', 'rep1@cedargrowthco.com');
SQL
must_fail 'rep cannot insert a sample drop on an account they do not own'

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}';
update public.crm_sample_drops set notes = 'changed' where given_to = 'Own Drop';
SQL
must_fail 'rep cannot update a sample drop'

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"gary@cedargrowthco.com","sub":"00000000-0000-4000-8000-0000000000a1"}';
update public.crm_sample_drops set notes = 'changed' where given_to = 'Own Drop';
SQL
must_fail 'admin cannot update a sample drop'

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}';
insert into public.crm_field_activity (account_id, kind, summary, happened_on, actor)
values ('${A1}', 'note', 'Logged', '2026-12-10', 'rep1@cedargrowthco.com');
SQL
must_ok 'rep inserts activity attributed to themselves'

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}';
insert into public.crm_field_activity (account_id, kind, summary, happened_on, actor)
values ('${A1}', 'note', 'Forged', '2026-12-10', 'nick@cedargrowthco.com');
SQL
must_fail 'rep cannot insert activity attributed to someone else'

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}';
update public.crm_field_activity set note = 'changed' where summary = 'Logged';
SQL
must_fail 'rep cannot update activity'

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}';
update public.crm_account_field
set website = 'https://own.example', updated_by = 'rep1@cedargrowthco.com'
where account_id = '${A1}';
SQL
must_ok 'rep updates their account field as themselves'

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}';
update public.crm_account_field
set updated_by = 'gary@cedargrowthco.com'
where account_id = '${A1}';
SQL
must_fail 'rep cannot set updated_by to someone else'

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}';
insert into public.crm_portal_contacts (account_id, name, created_by)
values ('${A1}', 'New Buyer', 'rep1@cedargrowthco.com');
SQL
must_ok 'rep inserts a contact attributed to themselves'

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}';
insert into public.crm_portal_contacts (account_id, name, created_by)
values ('${A1}', 'Forged Buyer', 'gary@cedargrowthco.com');
SQL
must_fail 'rep cannot insert a contact attributed to someone else'

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}';
insert into public.crm_field_routes (owner_email, kind, route_on, label, start_from, radius_miles, status, stops)
values ('nick@cedargrowthco.com', 'day', '2026-12-20', 'forged', 'Buffalo', 40, 'planned', '[]');
SQL
must_fail 'rep cannot insert a route owned by someone else'

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}';
insert into public.crm_office_days (owner_email, day)
values ('rep1@cedargrowthco.com', '2026-12-20');
SQL
must_ok 'rep inserts their own office day'

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"gary@cedargrowthco.com","sub":"00000000-0000-4000-8000-0000000000a1"}';
update public.crm_account_field
set website = 'https://admin.example', updated_by = 'gary@cedargrowthco.com'
where account_id = '${A1}';
SQL
must_ok 'admin updates an account field only when updated_by is their own email'

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"gary@cedargrowthco.com","sub":"00000000-0000-4000-8000-0000000000a1"}';
update public.crm_account_field
set updated_by = 'nick@cedargrowthco.com'
where account_id = '${A1}';
SQL
must_fail 'admin cannot attribute an account field update to someone else'

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}';
delete from public.crm_account_field where account_id = '${A1}';
SQL
must_fail 'rep still cannot delete'

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"gary@cedargrowthco.com","sub":"00000000-0000-4000-8000-0000000000a1"}';
delete from public.crm_sample_drops where given_to = 'Own Drop';
SQL
must_fail 'admin still cannot delete'

SPOOF=$(count_as 'gary@cedargrowthco.com' '00000000-0000-4000-8000-0000000000d1' crm_account_field)
[ "$SPOOF" = "0" ] || fail "forged admin email with no auth.users row: ${SPOOF}"
echo 'ok: forged admin email with no auth.users row and no membership sees nothing'

run -c "update auth.users set email_confirmed_at = null where id = '00000000-0000-4000-8000-0000000000a1';" >/dev/null
UNCONF=$(count_as 'gary@cedargrowthco.com' '00000000-0000-4000-8000-0000000000a1' crm_account_field)
[ "$UNCONF" = "0" ] || fail "unconfirmed admin: ${UNCONF}"
echo 'ok: unconfirmed admin email sees nothing'
run -c "update auth.users set email_confirmed_at = now() where id = '00000000-0000-4000-8000-0000000000a1';" >/dev/null
RECONF=$(count_as 'gary@cedargrowthco.com' '00000000-0000-4000-8000-0000000000a1' crm_account_field)
[ "$RECONF" = "2" ] || fail "confirmed admin after restore: ${RECONF}"
echo 'ok: confirming the admin email restores access'

FORGED=$(count_as 'gary@cedargrowthco.com' "$REP1" crm_account_field)
[ "$FORGED" = "0" ] || fail "salesperson membership plus a forged admin email: ${FORGED}"
echo 'ok: a membership plus a forged admin email does not become admin'

run <<SQL >/dev/null
insert into auth.users (id, email, email_confirmed_at)
values ('00000000-0000-4000-8000-0000000000d2', 'gary@evil.example', now());
SQL
LOOK=$(count_as 'gary@evil.example' '00000000-0000-4000-8000-0000000000d2' crm_account_field)
[ "$LOOK" = "0" ] || fail "lookalike email: ${LOOK}"
echo 'ok: a confirmed lookalike email sees nothing'

run <<'SQL' >/dev/null
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'portal_definer') then
    create role portal_definer nologin nosuperuser bypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'portal_blind') then
    create role portal_blind nologin nosuperuser;
  end if;
end $$;
grant usage on schema public, auth to portal_definer, portal_blind;
grant select on public.crm_accounts, public.crm_sales_memberships, auth.users to portal_definer, portal_blind;
grant execute on function auth.uid(), auth.jwt() to portal_definer, portal_blind;
grant execute on function
  public.crm_portal_email(),
  public.crm_portal_confirmed_self(),
  public.crm_portal_is_admin(),
  public.crm_portal_is_sales_manager(),
  public.crm_portal_is_salesperson(),
  public.crm_portal_owns_account(uuid)
to portal_definer, portal_blind;
SQL

FLAGS=$(run -tA -c "select rolsuper::text || ',' || rolbypassrls::text from pg_roles where rolname = 'portal_definer';")
[ "$FLAGS" = "false,true" ] || fail "portal_definer flags: ${FLAGS}"
echo 'ok: definer owner under test is not a superuser and has BYPASSRLS'

run <<'SQL' >/dev/null
alter function public.crm_portal_confirmed_self() owner to portal_definer;
alter function public.crm_portal_is_admin() owner to portal_definer;
alter function public.crm_portal_is_sales_manager() owner to portal_definer;
alter function public.crm_portal_is_salesperson() owner to portal_definer;
alter function public.crm_portal_owns_account(uuid) owner to portal_definer;
SQL
expect_role 'gary@cedargrowthco.com' '00000000-0000-4000-8000-0000000000a1' 2 4 3 2 3 3 'admin still sees every row when helpers are owned by a non-superuser'
expect_role 'rep1@cedargrowthco.com' "$REP1" 1 2 2 1 2 2 'salesperson still sees only their rows when helpers are owned by a non-superuser'

sql_file <<SQL
set role authenticated;
set request.jwt.claims to '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}';
insert into public.crm_field_activity (account_id, kind, summary, happened_on, actor)
values ('${A1}', 'call', 'Owned call', '2026-12-11', 'rep1@cedargrowthco.com');
SQL
must_ok 'rep inserts activity while the helper owner is not a superuser'

run <<'SQL' >/dev/null
alter function public.crm_portal_confirmed_self() owner to portal_blind;
alter function public.crm_portal_is_admin() owner to portal_blind;
alter function public.crm_portal_is_sales_manager() owner to portal_blind;
alter function public.crm_portal_is_salesperson() owner to portal_blind;
alter function public.crm_portal_owns_account(uuid) owner to portal_blind;
SQL
BLIND=$(count_as 'rep1@cedargrowthco.com' "$REP1" crm_account_field)
[ "$BLIND" = "0" ] || fail "owner without BYPASSRLS still returned ${BLIND}"
echo 'ok: a non-superuser owner without BYPASSRLS fails closed'
run <<'SQL' >/dev/null
alter function public.crm_portal_confirmed_self() owner to portal_definer;
alter function public.crm_portal_is_admin() owner to portal_definer;
alter function public.crm_portal_is_sales_manager() owner to portal_definer;
alter function public.crm_portal_is_salesperson() owner to portal_definer;
alter function public.crm_portal_owns_account(uuid) owner to portal_definer;
SQL
BACK=$(count_as 'rep1@cedargrowthco.com' "$REP1" crm_account_field)
[ "$BACK" = "1" ] || fail "restoring the bypass owner returned ${BACK}"
echo 'ok: restoring the BYPASSRLS owner brings the salesperson rows back'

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
mutant crm_portal_contacts admin 'gary@cedargrowthco.com' '00000000-0000-4000-8000-0000000000a1' 4
mutant crm_portal_contacts manager 'nick@cedargrowthco.com' '00000000-0000-4000-8000-0000000000b1' 4
mutant crm_portal_contacts owner 'rep1@cedargrowthco.com' "$REP1" 2
mutant crm_sample_drops admin 'kevin@cedargrowthco.com' '00000000-0000-4000-8000-0000000000a2' 3
mutant crm_sample_drops manager 'nick@cedargrowthco.com' '00000000-0000-4000-8000-0000000000b1' 3
mutant crm_sample_drops owner 'rep2@cedargrowthco.com' "$REP2" 1
mutant crm_field_routes admin 'ops@cedargrowthco.com' '00000000-0000-4000-8000-0000000000a3' 2
mutant crm_field_routes manager 'nick@cedargrowthco.com' '00000000-0000-4000-8000-0000000000b1' 2
mutant crm_field_routes owner 'rep1@cedargrowthco.com' "$REP1" 1
mutant crm_office_days admin 'gary@cedargrowthco.com' '00000000-0000-4000-8000-0000000000a1' 3
mutant crm_office_days manager 'nick@cedargrowthco.com' '00000000-0000-4000-8000-0000000000b1' 3
mutant crm_office_days owner 'rep1@cedargrowthco.com' "$REP1" 2
mutant crm_field_activity admin 'gary@cedargrowthco.com' '00000000-0000-4000-8000-0000000000a1' 4
mutant crm_field_activity manager 'nick@cedargrowthco.com' '00000000-0000-4000-8000-0000000000b1' 4
mutant crm_field_activity owner 'rep1@cedargrowthco.com' "$REP1" 3

# Drop the attribution check, show the forged write succeeds, then restore it.
check_mutant() {
  policy=$1
  table=$2
  weak=$3
  bad=$4
  label=$5
  run -c "drop policy ${policy} on public.${table};" >/dev/null
  printf '%s\n' "$weak" | run -f - >/dev/null
  sql_file <<SQL
${bad}
SQL
  set +e
  run -f /tmp/crm-0158-stmt.sql >/tmp/crm-0158-try.log 2>&1
  code=$?
  set -e
  if [ "$code" -ne 0 ]; then
    cat /tmp/crm-0158-try.log
    restore_policy "$policy" || true
    fail "with-check mutant ${policy}: forged write still failed"
  fi
  run -c "drop policy ${policy} on public.${table};" >/dev/null
  restore_policy "$policy"
  sql_file <<SQL
${bad}
SQL
  set +e
  run -f /tmp/crm-0158-stmt.sql >/tmp/crm-0158-try.log 2>&1
  code=$?
  set -e
  [ "$code" -ne 0 ] || fail "with-check mutant ${policy}: restored policy allowed the forged write"
  echo "ok: with-check mutant ${label}"
}

check_mutant crm_sample_drops_owner_insert crm_sample_drops \
  "create policy crm_sample_drops_owner_insert on public.crm_sample_drops for insert to authenticated with check (public.crm_portal_owns_account(account_id));" \
  "set role authenticated; set request.jwt.claims to '{\"email\":\"rep1@cedargrowthco.com\",\"sub\":\"${REP1}\"}'; insert into public.crm_sample_drops (account_id, dropped_on, given_to, lines, created_by) values ('${A1}', '2026-12-12', 'Check Mutant', '[]', 'gary@cedargrowthco.com');" \
  'sample drop created_by'
run -c "delete from public.crm_sample_drops where given_to = 'Check Mutant';" >/dev/null

check_mutant crm_field_activity_owner_insert crm_field_activity \
  "create policy crm_field_activity_owner_insert on public.crm_field_activity for insert to authenticated with check (public.crm_portal_owns_account(account_id));" \
  "set role authenticated; set request.jwt.claims to '{\"email\":\"rep1@cedargrowthco.com\",\"sub\":\"${REP1}\"}'; insert into public.crm_field_activity (account_id, kind, summary, happened_on, actor) values ('${A1}', 'note', 'Check Mutant', '2026-12-12', 'gary@cedargrowthco.com');" \
  'activity actor'
run -c "delete from public.crm_field_activity where summary = 'Check Mutant';" >/dev/null

check_mutant crm_account_field_owner_update crm_account_field \
  "create policy crm_account_field_owner_update on public.crm_account_field for update to authenticated using (public.crm_portal_owns_account(account_id)) with check (public.crm_portal_owns_account(account_id));" \
  "set role authenticated; set request.jwt.claims to '{\"email\":\"rep1@cedargrowthco.com\",\"sub\":\"${REP1}\"}'; update public.crm_account_field set updated_by = 'gary@cedargrowthco.com' where account_id = '${A1}';" \
  'account field updated_by'
run -c "update public.crm_account_field set updated_by = 'rep1@cedargrowthco.com' where account_id = '${A1}';" >/dev/null

check_mutant crm_portal_contacts_owner_write crm_portal_contacts \
  "create policy crm_portal_contacts_owner_write on public.crm_portal_contacts for insert to authenticated with check (public.crm_portal_owns_account(account_id));" \
  "set role authenticated; set request.jwt.claims to '{\"email\":\"rep1@cedargrowthco.com\",\"sub\":\"${REP1}\"}'; insert into public.crm_portal_contacts (account_id, name, created_by) values ('${A1}', 'Check Mutant', 'gary@cedargrowthco.com');" \
  'contact created_by'
run -c "delete from public.crm_portal_contacts where name = 'Check Mutant';" >/dev/null

check_mutant crm_field_routes_owner_write crm_field_routes \
  "create policy crm_field_routes_owner_write on public.crm_field_routes for insert to authenticated with check (public.crm_portal_is_salesperson());" \
  "set role authenticated; set request.jwt.claims to '{\"email\":\"rep1@cedargrowthco.com\",\"sub\":\"${REP1}\"}'; insert into public.crm_field_routes (owner_email, kind, route_on, label, start_from, radius_miles, status, stops) values ('gary@cedargrowthco.com', 'day', '2026-12-21', 'Check Mutant', 'Buffalo', 40, 'planned', '[]');" \
  'route owner_email'
run -c "delete from public.crm_field_routes where label = 'Check Mutant';" >/dev/null

check_mutant crm_office_days_owner_write crm_office_days \
  "create policy crm_office_days_owner_write on public.crm_office_days for insert to authenticated with check (public.crm_portal_is_salesperson());" \
  "set role authenticated; set request.jwt.claims to '{\"email\":\"rep1@cedargrowthco.com\",\"sub\":\"${REP1}\"}'; insert into public.crm_office_days (owner_email, day) values ('gary@cedargrowthco.com', '2026-12-22');" \
  'office day owner_email'
run -c "delete from public.crm_office_days where owner_email = 'gary@cedargrowthco.com' and day = '2026-12-22';" >/dev/null

check_mutant crm_sample_drops_admin_insert crm_sample_drops \
  "create policy crm_sample_drops_admin_insert on public.crm_sample_drops for insert to authenticated with check (public.crm_portal_is_admin());" \
  "set role authenticated; set request.jwt.claims to '{\"email\":\"gary@cedargrowthco.com\",\"sub\":\"00000000-0000-4000-8000-0000000000a1\"}'; insert into public.crm_sample_drops (account_id, dropped_on, given_to, lines, created_by) values ('${A1}', '2026-12-13', 'Admin Check Mutant', '[]', 'nick@cedargrowthco.com');" \
  'admin sample drop created_by'
run -c "delete from public.crm_sample_drops where given_to = 'Admin Check Mutant';" >/dev/null

DEFS=$(run -tA -c "select count(*) from pg_proc where proname like 'crm_portal_%' and prosecdef;")
[ "$DEFS" = "5" ] || fail "expected 5 security definer helpers, got ${DEFS}"
PATHS=$(run -tA -c "select count(*) from pg_proc where proname like 'crm_portal_%' and exists (select 1 from unnest(proconfig) cfg where cfg = 'search_path=\"\"');")
[ "$PATHS" = "6" ] || fail "every helper must set search_path to empty, got ${PATHS}"
echo 'ok: five definer helpers, all six pin an empty search_path'

run -f "${ROOT}/scripts/crm-rollback-0158.sql" >/tmp/crm-0158-rollback.log 2>&1 || { cat /tmp/crm-0158-rollback.log; fail '0158 rollback failed'; }
LEFT=$(run -tA -c "select count(*) from pg_proc where proname like 'crm_portal_%';")
[ "$LEFT" = "0" ] || fail "rollback left helpers: ${LEFT}"
POL=$(run -tA -c "select count(*) from pg_policy where polrelid in ('public.crm_account_field'::regclass, 'public.crm_portal_contacts'::regclass, 'public.crm_sample_drops'::regclass, 'public.crm_field_routes'::regclass, 'public.crm_office_days'::regclass, 'public.crm_field_activity'::regclass);")
[ "$POL" = "0" ] || fail "rollback left policies: ${POL}"
STILL=$(run -tA -c "select has_table_privilege('authenticated', 'public.crm_sample_drops', 'insert')::text || ',' || has_table_privilege('authenticated', 'public.crm_account_field', 'update')::text;")
[ "$STILL" = "false,false" ] || fail "rollback left grants: ${STILL}"
echo 'ok: rollback removes helpers, policies and authenticated grants'

sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null
echo 'All 0158 self-tests passed.'
