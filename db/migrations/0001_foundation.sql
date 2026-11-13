-- Step A foundation (TD v0.4 §1, TD v0.6 A).
-- Runs as the migration role, never from request handling.
-- Creates the non-public schema, the least-privilege runtime role and the tables
-- the shared authorization path needs. Feature tables arrive with their steps.
-- Grants cover only the operations step A code performs (TD v0.6 A); later steps
-- add the grants for the operations they introduce.

create schema if not exists app_private;
revoke all on schema app_private from public;
-- Nothing outside app_private is changed: the Supabase project and its public schema are shared
-- with another application (issue #12). The runtime role relies on PostgreSQL 15+ defaults,
-- under which PUBLIC cannot create objects in the public schema.

-- Runtime role used by the Next.js server. LOGIN and the password are set by the
-- operator outside of version control (see docs/database.md).
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_runtime') then
    create role app_runtime nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls noreplication;
  end if;
end
$$;

create table app_private.accounts (
  id uuid primary key default gen_random_uuid(),
  -- 33-byte compressed secp256k1 public key (TD v0.3 §1). No name, email, phone or profile.
  public_key bytea not null unique check (octet_length(public_key) = 33),
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now()
);

create table app_private.sessions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references app_private.accounts (id) on delete cascade,
  -- SHA-256 of the random session token; the token itself is never stored (TD v0.3 §4).
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check (expires_at > created_at)
);
create index sessions_account_id_idx on app_private.sessions (account_id);

create table app_private.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- Initial values approved in the PRD (AC04, AC10); admins change them later.
insert into app_private.app_settings (key, value) values
  ('post_point_limit', '30'::jsonb),
  ('appreciation_limit_per_post', '1'::jsonb);

-- Step A runtime operations: resolve a session to its account and role.
grant usage on schema app_private to app_runtime;
grant select on app_private.accounts to app_runtime;
grant select on app_private.sessions to app_runtime;

-- Supabase API roles must never reach business data (app_private is also not an exposed Data API schema).
-- Runs after the tables exist so that any default privileges they received are removed too.
do $$
declare
  api_role text;
begin
  foreach api_role in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = api_role) then
      execute format('revoke all on all tables in schema app_private from %I', api_role);
      execute format('revoke all on all sequences in schema app_private from %I', api_role);
      execute format('revoke all on all functions in schema app_private from %I', api_role);
      execute format('revoke all on schema app_private from %I', api_role);
      -- Schema-level defaults only; global defaults are removed per object (0007 and later).
      execute format('alter default privileges in schema app_private revoke all on tables from %I', api_role);
      execute format('alter default privileges in schema app_private revoke all on sequences from %I', api_role);
      execute format('alter default privileges in schema app_private revoke all on functions from %I', api_role);
    end if;
  end loop;
end
$$;
