#!/bin/sh
# LOCAL ONLY dry run of the six-file load path on a throwaway database:
# 0120..0142 + 0150, synthetic accounts, stage, confirm, publish. Prints counts
# only. Needs local Postgres (sudo -u postgres) and SALES_SEED_DIR.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
: "${SALES_SEED_DIR:?set SALES_SEED_DIR to the folder with the source files}"
DB=crm_sales_seed_dryrun
TMP=$(mktemp /tmp/sales-dryrun.XXXXXX.sql)
trap 'rm -f "$TMP" /tmp/crm-dryrun-bundle.sql; sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null 2>&1 || true' EXIT
run() { sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -q "$@"; }
sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists ${DB};" -c "create database ${DB};" >/dev/null
run -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if; if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if; if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if; end \$\$;" >/dev/null
run -c "create schema if not exists storage; create table if not exists storage.buckets (id text primary key, name text not null unique, public boolean not null default false, file_size_limit bigint, allowed_mime_types text[]); create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text not null references storage.buckets (id), name text not null); grant usage on schema storage to anon, authenticated, service_role;" >/dev/null
awk -v root="$ROOT" '/^\\ir / { sub(/^\\ir \.\.\//, "\\ir " root "/"); print; next } { print }' "${ROOT}/scripts/crm-apply-bundle.sql" > /tmp/crm-dryrun-bundle.sql
run --single-transaction -f /tmp/crm-dryrun-bundle.sql >/dev/null 2>&1
run --single-transaction -f "${ROOT}/supabase/migrations/0142_market_intel_hoodie.sql" >/dev/null 2>&1
run -f "${ROOT}/scripts/crm-apply-0150.sql" >/dev/null 2>&1
chmod 644 "$TMP"
node --experimental-strip-types --import "${ROOT}/scripts/crm-ts-loader.mjs" "${ROOT}/scripts/sales-seed-local-dryrun.ts" "$SALES_SEED_DIR" "$TMP" 2>/dev/null
chmod 644 "$TMP"
run -f "$TMP" 2>&1 | grep -v '^$'
