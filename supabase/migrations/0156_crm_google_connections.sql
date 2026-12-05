-- 0156: Per-user Google connections for the CRM portals (Gmail send and
-- Calendar events). P21.
-- Prepared only. HELD FOR GARY'S APPROVAL. Do not apply from CI. Apply by hand
-- as one transaction through scripts/crm-apply-0156.sql, only after review and
-- Gary's call. 0155 is taken by the Marketing draft, so this is 0156.
-- Stands alone: it needs only Supabase's auth schema (auth.uid()). No seed
-- rows. No Bond objects. Nothing is sent. Existing tables and grants are not
-- touched.
--
-- crm_google_connections: one row per portal user (keyed by their lowercase
-- cedargrowthco.com sign-in address) holding the Google account address, the
-- scopes Google granted and the OAuth refresh token ENCRYPTED IN THE APP
-- (AES-256-GCM, key from the GOOGLE_TOKEN_ENC_KEY environment variable, never
-- stored in the database). Access tokens are never stored.
--
-- Access:
-- - service_role (the server) reads and writes rows.
-- - authenticated: SELECT on the non-secret columns only, and RLS limits it to
--   the row whose owner_user_id is the caller (auth.uid()). The ciphertext
--   column is not granted to any API role except service_role.
-- - anon: nothing.
-- - Admins see connected / not connected per person through
--   crm_google_connection_status(), which never returns a token. Who counts
--   as an admin is checked in the app, as for every other portal function.

do $$
begin
  if to_regprocedure('auth.uid()') is null then
    raise exception '0156 needs the Supabase auth schema (auth.uid()).';
  end if;
  if to_regclass('public.crm_google_connections') is not null then
    raise exception '0156 is already applied.';
  end if;
end $$;

create table public.crm_google_connections (
  id uuid primary key default gen_random_uuid(),
  brand text not null default 'cedargrowth' check (brand = 'cedargrowth'),
  owner_email text not null unique check (owner_email ~ '^[^[:space:]@A-Z]+@cedargrowthco\.com$'),
  owner_user_id uuid,
  google_email text not null check (google_email ~ '^[^[:space:]@A-Z]+@cedargrowthco\.com$'),
  google_sub text not null check (char_length(google_sub) between 1 and 255),
  scopes text[] not null default '{}' check (cardinality(scopes) <= 20),
  refresh_token_ciphertext text not null check (refresh_token_ciphertext ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' and char_length(refresh_token_ciphertext) <= 4096),
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_used_at timestamptz
);
comment on table public.crm_google_connections is
  'Per-user Google OAuth connection for the CRM portals. refresh_token_ciphertext is AES-256-GCM sealed by the app (GOOGLE_TOKEN_ENC_KEY); the key is not in the database. Not seeded.';
comment on column public.crm_google_connections.refresh_token_ciphertext is
  'App-sealed (AES-256-GCM, v1.iv.ciphertext.tag). Readable by service_role only.';
create index crm_google_connections_user_idx on public.crm_google_connections (owner_user_id);

alter table public.crm_google_connections enable row level security;
alter table public.crm_google_connections force row level security;
revoke all on table public.crm_google_connections from public, anon, authenticated, service_role;

grant select, insert, update, delete on table public.crm_google_connections to service_role;
grant select (id, owner_email, google_email, scopes, connected_at, updated_at, last_used_at)
  on table public.crm_google_connections to authenticated;

create policy crm_google_connections_service on public.crm_google_connections
  for all to service_role using (true) with check (true);
create policy crm_google_connections_owner_read on public.crm_google_connections
  for select to authenticated using (owner_user_id is not null and owner_user_id = auth.uid());

-- Admin view: who is connected, never a token or the Google account details.
create function public.crm_google_connection_status()
returns table (owner_email text, connected boolean, connected_at timestamptz)
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select c.owner_email, true, c.connected_at
  from public.crm_google_connections c
  where c.brand = 'cedargrowth'
  order by c.owner_email
$$;
revoke all on function public.crm_google_connection_status() from public, anon, authenticated;
grant execute on function public.crm_google_connection_status() to service_role;
