-- The 2026 draft wards (209) have no boundaries yet, so GPS ward lookup always
-- failed and no one could set a ward. Until the new boundaries are published,
-- use the legacy KMC ward map: wards 1-141 from the DataMeet Municipal Spatial
-- Data set (Kolkata), CC BY-SA 2.5 India
-- (https://github.com/datameet/Municipal_Spatial_Data/tree/master/Kolkata).
-- Wards 142-144 (Joka, added in 2015) are not in it; people there choose their
-- ward by number.
--
-- The boundaries were loaded into public.kmc_legacy_ward_boundaries on
-- 22 Dec 2026, simplified to about 5 m (Douglas-Peucker) and sent as Google
-- encoded polylines decoded with ST_LineFromEncodedPolyline. 300 random points
-- were checked against the original file: all 300 fell in the same ward.
-- To reload, run supabase/data/load_kmc_legacy_wards.py and apply its output.

create table if not exists public.kmc_legacy_ward_boundaries (
  ward_number integer primary key check (ward_number between 1 and 144),
  boundary extensions.geometry(MultiPolygon, 4326) not null,
  source text not null default 'DataMeet Municipal_Spatial_Data, Kolkata, CC BY-SA 2.5 IN'
);
create index if not exists kmc_legacy_ward_boundaries_gix on public.kmc_legacy_ward_boundaries using gist (boundary);
alter table public.kmc_legacy_ward_boundaries enable row level security;
revoke all on public.kmc_legacy_ward_boundaries from anon, authenticated;

-- Find my ward: draft boundaries first, then the legacy map, then the nearest
-- legacy ward within 300 m (GPS at an edge or a river bank).
create or replace function public.assign_my_kmc_ward(p_lat double precision, p_lng double precision)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_pt extensions.geometry := extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326);
  v_ward integer;
  v_version text;
  v_method text;
begin
  if v_me is null then
    raise exception 'Authentication required.';
  end if;

  select w.ward_id, w.boundary_version into v_ward, v_version
  from public.kmc_wards w
  where w.is_active and w.boundary is not null and extensions.st_covers(w.boundary, v_pt)
  order by w.ward_number limit 1;
  if v_ward is not null then
    v_method := 'gps_boundary';
  end if;

  if v_ward is null then
    select b.ward_number into v_ward
    from public.kmc_legacy_ward_boundaries b
    where extensions.st_covers(b.boundary, v_pt)
    limit 1;
    if v_ward is not null then
      v_method := 'gps_legacy_map';
      v_version := 'legacy_pre_2026';
    end if;
  end if;

  if v_ward is null then
    select b.ward_number into v_ward
    from public.kmc_legacy_ward_boundaries b
    where extensions.st_dwithin(b.boundary::extensions.geography, v_pt::extensions.geography, 300)
    order by extensions.st_distance(b.boundary::extensions.geography, v_pt::extensions.geography)
    limit 1;
    if v_ward is not null then
      v_method := 'gps_legacy_nearest';
      v_version := 'legacy_pre_2026';
    end if;
  end if;

  if v_ward is null then
    raise exception 'This place is outside the KMC ward map. If you live in Joka (wards 142 to 144), choose your ward by number.';
  end if;

  update public.profiles
     set ward_id = v_ward, ward_assignment_method = v_method, ward_assigned_at = now()
   where id = v_me;
  if not found then
    raise exception 'User profile not found.';
  end if;

  return jsonb_build_object('success', true, 'ward_id', v_ward, 'ward_number', v_ward,
                            'boundary_version', v_version, 'assignment_method', v_method);
end;
$$;

-- Choose a ward by number (1-144), for Joka or when GPS can't match.
create or replace function public.set_my_kmc_ward(p_ward_number integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'Authentication required.';
  end if;
  if p_ward_number is null or p_ward_number < 1 or p_ward_number > 144
     or not exists (select 1 from public.kmc_wards where ward_id = p_ward_number) then
    raise exception 'Choose a ward from 1 to 144.';
  end if;
  update public.profiles
     set ward_id = p_ward_number, ward_assignment_method = 'manual', ward_assigned_at = now()
   where id = v_me;
  return jsonb_build_object('success', true, 'ward_id', p_ward_number, 'ward_number', p_ward_number,
                            'assignment_method', 'manual');
end;
$$;

revoke execute on function public.assign_my_kmc_ward(double precision, double precision) from public, anon;
grant execute on function public.assign_my_kmc_ward(double precision, double precision) to authenticated;
revoke execute on function public.set_my_kmc_ward(integer) from public, anon;
grant execute on function public.set_my_kmc_ward(integer) to authenticated;
