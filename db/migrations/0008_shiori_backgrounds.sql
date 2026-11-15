-- ADR-004 5.3: backgrounds that an admin adds to 言の葉のしおり. Each row holds one converted
-- WebP image (EXIF removed, at most 1920 px on the long side, at most 1 MB). The 5 built-in
-- backgrounds are static files and never stored here. A new row starts disabled; only enabled
-- rows join the random pool and the public image route.
create table app_private.shiori_backgrounds (
  id uuid primary key default gen_random_uuid(),
  image bytea not null check (octet_length(image) between 1 and 1048576),
  width integer not null check (width between 1 and 1920),
  height integer not null check (height between 1 and 1920),
  sha256 text not null unique check (sha256 ~ '^[0-9a-f]{64}$'),
  enabled boolean not null default false,
  created_by uuid not null references app_private.accounts (id),
  created_at timestamptz not null default now()
);
create index shiori_backgrounds_created_by_idx on app_private.shiori_backgrounds (created_by);
-- Add, list, enable or disable, delete. Nothing else is rewritten in place.
grant select, insert, delete on app_private.shiori_backgrounds to app_runtime;
grant update (enabled) on app_private.shiori_backgrounds to app_runtime;
-- Seal the new table against PUBLIC and the Supabase API roles, as 0007 did for earlier objects
-- (global default privileges would otherwise reach it). It has no sequence and no function.
revoke all on app_private.shiori_backgrounds from public;
do $$
declare
  api_role text;
begin
  foreach api_role in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = api_role) then
      execute format('revoke all on app_private.shiori_backgrounds from %I', api_role);
    end if;
  end loop;
end
$$;
