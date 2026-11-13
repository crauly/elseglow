-- Shared Supabase project (GitHub issue #12): Elseglow lives only in app_private inside a project
-- whose public schema, Data API and grants belong to another application. This migration touches
-- nothing outside app_private and changes no role other than what app_private objects grant.
--
-- Default privileges can be set globally or by roles other than the migration role, and
-- PostgreSQL gives EXECUTE on new functions to PUBLIC. Schema-level REVOKE in 0001 cannot remove
-- those, so every object created so far is sealed here explicitly: no privilege on app_private or
-- anything in it for PUBLIC or the Supabase API roles. The grants to app_runtime are untouched.
-- tests/integration/shared-database.test.ts checks that every object stays sealed.
revoke all on schema app_private from public;
revoke all on all tables in schema app_private from public;
revoke all on all sequences in schema app_private from public;
revoke all on all functions in schema app_private from public;

do $$
declare
  api_role text;
begin
  foreach api_role in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = api_role) then
      execute format('revoke all on schema app_private from %I', api_role);
      execute format('revoke all on all tables in schema app_private from %I', api_role);
      execute format('revoke all on all sequences in schema app_private from %I', api_role);
      execute format('revoke all on all functions in schema app_private from %I', api_role);
    end if;
  end loop;
end
$$;
