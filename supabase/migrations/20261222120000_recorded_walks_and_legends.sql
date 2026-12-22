-- Recorded walks with GPS, maidan laps and Maidan Legends.
--
-- walk_places: the maidans of the pilot. Admins add each one by standing in
-- the middle and tapping "Use my location", then set its radius and the length
-- of one lap.
--
-- recorded_walks: one row per walk a person records. The phone measures the
-- distance and how much of it was inside a maidan; the server works out laps
-- and whether the walk counts toward Maidan Legends.
--
-- Maidan Legends (borrowed from Strava's Local Legends): whoever walked a
-- maidan on the most days in the last 90 days holds its crown. One counted
-- walk per maidan per day, so showing up beats speed.

create table if not exists public.walk_places (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  area text,
  latitude double precision not null check (latitude between 21 and 24),
  longitude double precision not null check (longitude between 87 and 90),
  radius_m integer not null default 150 check (radius_m between 30 and 1000),
  lap_m integer not null default 800 check (lap_m between 100 and 5000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.walk_places enable row level security;
drop policy if exists "Anyone signed in sees active walk places" on public.walk_places;
create policy "Anyone signed in sees active walk places"
  on public.walk_places for select to authenticated using (active = true);
revoke insert, update, delete on public.walk_places from anon, authenticated;
grant select on public.walk_places to authenticated;

create table if not exists public.recorded_walks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  place_id uuid references public.walk_places (id),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  duration_s integer not null,
  distance_m integer not null,
  inside_m integer not null default 0,
  laps integer not null default 0,
  walk_date date not null,
  counts_for_legend boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, started_at)
);

create index if not exists recorded_walks_legend_idx
  on public.recorded_walks (place_id, walk_date) where counts_for_legend;

alter table public.recorded_walks enable row level security;
drop policy if exists "Walkers see their own recorded walks" on public.recorded_walks;
create policy "Walkers see their own recorded walks"
  on public.recorded_walks for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.recorded_walks from anon, authenticated;
grant select on public.recorded_walks to authenticated;

-- Save a finished walk. Returns laps and whether it counted for the legend.
create or replace function public.save_recorded_walk(
  p_started_at timestamptz,
  p_ended_at timestamptz,
  p_distance_m integer,
  p_inside_m integer,
  p_place_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_duration integer;
  v_place public.walk_places%rowtype;
  v_inside integer := greatest(0, coalesce(p_inside_m, 0));
  v_laps integer := 0;
  v_date date;
  v_counts boolean := false;
  v_id uuid;
begin
  if v_user is null then
    raise exception 'Authentication required.';
  end if;
  if p_started_at is null or p_ended_at is null or p_ended_at <= p_started_at then
    raise exception 'Walk times are not valid.';
  end if;
  if p_ended_at > now() + interval '5 minutes' or p_started_at < now() - interval '2 days' then
    raise exception 'Walk times are outside the allowed window.';
  end if;

  v_duration := extract(epoch from (p_ended_at - p_started_at))::integer;
  if v_duration < 60 then
    raise exception 'Walks shorter than a minute are not saved.';
  end if;
  if v_duration > 6 * 3600 then
    raise exception 'Walks longer than six hours are not saved.';
  end if;
  if p_distance_m is null or p_distance_m < 0 or p_distance_m > 60000 then
    raise exception 'Distance is not valid.';
  end if;
  v_inside := least(v_inside, p_distance_m);
  v_date := (p_started_at at time zone 'Asia/Kolkata')::date;

  if p_place_id is not null then
    select * into v_place from public.walk_places where id = p_place_id and active = true;
    if found then
      v_laps := floor(v_inside::numeric / v_place.lap_m)::integer;
      -- Counts when at least 400 m was walked in the maidan at walking or
      -- jogging pace (under 2.8 m/s, about 10 km/h), once per maidan per day.
      v_counts := v_inside >= 400
        and p_distance_m::numeric / v_duration <= 2.8
        and not exists (
          select 1 from public.recorded_walks w
          where w.user_id = v_user and w.place_id = p_place_id
            and w.walk_date = v_date and w.counts_for_legend
        );
    else
      p_place_id := null;
      v_inside := 0;
    end if;
  else
    v_inside := 0;
  end if;

  insert into public.recorded_walks
    (user_id, place_id, started_at, ended_at, duration_s, distance_m, inside_m, laps, walk_date, counts_for_legend)
  values
    (v_user, p_place_id, p_started_at, p_ended_at, v_duration, p_distance_m, v_inside, v_laps, v_date, v_counts)
  on conflict (user_id, started_at) do nothing
  returning id into v_id;

  if v_id is null then
    select id, laps, counts_for_legend into v_id, v_laps, v_counts
    from public.recorded_walks where user_id = v_user and started_at = p_started_at;
  end if;

  return jsonb_build_object('id', v_id, 'laps', v_laps, 'counts_for_legend', v_counts);
end;
$$;

-- The walker's own recent walks.
create or replace function public.get_my_recorded_walks(p_limit integer default 20)
returns table (
  id uuid,
  place_name text,
  started_at timestamptz,
  duration_s integer,
  distance_m integer,
  laps integer,
  counts_for_legend boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select w.id, p.name, w.started_at, w.duration_s, w.distance_m, w.laps, w.counts_for_legend
  from public.recorded_walks w
  left join public.walk_places p on p.id = w.place_id
  where w.user_id = auth.uid()
  order by w.started_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 100);
$$;

-- Every active maidan with its legend for the last 90 days and the caller's count.
create or replace function public.get_maidan_legends()
returns table (
  place_id uuid,
  name text,
  area text,
  latitude double precision,
  longitude double precision,
  radius_m integer,
  lap_m integer,
  legend_name text,
  legend_days integer,
  legend_is_me boolean,
  my_days integer,
  walkers integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with since as (
    select ((now() at time zone 'Asia/Kolkata')::date - 89) as d
  ),
  counts as (
    select w.place_id, w.user_id, count(*)::integer as days, min(w.created_at) as first_at
    from public.recorded_walks w, since
    where w.counts_for_legend and w.walk_date >= since.d
    group by w.place_id, w.user_id
  ),
  ranked as (
    select c.*, row_number() over (partition by c.place_id order by c.days desc, c.first_at asc) as rn
    from counts c
  )
  select
    p.id, p.name, p.area, p.latitude, p.longitude, p.radius_m, p.lap_m,
    case
      when r.user_id is null then null
      when r.user_id = auth.uid() then coalesce(nullif(trim(pr.full_name), ''), 'You')
      else coalesce(
        nullif(trim(split_part(trim(pr.full_name), ' ', 1) || ' ' ||
                    left(nullif(split_part(trim(pr.full_name), ' ', 2), ''), 1)), ''),
        'Chalega Walker')
    end,
    coalesce(r.days, 0),
    coalesce(r.user_id = auth.uid(), false),
    coalesce((select c.days from counts c where c.place_id = p.id and c.user_id = auth.uid()), 0),
    (select count(*)::integer from counts c where c.place_id = p.id)
  from public.walk_places p
  left join ranked r on r.place_id = p.id and r.rn = 1
  left join public.profiles pr on pr.id = r.user_id
  where p.active
  order by p.name;
$$;

-- Admin: add a maidan (p_id null) or change one.
create or replace function public.admin_save_walk_place(
  p_id uuid,
  p_name text,
  p_area text,
  p_latitude double precision,
  p_longitude double precision,
  p_radius_m integer,
  p_lap_m integer,
  p_active boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.is_chalega_admin() then
    raise exception 'Admins only.';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception 'Name is required.';
  end if;
  if p_id is null then
    insert into public.walk_places (name, area, latitude, longitude, radius_m, lap_m, active)
    values (trim(p_name), nullif(trim(p_area), ''), p_latitude, p_longitude,
            coalesce(p_radius_m, 150), coalesce(p_lap_m, 800), coalesce(p_active, true))
    returning id into v_id;
  else
    update public.walk_places
    set name = trim(p_name), area = nullif(trim(p_area), ''), latitude = p_latitude, longitude = p_longitude,
        radius_m = coalesce(p_radius_m, radius_m), lap_m = coalesce(p_lap_m, lap_m),
        active = coalesce(p_active, active), updated_at = now()
    where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'Place not found.';
    end if;
  end if;
  return v_id;
end;
$$;

-- Admin: every maidan, active or not.
create or replace function public.admin_list_walk_places()
returns setof public.walk_places
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admins only.';
  end if;
  return query select * from public.walk_places order by active desc, name;
end;
$$;

revoke execute on function public.save_recorded_walk(timestamptz, timestamptz, integer, integer, uuid) from public, anon;
revoke execute on function public.get_my_recorded_walks(integer) from public, anon;
revoke execute on function public.get_maidan_legends() from public, anon;
revoke execute on function public.admin_save_walk_place(uuid, text, text, double precision, double precision, integer, integer, boolean) from public, anon;
revoke execute on function public.admin_list_walk_places() from public, anon;
grant execute on function public.save_recorded_walk(timestamptz, timestamptz, integer, integer, uuid) to authenticated;
grant execute on function public.get_my_recorded_walks(integer) to authenticated;
grant execute on function public.get_maidan_legends() to authenticated;
grant execute on function public.admin_save_walk_place(uuid, text, text, double precision, double precision, integer, integer, boolean) to authenticated;
grant execute on function public.admin_list_walk_places() to authenticated;
