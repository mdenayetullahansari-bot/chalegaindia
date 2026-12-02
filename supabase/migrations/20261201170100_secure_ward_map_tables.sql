-- Record the access rules for the four KMC / assembly reference tables.
--
-- An earlier review of the repo assumed these tables had no row level
-- security and that anon/authenticated held ALL privileges. The live
-- database (checked 1 Dec 2026) already has the rules below: RLS on, a
-- public read-only policy on each table, and only SELECT granted to anon and
-- authenticated. Nobody outside admin / SECURITY DEFINER code can write.
--
-- This migration writes that state down so the repo matches the live
-- database. Applying it to the live database changes nothing; applying it
-- to a fresh database produces the same rules.
--
-- Public read is kept on purpose: this is reference data (ward boundaries
-- and assembly mappings), and reading it is harmless.

begin;

alter table public.assembly_constituencies          enable row level security;
alter table public.assembly_legacy_ward_references  enable row level security;
alter table public.kmc_boundary_versions            enable row level security;
alter table public.kmc_ward_geometry_sources        enable row level security;

-- Clients may read, never write.
revoke all on table public.assembly_constituencies         from anon, authenticated;
revoke all on table public.assembly_legacy_ward_references from anon, authenticated;
revoke all on table public.kmc_boundary_versions           from anon, authenticated;
revoke all on table public.kmc_ward_geometry_sources       from anon, authenticated;

grant select on table public.assembly_constituencies         to anon, authenticated;
grant select on table public.assembly_legacy_ward_references to anon, authenticated;
grant select on table public.kmc_boundary_versions           to anon, authenticated;
grant select on table public.kmc_ward_geometry_sources       to anon, authenticated;

drop policy if exists "Public can view assembly constituencies" on public.assembly_constituencies;
create policy "Public can view assembly constituencies"
  on public.assembly_constituencies for select
  to anon, authenticated
  using (true);

drop policy if exists "Public can view assembly legacy references" on public.assembly_legacy_ward_references;
create policy "Public can view assembly legacy references"
  on public.assembly_legacy_ward_references for select
  to anon, authenticated
  using (true);

drop policy if exists "Public can view KMC boundary versions" on public.kmc_boundary_versions;
create policy "Public can view KMC boundary versions"
  on public.kmc_boundary_versions for select
  to anon, authenticated
  using (true);

drop policy if exists "Public can view KMC geometry sources" on public.kmc_ward_geometry_sources;
create policy "Public can view KMC geometry sources"
  on public.kmc_ward_geometry_sources for select
  to anon, authenticated
  using (true);

commit;

-- Verification (read-only):
--
-- 1. RLS is on (expect rowsecurity = true for all four):
--    select tablename, rowsecurity
--      from pg_tables
--     where schemaname = 'public'
--       and tablename in ('assembly_constituencies', 'assembly_legacy_ward_references',
--                         'kmc_boundary_versions', 'kmc_ward_geometry_sources');
--
-- 2. Clients hold SELECT only (expect exactly 8 rows, all SELECT):
--    select table_name, grantee, privilege_type
--      from information_schema.role_table_grants
--     where table_schema = 'public'
--       and grantee in ('anon', 'authenticated')
--       and table_name in ('assembly_constituencies', 'assembly_legacy_ward_references',
--                          'kmc_boundary_versions', 'kmc_ward_geometry_sources');
