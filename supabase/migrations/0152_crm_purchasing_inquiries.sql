-- 0152: Purchasing shell. One table of supplier inquiries kept by the
-- purchasing team (thomas@, ben@) and admins, plus four functions.
-- Prepared only. Do not apply from CI. Apply by hand as one transaction through
-- scripts/crm-apply-0152.sql, only after review and Gary's call.
-- No seed rows. No cron. No Canix. No orders (Nabis handles orders and
-- collections; Metrc is wholesale only). No Bond objects. Nothing is sent.
--
-- Access: the table is closed to every API role (forced RLS, no grants). The
-- app reaches it only through the security definer functions below, executable
-- by service_role only. Who may read or write is decided in the app
-- (src/lib/purchasing/handlers.ts): writes are purchasing staff and admins;
-- reads, including quoted prices, are any signed-in portal user (Gary, Dec 3
-- 2026: purchasing costs are visible to all signed-in portal users).
--
-- This table is separate from crm_supplier_inquiries (0138, the public web
-- form, with contact details and a retention rule). It stores no contact
-- person, email or phone.

do $$
begin
  if to_regclass('public.crm_accounts') is null then
    raise exception '0152 needs the CRM base (0120 through 0141) applied first.';
  end if;
  if to_regclass('public.crm_purchasing_inquiries') is not null then
    raise exception '0152 is already applied.';
  end if;
end $$;

create table public.crm_purchasing_inquiries (
  id uuid primary key default gen_random_uuid(),
  brand text not null default 'cedargrowth' check (brand = 'cedargrowth'),
  category text not null check (category in (
    'fresh_frozen', 'cured_trim', 'smalls_prerolls', 'extra_rosin', 'distillate',
    'botanical_terpenes', 'cannabis_terpenes', 'hash', 'premium_flower', 'resin',
    'co_packing', 'manufacturing', 'white_labelling', 'other'
  )),
  category_other text check (category_other is null or char_length(category_other) between 1 and 120),
  supplier_name text not null check (char_length(btrim(supplier_name)) between 1 and 160),
  status text not null default 'new' check (status in ('new', 'contacted', 'quoted', 'sampling', 'accepted', 'declined', 'closed')),
  quantity numeric(14, 3) check (quantity is null or quantity > 0),
  quantity_unit text check (quantity_unit is null or quantity_unit in ('g', 'kg', 'lb', 'ml', 'l', 'units')),
  quoted_price_cents bigint check (quoted_price_cents is null or quoted_price_cents between 0 and 100000000000),
  price_basis text check (price_basis is null or price_basis in ('per_g', 'per_kg', 'per_lb', 'per_ml', 'per_l', 'per_unit', 'total')),
  notes text not null default '' check (char_length(notes) <= 4000),
  created_by text not null check (created_by ~ '^[^[:space:]@]+@[^[:space:]@]+$'),
  created_at timestamptz not null default now(),
  updated_by text not null check (updated_by ~ '^[^[:space:]@]+@[^[:space:]@]+$'),
  updated_at timestamptz not null default now(),
  check ((category = 'other') = (category_other is not null)),
  check ((quantity is null) = (quantity_unit is null)),
  check ((quoted_price_cents is null) = (price_basis is null))
);
comment on table public.crm_purchasing_inquiries is
  'Purchasing: supplier inquiries by category. No contact details, no orders, no Canix. Reached only through crm_purchasing_* functions. Not seeded.';
create index crm_purchasing_inquiries_updated_idx on public.crm_purchasing_inquiries (updated_at desc);

alter table public.crm_purchasing_inquiries enable row level security;
alter table public.crm_purchasing_inquiries force row level security;
revoke all on table public.crm_purchasing_inquiries from public, anon, authenticated, service_role;

create function public.crm_purchasing_row(r public.crm_purchasing_inquiries)
returns jsonb
language sql
immutable
set search_path = pg_catalog
as $$
  select pg_catalog.jsonb_build_object(
    'id', r.id, 'category', r.category, 'category_other', r.category_other, 'supplier_name', r.supplier_name,
    'status', r.status, 'quantity', r.quantity, 'quantity_unit', r.quantity_unit,
    'quoted_price_cents', r.quoted_price_cents, 'price_basis', r.price_basis, 'notes', r.notes,
    'created_by', r.created_by, 'created_at', r.created_at, 'updated_by', r.updated_by, 'updated_at', r.updated_at
  )
$$;
revoke all on function public.crm_purchasing_row(public.crm_purchasing_inquiries) from public, anon, authenticated, service_role;

create function public.crm_purchasing_list()
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select coalesce(pg_catalog.jsonb_agg(public.crm_purchasing_row(i) order by i.updated_at desc), '[]'::jsonb)
  from public.crm_purchasing_inquiries i
  where i.brand = 'cedargrowth'
$$;

create function public.crm_purchasing_get(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select public.crm_purchasing_row(i) from public.crm_purchasing_inquiries i where i.id = p_id and i.brand = 'cedargrowth'
$$;

-- Values arrive already validated by the app; the table checks are the backstop.
create function public.crm_purchasing_create(p_row jsonb, p_actor text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v public.crm_purchasing_inquiries;
begin
  if p_actor is null or p_actor !~ '^[^[:space:]@]+@[^[:space:]@]+$' then
    raise exception 'A named staff address is required.' using errcode = 'check_violation';
  end if;
  insert into public.crm_purchasing_inquiries (
    category, category_other, supplier_name, status, quantity, quantity_unit,
    quoted_price_cents, price_basis, notes, created_by, updated_by
  ) values (
    p_row->>'category',
    nullif(pg_catalog.btrim(p_row->>'category_other'), ''),
    pg_catalog.btrim(p_row->>'supplier_name'),
    coalesce(p_row->>'status', 'new'),
    (p_row->>'quantity')::numeric,
    p_row->>'quantity_unit',
    (p_row->>'quoted_price_cents')::bigint,
    p_row->>'price_basis',
    coalesce(p_row->>'notes', ''),
    pg_catalog.lower(p_actor),
    pg_catalog.lower(p_actor)
  ) returning * into v;
  return public.crm_purchasing_row(v);
end
$$;

-- Only keys present in p_patch change. A key set to null clears that field.
create function public.crm_purchasing_update(p_id uuid, p_patch jsonb, p_actor text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v public.crm_purchasing_inquiries;
begin
  if p_actor is null or p_actor !~ '^[^[:space:]@]+@[^[:space:]@]+$' then
    raise exception 'A named staff address is required.' using errcode = 'check_violation';
  end if;
  update public.crm_purchasing_inquiries i set
    category = case when p_patch ? 'category' then p_patch->>'category' else i.category end,
    category_other = case when p_patch ? 'category_other' then nullif(pg_catalog.btrim(p_patch->>'category_other'), '') else i.category_other end,
    supplier_name = case when p_patch ? 'supplier_name' then pg_catalog.btrim(p_patch->>'supplier_name') else i.supplier_name end,
    status = case when p_patch ? 'status' then p_patch->>'status' else i.status end,
    quantity = case when p_patch ? 'quantity' then (p_patch->>'quantity')::numeric else i.quantity end,
    quantity_unit = case when p_patch ? 'quantity_unit' then p_patch->>'quantity_unit' else i.quantity_unit end,
    quoted_price_cents = case when p_patch ? 'quoted_price_cents' then (p_patch->>'quoted_price_cents')::bigint else i.quoted_price_cents end,
    price_basis = case when p_patch ? 'price_basis' then p_patch->>'price_basis' else i.price_basis end,
    notes = case when p_patch ? 'notes' then coalesce(p_patch->>'notes', '') else i.notes end,
    updated_by = pg_catalog.lower(p_actor),
    updated_at = pg_catalog.now()
  where i.id = p_id and i.brand = 'cedargrowth'
  returning * into v;
  if not found then
    return null;
  end if;
  return public.crm_purchasing_row(v);
end
$$;

revoke all on function public.crm_purchasing_list() from public, anon, authenticated;
revoke all on function public.crm_purchasing_get(uuid) from public, anon, authenticated;
revoke all on function public.crm_purchasing_create(jsonb, text) from public, anon, authenticated;
revoke all on function public.crm_purchasing_update(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.crm_purchasing_list() to service_role;
grant execute on function public.crm_purchasing_get(uuid) to service_role;
grant execute on function public.crm_purchasing_create(jsonb, text) to service_role;
grant execute on function public.crm_purchasing_update(uuid, jsonb, text) to service_role;

do $$
begin
  if has_table_privilege('service_role', 'public.crm_purchasing_inquiries', 'select')
     or has_table_privilege('anon', 'public.crm_purchasing_inquiries', 'select')
     or has_table_privilege('authenticated', 'public.crm_purchasing_inquiries', 'select')
     or has_function_privilege('anon', 'public.crm_purchasing_list()', 'execute')
     or has_function_privilege('authenticated', 'public.crm_purchasing_create(jsonb,text)', 'execute')
     or not has_function_privilege('service_role', 'public.crm_purchasing_update(uuid,jsonb,text)', 'execute') then
    raise exception '0152 grants are wrong.';
  end if;
end $$;
