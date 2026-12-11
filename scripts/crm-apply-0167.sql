-- Apply 0167 as one transaction. Prepared only. Do not apply from CI.
-- Needs Gary's approval before any hosted apply. Loads no rows.

begin;

-- 0167: farms and producers for Purchasing routes (Gary, Dec 10 2026).
-- Apply as one transaction: psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-apply-0167.sql
-- Rollback: scripts/crm-rollback-0167.sql
-- crm_producers: active OCM licenses of four types (cultivator, processor,
-- microbusiness, processor type 3 branding) from the state's public "Current
-- OCM Licenses" list (data.ny.gov jskf-tt3q). The list has license number,
-- business name, county and region, but no street address, so address and
-- city start empty and Purchasing fills them in. Contact names from the state
-- list are not kept. One row per license, so one business can appear more
-- than once. Server only: RLS forced, only service_role is granted, no delete.

do $$
begin
  if to_regclass('public.crm_producers') is not null then
    raise exception '0167 is already applied.';
  end if;
end
$$;

create table public.crm_producers (
  id uuid primary key default gen_random_uuid(),
  brand text not null default 'cedargrowth' check (brand = 'cedargrowth'),
  license_number text not null check (char_length(license_number) between 3 and 60),
  license_type text not null check (license_type in ('cultivator', 'processor', 'microbusiness', 'processor_branding')),
  license_status text not null check (char_length(license_status) between 1 and 60),
  entity_name text not null check (char_length(entity_name) between 1 and 300),
  county text check (county is null or char_length(county) <= 80),
  region text check (region is null or char_length(region) <= 80),
  address text check (address is null or char_length(address) between 1 and 200),
  city text check (city is null or char_length(city) between 1 and 80),
  source text not null default 'ocm' check (source in ('ocm')),
  loaded_at timestamptz not null default now(),
  updated_by text check (updated_by is null or char_length(updated_by) between 3 and 320),
  updated_at timestamptz not null default now(),
  constraint crm_producers_license_unique unique (brand, license_number)
);

comment on table public.crm_producers is 'Farms and producers (active OCM cultivator, processor, microbusiness and processor type 3 branding licenses) for Purchasing routes. Address and city are filled in by Purchasing. Server only.';

create index crm_producers_county_idx on public.crm_producers (county);

alter table public.crm_producers enable row level security;
alter table public.crm_producers force row level security;

revoke all on table public.crm_producers from public, anon, authenticated, service_role;
grant select, insert, update on table public.crm_producers to service_role;

commit;
