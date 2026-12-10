-- Sales districts: a county belongs to at most one salesperson (Gary, Dec 10 2026).
-- Apply as one transaction: psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-apply-0164.sql
-- Rollback: scripts/crm-rollback-0164.sql
-- 1. crm_rep_territories: county -> rep email. Server only: RLS forced, only
--    service_role is granted. The portal lets the sales manager and admins
--    assign and remove districts (canSetTargets).
-- 2. crm_assign_territory / crm_unassign_territory: one call each, so the
--    district and the stores in it change together. Assigning gives the rep
--    every open store in those counties that has no rep or belonged to the
--    county's previous rep. Stores someone assigned by hand to another rep
--    are left alone. Closed stores (Future contacts too) are never touched.
-- 3. A new store gets the county's rep when it is created without one.
-- No logins or memberships are created here: a rep sees their stores only
-- after Gary gives them a salesperson login.

do $$
begin
  if to_regclass('public.crm_accounts') is null then
    raise exception '0164 needs crm_accounts.';
  end if;
  if to_regclass('public.crm_rep_territories') is not null then
    raise exception '0164 is already applied.';
  end if;
end $$;

create schema if not exists crm_private;

create table public.crm_rep_territories (
  id uuid primary key default gen_random_uuid(),
  brand text not null default 'cedargrowth' check (brand = 'cedargrowth'),
  county text not null check (char_length(btrim(county)) between 2 and 40),
  rep_email text not null check (rep_email = lower(btrim(rep_email)) and rep_email ~ '^[^@[:space:]]+@cedargrowthco\.com$'),
  assigned_by text not null check (char_length(btrim(assigned_by)) between 3 and 320),
  assigned_at timestamptz not null default now(),
  constraint crm_rep_territories_one_rep_per_county unique (brand, county)
);

comment on table public.crm_rep_territories is 'Sales districts: one rep per county. Server only (service_role). Written by crm_assign_territory and crm_unassign_territory.';

alter table public.crm_rep_territories enable row level security;
alter table public.crm_rep_territories force row level security;
revoke all on table public.crm_rep_territories from public, anon, authenticated, service_role;
grant select on table public.crm_rep_territories to service_role;

create function public.crm_assign_territory(p_rep text, p_counties text[], p_actor text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rep text := lower(btrim(coalesce(p_rep, '')));
  v_counties text[];
  v_previous text[];
  v_count integer;
begin
  if v_rep !~ '^[^@[:space:]]+@cedargrowthco\.com$' then
    raise exception 'A rep needs a cedargrowthco.com email.';
  end if;
  if coalesce(btrim(p_actor), '') = '' then
    raise exception 'Who is assigning is required.';
  end if;
  select array_agg(distinct btrim(c)) into v_counties from unnest(coalesce(p_counties, '{}')) c where coalesce(btrim(c), '') <> '';
  if v_counties is null or cardinality(v_counties) = 0 then
    raise exception 'Pick at least one county.';
  end if;
  select coalesce(array_agg(distinct rep_email), '{}') into v_previous
    from public.crm_rep_territories where brand = 'cedargrowth' and county = any (v_counties) and rep_email <> v_rep;
  insert into public.crm_rep_territories (brand, county, rep_email, assigned_by)
    select 'cedargrowth', c, v_rep, btrim(p_actor) from unnest(v_counties) c
    on conflict (brand, county) do update set rep_email = excluded.rep_email, assigned_by = excluded.assigned_by, assigned_at = now();
  update public.crm_accounts a
     set assigned_rep = v_rep, updated_by = btrim(p_actor)
   where a.brand = 'cedargrowth' and a.status <> 'closed' and a.county = any (v_counties)
     and (a.assigned_rep is null or a.assigned_rep = any (v_previous))
     and a.assigned_rep is distinct from v_rep;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create function public.crm_unassign_territory(p_county text, p_actor text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rep text;
  v_count integer;
begin
  if coalesce(btrim(p_actor), '') = '' then
    raise exception 'Who is removing is required.';
  end if;
  delete from public.crm_rep_territories where brand = 'cedargrowth' and county = btrim(coalesce(p_county, '')) returning rep_email into v_rep;
  if v_rep is null then
    return 0;
  end if;
  update public.crm_accounts a
     set assigned_rep = null, updated_by = btrim(p_actor)
   where a.brand = 'cedargrowth' and a.status <> 'closed' and a.county = btrim(p_county) and a.assigned_rep = v_rep;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.crm_assign_territory(text, text[], text) from public, anon, authenticated;
revoke all on function public.crm_unassign_territory(text, text) from public, anon, authenticated;
grant execute on function public.crm_assign_territory(text, text[], text) to service_role;
grant execute on function public.crm_unassign_territory(text, text) to service_role;

create function crm_private.fill_rep_from_territory()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.brand = 'cedargrowth' and new.assigned_rep is null and new.county is not null then
    select t.rep_email into new.assigned_rep from public.crm_rep_territories t where t.brand = 'cedargrowth' and t.county = new.county;
  end if;
  return new;
end;
$$;

revoke all on function crm_private.fill_rep_from_territory() from public, anon, authenticated;

create trigger crm_accounts_fill_rep_from_territory
  before insert on public.crm_accounts
  for each row execute function crm_private.fill_rep_from_territory();
