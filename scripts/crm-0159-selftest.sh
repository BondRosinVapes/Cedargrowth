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
POLICIES=$(run -tA -c "select count(*) from pg_policy where polrelid = 'public.crm_account_field'::regclass;")
run -f "${ROOT}/scripts/crm-apply-0159.sql" >/tmp/crm-0159-apply.log 2>&1 || { cat /tmp/crm-0159-apply.log; fail '0159 did not apply after 0157'; }
echo 'ok: 0159 applies after 0157'
run -f "${ROOT}/scripts/crm-apply-0159.sql" >/tmp/crm-0159-twice.log 2>&1 || { cat /tmp/crm-0159-twice.log; fail '0159 did not apply a second time'; }
echo 'ok: 0159 apply is idempotent'

ACCT=$(run -tA -c "select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'crm_accounts' and column_name in ('phone', 'website');")
if [ "$ACCT" != "0" ]; then fail '0159 added columns to crm_accounts'; fi
echo 'ok: crm_accounts did not gain phone or website columns'
AFTER=$(run -tA -c "select count(*) from pg_policy where polrelid = 'public.crm_account_field'::regclass;")
if [ "$AFTER" != "$POLICIES" ]; then fail "policy count changed from ${POLICIES} to ${AFTER}"; fi
echo 'ok: crm_account_field RLS policies are unchanged'

run <<'SQL' >/dev/null
insert into public.crm_accounts (id, brand, display_name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'cedargrowth', 'Field Store');
insert into public.crm_account_field (account_id, updated_by, store_phone, website)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'rep1@cedargrowthco.com', '(716) 555-0100 x12', 'https://field-store.example/menu');
SQL
echo 'ok: a callable phone and an https website save on crm_account_field'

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
echo 'ok: the tighter checks reject a bad phone or website'

run -f "${ROOT}/scripts/crm-rollback-0159.sql" >/tmp/crm-0159-rollback.log 2>&1 || { cat /tmp/crm-0159-rollback.log; fail '0159 rollback failed'; }
run -c "update public.crm_account_field set store_phone = 'call me', website = 'notaurl.example';" >/dev/null
echo 'ok: rollback restores the 0157 checks'
run -f "${ROOT}/scripts/crm-rollback-0159.sql" >/tmp/crm-0159-rollback2.log 2>&1 || { cat /tmp/crm-0159-rollback2.log; fail 'rollback is not repeatable'; }
echo 'ok: rollback can run again'

sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null
echo 'All 0159 self-tests passed.'
