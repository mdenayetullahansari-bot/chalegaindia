-- Move PostGIS out of the API-exposed public schema into extensions.
--
-- Why: PostGIS objects in public are owned by supabase_admin, so revoking
-- EXECUTE on public.st_estimatedextent (SECURITY DEFINER) from anon/authenticated
-- has no effect when run as postgres. The Security Advisor keeps flagging it,
-- along with public.spatial_ref_sys. The extensions schema is not exposed
-- through the Data API, so moving PostGIS there removes both findings.
--
-- PostGIS is not relocatable (ALTER EXTENSION ... SET SCHEMA is refused), so it
-- is dropped and recreated. The only user objects that depend on it are the two
-- boundary columns and their GiST indexes. On 1 Dec 2026 every boundary value
-- was NULL (kmc_wards 209 rows, assembly_constituencies 1 row), so nothing is
-- lost. The guard below aborts if boundary data has been loaded since.

do $guard$
begin
  if exists (select 1 from public.kmc_wards where boundary is not null)
     or exists (select 1 from public.assembly_constituencies where boundary is not null) then
    raise exception 'Boundary data present: back it up before moving PostGIS.';
  end if;
end
$guard$;

drop index if exists public.kmc_wards_boundary_gix;
drop index if exists public.assembly_constituencies_boundary_gix;
alter table public.kmc_wards drop column boundary;
alter table public.assembly_constituencies drop column boundary;

-- No CASCADE: this fails, and the whole migration rolls back, if anything else
-- still depends on PostGIS.
drop extension postgis;
create extension postgis with schema extensions;

alter table public.kmc_wards add column boundary extensions.geometry(MultiPolygon, 4326);
alter table public.assembly_constituencies add column boundary extensions.geometry(MultiPolygon, 4326);
create index kmc_wards_boundary_gix on public.kmc_wards using gist (boundary);
create index assembly_constituencies_boundary_gix on public.assembly_constituencies using gist (boundary);

-- Both ward lookup functions pin search_path to public and call st_covers,
-- st_setsrid and st_makepoint unqualified, so they need extensions on the path.
alter function public.find_kmc_ward_by_point(double precision, double precision)
  set search_path = public, extensions;
alter function public.assign_my_kmc_ward(double precision, double precision)
  set search_path = public, extensions;
