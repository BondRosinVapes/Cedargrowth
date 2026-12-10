#!/bin/sh
# Proves 0159 on a throwaway LOCAL database. Applies 0157 first, never 0158.
# Drops the database when it finishes.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=crm_0159_selftest
fail() { echo "FAIL: $1"; sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null; exit 1; }
run() { sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -q "$@"; }

sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists ${DB};" >/dev/null 2>&1
sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "create database ${DB};" >/dev/null
run -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if; if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if; if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if; end \$\$;" >/dev/null

set +e
run -f "${ROOT}/scripts/crm-apply-0159.sql" >/tmp/crm-0159-early.log 2>&1
EARLY=$?
set -e
if [ "$EARLY" -eq 0 ] || ! grep -q 'needs crm_account_field' /tmp/crm-0159-early.log; then fail '0159 applied without 0157'; fi
echo 'ok: 0159 refuses to run before 0157'

run <<'SQL' >/dev/null
create table public.crm_accounts (
  id uuid primary key,
  brand text not null,
  display_name text not null
);
SQL
run -f "${ROOT}/supabase/migrations/0157_crm_sales_portal_field.sql" >/tmp/crm-0159-0157.log 2>&1 || { cat /tmp/crm-0159-0157.log; fail '0157 did not apply'; }
# 40 digits: legal under 0157, rejected by a validated 0159 phone check.
# 250 character https website: legal under 0159, rejected by a validated 0157
# website check, so the test drops that check only long enough to place the row.
LONG_PHONE=$(python3 -c 'print("1"*40)')
LONG_SITE=$(python3 -c 'print("https://" + ("a"*242))')
run -c "alter table public.crm_account_field drop constraint crm_account_field_website_check;" >/dev/null
run <<SQL >/dev/null
insert into public.crm_accounts (id, brand, display_name) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'cedargrowth', 'Legacy Store'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'cedargrowth', 'Later Store');
insert into public.crm_account_field (account_id, updated_by, store_phone, website)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'rep1@cedargrowthco.com', '${LONG_PHONE}', '${LONG_SITE}');
SQL
POLICIES=$(run -tA -c "select count(*) from pg_policy where polrelid = 'public.crm_account_field'::regclass;")
run -f "${ROOT}/scripts/crm-apply-0159.sql" >/tmp/crm-0159-apply.log 2>&1 || { cat /tmp/crm-0159-apply.log; fail '0159 did not apply over the legacy rows'; }
echo 'ok: 0159 applies with a 40 character phone and a 250 character website present'
run -f "${ROOT}/scripts/crm-apply-0159.sql" >/tmp/crm-0159-twice.log 2>&1 || { cat /tmp/crm-0159-twice.log; fail '0159 did not apply a second time'; }
echo 'ok: 0159 apply is idempotent'
VALIDATED=$(run -tA -c "select count(*) from pg_constraint where conrelid = 'public.crm_account_field'::regclass and conname in ('crm_account_field_store_phone_check', 'crm_account_field_website_check') and convalidated;")
if [ "$VALIDATED" != "0" ]; then fail "0159 checks were validated (${VALIDATED})"; fi
echo 'ok: 0159 checks are not valid yet'
LEGACY=$(run -tA -c "select count(*) from public.crm_account_field where char_length(store_phone) > 32 or (website is not null and website !~* '^https?://');")
if [ "$LEGACY" != "1" ]; then fail "pre-check would miss the legacy row (${LEGACY})"; fi
echo 'ok: the optional pre-check would list the legacy row'

ACCT=$(run -tA -c "select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'crm_accounts' and column_name in ('phone', 'website');")
if [ "$ACCT" != "0" ]; then fail '0159 added columns to crm_accounts'; fi
echo 'ok: crm_accounts did not gain phone or website columns'
AFTER=$(run -tA -c "select count(*) from pg_policy where polrelid = 'public.crm_account_field'::regclass;")
if [ "$AFTER" != "$POLICIES" ]; then fail "policy count changed from ${POLICIES} to ${AFTER}"; fi
echo 'ok: crm_account_field RLS policies are unchanged'

run -c "insert into public.crm_account_field (account_id, updated_by, store_phone, website) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'rep1@cedargrowthco.com', '(716) 555-0100 x12', 'https://field-store.example/menu');" >/dev/null
echo 'ok: a new callable phone and an https website still save'

set +e
run -c "update public.crm_account_field set store_phone = 'call me';" >/tmp/crm-0159-bad-phone.log 2>&1
BADPHONE=$?
run -c "update public.crm_account_field set store_phone = '123456789012345678901234567890123';" >/tmp/crm-0159-long-phone.log 2>&1
LONGPHONE=$?
run -c "update public.crm_account_field set website = 'javascript:alert(1)';" >/tmp/crm-0159-bad-site.log 2>&1
BADSITE=$?
run -c "update public.crm_account_field set website = 'notaurl.example';" >/tmp/crm-0159-plain-site.log 2>&1
PLAINSITE=$?
set -e
if [ "$BADPHONE" -eq 0 ] || [ "$LONGPHONE" -eq 0 ] || [ "$BADSITE" -eq 0 ] || [ "$PLAINSITE" -eq 0 ]; then fail 'a bad phone or website was accepted'; fi
echo 'ok: new inserts are still rejected after 0159'

run -f "${ROOT}/scripts/crm-rollback-0159.sql" >/tmp/crm-0159-rollback.log 2>&1 || { cat /tmp/crm-0159-rollback.log; fail '0159 rollback failed with legacy rows present'; }
KEPT=$(run -tA -c "select (select count(*) from public.crm_account_field where char_length(store_phone) = 40) + (select count(*) from public.crm_account_field where char_length(website) = 250);")
if [ "$KEPT" != "2" ]; then fail "rollback removed or rewrote legacy rows (${KEPT})"; fi
echo 'ok: rollback succeeds with a 40 character phone and a 250 character website still present'
run -c "insert into public.crm_accounts (id, brand, display_name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'cedargrowth', 'After Rollback'); insert into public.crm_account_field (account_id, updated_by, store_phone, website) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'rep1@cedargrowthco.com', 'call me', 'notaurl.example');" >/dev/null
echo 'ok: rollback restores the 0157 checks for new rows'
set +e
run -c "insert into public.crm_accounts (id, brand, display_name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', 'cedargrowth', 'Too Long Site'); insert into public.crm_account_field (account_id, updated_by, website) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', 'rep1@cedargrowthco.com', '${LONG_SITE}');" >/tmp/crm-0159-rollback-long-site.log 2>&1
ROLLLONG=$?
set -e
if [ "$ROLLLONG" -eq 0 ]; then fail 'a 250 character website was accepted after rollback'; fi
echo 'ok: a 201 to 500 character website is rejected again after rollback'
run -f "${ROOT}/scripts/crm-rollback-0159.sql" >/tmp/crm-0159-rollback2.log 2>&1 || { cat /tmp/crm-0159-rollback2.log; fail 'rollback is not repeatable'; }
echo 'ok: rollback can run again'

sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null
echo 'All 0159 self-tests passed.'
