-- Sales portal field data: account profile, contacts that may be unlinked,
-- sample drops, routes, office days and logged activity.
-- Prepared only. Do not apply from CI. Apply by hand as one transaction:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-apply-0157.sql
-- Rollback: scripts/crm-rollback-0157.sql
-- No seed rows. No Bond objects. Service role only. RLS on, no anon access.

do $$
begin
  if to_regclass('public.crm_accounts') is null then
    raise exception '0157 needs crm_accounts.';
  end if;
  if to_regclass('public.crm_account_field') is not null then
    raise exception '0157 is already applied.';
  end if;
end $$;

create table public.crm_account_field (
  account_id uuid primary key references public.crm_accounts (id),
  brand text not null default 'cedargrowth' check (brand = 'cedargrowth'),
  website text check (website is null or char_length(website) <= 200),
  opening_package text check (opening_package is null or opening_package in ('none', 'focused', 'assortment', 'full')),
  buyer_name text check (buyer_name is null or char_length(buyer_name) <= 160),
  store_phone text check (store_phone is null or char_length(store_phone) <= 40),
  store_email text check (store_email is null or char_length(store_email) <= 200),
  license_name text check (license_name is null or char_length(license_name) <= 200),
  is_chain boolean not null default false,
  updated_by text not null check (char_length(updated_by) between 3 and 320),
  updated_at timestamptz not null default now()
);
comment on table public.crm_account_field is 'Sales portal profile for an existing account. Not seeded. Does not create accounts.';

create table public.crm_portal_contacts (
  id uuid primary key default gen_random_uuid(),
  brand text not null default 'cedargrowth' check (brand = 'cedargrowth'),
  account_id uuid references public.crm_accounts (id),
  name text not null check (char_length(name) between 1 and 160),
  title text check (title is null or char_length(title) <= 120),
  email text check (email is null or char_length(email) <= 200),
  phone text check (phone is null or char_length(phone) <= 40),
  notes text not null default '' check (char_length(notes) <= 4000),
  is_buyer boolean not null default false,
  created_by text not null check (char_length(created_by) between 3 and 320),
  created_at timestamptz not null default now()
);
comment on table public.crm_portal_contacts is 'Sales portal contacts. account_id may be null until the contact is linked. Not seeded.';

create table public.crm_sample_drops (
  id uuid primary key default gen_random_uuid(),
  brand text not null default 'cedargrowth' check (brand = 'cedargrowth'),
  account_id uuid not null references public.crm_accounts (id),
  dropped_on date not null,
  given_to text not null check (char_length(given_to) between 1 and 160),
  lines jsonb not null check (jsonb_typeof(lines) = 'array'),
  notes text not null default '' check (char_length(notes) <= 2000),
  follow_up_on date,
  created_by text not null check (char_length(created_by) between 3 and 320),
  created_at timestamptz not null default now()
);
comment on table public.crm_sample_drops is 'Samples left with a store. Counts are per CedarGrowth product slug. Not seeded.';

create table public.crm_field_routes (
  id uuid primary key default gen_random_uuid(),
  brand text not null default 'cedargrowth' check (brand = 'cedargrowth'),
  owner_email text not null check (char_length(owner_email) between 3 and 320),
  kind text not null check (kind in ('day', 'week', 'month')),
  route_on date not null,
  label text not null check (char_length(label) between 1 and 200),
  start_from text not null check (char_length(start_from) between 1 and 80),
  radius_miles integer not null check (radius_miles between 1 and 200),
  return_to_start boolean not null default false,
  miles numeric,
  drive_minutes integer,
  status text not null check (status in ('planned', 'finished', 'cleared', 'deleted')),
  stops jsonb not null check (jsonb_typeof(stops) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.crm_field_routes is 'Planned and past routes. Delete marks status deleted. Not seeded. Miles are a straight-line estimate.';

create table public.crm_office_days (
  brand text not null default 'cedargrowth' check (brand = 'cedargrowth'),
  owner_email text not null check (char_length(owner_email) between 3 and 320),
  day date not null,
  active boolean not null default true,
  primary key (owner_email, day)
);
comment on table public.crm_office_days is 'Days a rep is not routing. active false restores the route. Not seeded.';

create table public.crm_field_activity (
  id uuid primary key default gen_random_uuid(),
  brand text not null default 'cedargrowth' check (brand = 'cedargrowth'),
  account_id uuid references public.crm_accounts (id),
  kind text not null check (kind in ('visit', 'call', 'text', 'email', 'sample', 'order', 'note')),
  summary text not null check (char_length(summary) between 1 and 400),
  note text not null default '' check (char_length(note) <= 1000),
  happened_on date not null,
  actor text not null check (char_length(actor) between 3 and 320),
  created_at timestamptz not null default now()
);
comment on table public.crm_field_activity is 'Sales portal activity log. Not seeded.';

create index crm_portal_contacts_account_idx on public.crm_portal_contacts (account_id);
create index crm_sample_drops_account_idx on public.crm_sample_drops (account_id, dropped_on desc);
create index crm_field_routes_owner_idx on public.crm_field_routes (owner_email, route_on desc);
create index crm_field_activity_account_idx on public.crm_field_activity (account_id, created_at desc);

alter table public.crm_account_field enable row level security;
alter table public.crm_account_field force row level security;
alter table public.crm_portal_contacts enable row level security;
alter table public.crm_portal_contacts force row level security;
alter table public.crm_sample_drops enable row level security;
alter table public.crm_sample_drops force row level security;
alter table public.crm_field_routes enable row level security;
alter table public.crm_field_routes force row level security;
alter table public.crm_office_days enable row level security;
alter table public.crm_office_days force row level security;
alter table public.crm_field_activity enable row level security;
alter table public.crm_field_activity force row level security;

revoke all on table public.crm_account_field from public, anon, authenticated;
revoke all on table public.crm_portal_contacts from public, anon, authenticated;
revoke all on table public.crm_sample_drops from public, anon, authenticated;
revoke all on table public.crm_field_routes from public, anon, authenticated;
revoke all on table public.crm_office_days from public, anon, authenticated;
revoke all on table public.crm_field_activity from public, anon, authenticated;

grant select, insert, update on table public.crm_account_field to service_role;
grant select, insert, update on table public.crm_portal_contacts to service_role;
grant select, insert on table public.crm_sample_drops to service_role;
grant select, insert, update on table public.crm_field_routes to service_role;
grant select, insert, update on table public.crm_office_days to service_role;
grant select, insert on table public.crm_field_activity to service_role;

revoke delete on table public.crm_account_field from service_role, anon, authenticated, public;
revoke delete on table public.crm_portal_contacts from service_role, anon, authenticated, public;
revoke delete on table public.crm_sample_drops from service_role, anon, authenticated, public;
revoke delete on table public.crm_field_routes from service_role, anon, authenticated, public;
revoke delete on table public.crm_office_days from service_role, anon, authenticated, public;
revoke delete on table public.crm_field_activity from service_role, anon, authenticated, public;
