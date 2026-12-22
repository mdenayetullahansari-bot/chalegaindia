-- Festival walks: seasonal walks to festival spots (Park Street at Christmas,
-- the Book Fair, Durga Puja pandals). A check-in counts only when the phone's
-- GPS is at the spot. Finish the walk (visit min_visits spots, or the same
-- spot on min_visits different days when per_day is on) for points, once.

create table if not exists public.festival_walks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 80),
  description text not null default '' check (char_length(description) <= 400),
  emoji text not null default '🎉' check (char_length(emoji) <= 8),
  starts_on date not null,
  ends_on date not null,
  min_visits integer not null default 3 check (min_visits between 1 and 30),
  per_day boolean not null default false,
  points integer not null default 75 check (points between 0 and 1000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

create table if not exists public.festival_spots (
  id uuid primary key default gen_random_uuid(),
  walk_id uuid not null references public.festival_walks (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  note text not null default '' check (char_length(note) <= 200),
  latitude double precision not null check (latitude between 21 and 24),
  longitude double precision not null check (longitude between 87 and 90),
  radius_m integer not null default 150 check (radius_m between 30 and 1000),
  sort integer not null default 0,
  active boolean not null default true
);

create table if not exists public.festival_checkins (
  id uuid primary key default gen_random_uuid(),
  walk_id uuid not null references public.festival_walks (id) on delete cascade,
  spot_id uuid not null references public.festival_spots (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  visit_date date not null,
  created_at timestamptz not null default now(),
  unique (spot_id, user_id, visit_date)
);

create index if not exists festival_checkins_user_idx on public.festival_checkins (user_id, walk_id);

alter table public.festival_walks enable row level security;
alter table public.festival_spots enable row level security;
alter table public.festival_checkins enable row level security;
revoke all on public.festival_walks, public.festival_spots, public.festival_checkins from anon, authenticated;

-- Seed: spots are approximate; an admin standing at each can move it.
do $$
declare
  v_xmas uuid;
  v_boi uuid;
begin
  if not exists (select 1 from public.festival_walks where title = 'Christmas on Park Street') then
    insert into public.festival_walks (title, description, emoji, starts_on, ends_on, min_visits, points)
    values ('Christmas on Park Street',
            'Walk the Christmas lights: Allen Park, St Paul’s Cathedral, St Xavier’s and Bow Barracks. Visit any 3.',
            '🎄', '2026-12-18', '2027-01-04', 3, 75)
    returning id into v_xmas;
    insert into public.festival_spots (walk_id, name, note, latitude, longitude, radius_m, sort) values
      (v_xmas, 'Allen Park, Park Street', 'Festival stage and lights', 22.5527, 88.3533, 200, 1),
      (v_xmas, 'St Paul’s Cathedral', 'Cribs and carols', 22.5444, 88.3469, 200, 2),
      (v_xmas, 'St Xavier’s College, Park Street', 'Where the lights begin', 22.5472, 88.3607, 200, 3),
      (v_xmas, 'Bow Barracks', 'Kolkata’s Anglo-Indian Christmas', 22.5690, 88.3545, 200, 4);
  end if;

  if not exists (select 1 from public.festival_walks where title = 'Boi Mela walks') then
    insert into public.festival_walks (title, description, emoji, starts_on, ends_on, min_visits, per_day, points)
    values ('Boi Mela walks',
            'The 50th Kolkata Book Fair at Central Park, Salt Lake. Walk the fair on 3 different days.',
            '📚', '2027-01-22', '2027-02-03', 3, true, 75)
    returning id into v_boi;
    insert into public.festival_spots (walk_id, name, note, latitude, longitude, radius_m, sort) values
      (v_boi, 'Boi Mela Prangan, Central Park', 'Check in once a day, anywhere in the fair', 22.5862, 88.4118, 500, 1);
  end if;
end;
$$;

create or replace function public.festival_progress(p_walk_id uuid, p_user_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when w.per_day
              then (select count(distinct c.visit_date) from public.festival_checkins c where c.walk_id = w.id and c.user_id = p_user_id)
              else (select count(distinct c.spot_id) from public.festival_checkins c where c.walk_id = w.id and c.user_id = p_user_id)
         end::integer
  from public.festival_walks w where w.id = p_walk_id;
$$;
revoke execute on function public.festival_progress(uuid, uuid) from public, anon, authenticated;

create or replace function public.list_festival_walks()
returns table (
  id uuid, title text, description text, emoji text, starts_on date, ends_on date,
  min_visits integer, per_day boolean, points integer, is_on boolean,
  my_visits integer, finished boolean, walkers integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select w.id, w.title, w.description, w.emoji, w.starts_on, w.ends_on, w.min_visits, w.per_day, w.points,
         t.d between w.starts_on and w.ends_on,
         public.festival_progress(w.id, auth.uid()),
         exists (select 1 from public.chalega_points_transactions x where x.transaction_key = 'festival:' || w.id::text || ':' || auth.uid()::text),
         (select count(distinct c.user_id)::integer from public.festival_checkins c where c.walk_id = w.id)
  from public.festival_walks w, today t
  where w.active and w.ends_on >= t.d - 7
  order by (t.d between w.starts_on and w.ends_on) desc, w.starts_on
  limit 20;
$$;

create or replace function public.get_festival_spots(p_walk_id uuid)
returns table (id uuid, name text, note text, latitude double precision, longitude double precision, radius_m integer,
               visited boolean, visited_today boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.name, s.note, s.latitude, s.longitude, s.radius_m,
         exists (select 1 from public.festival_checkins c where c.spot_id = s.id and c.user_id = auth.uid()),
         exists (select 1 from public.festival_checkins c where c.spot_id = s.id and c.user_id = auth.uid()
                  and c.visit_date = (now() at time zone 'Asia/Kolkata')::date)
  from public.festival_spots s
  where s.walk_id = p_walk_id and s.active
  order by s.sort, s.name;
$$;

-- Distance in metres between two points (haversine).
create or replace function public.festival_distance_m(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision
language sql
immutable
set search_path = ''
as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

create or replace function public.check_in_festival_spot(p_spot_id uuid, p_lat double precision, p_lng double precision, p_accuracy_m double precision)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_spot public.festival_spots%rowtype;
  v_walk public.festival_walks%rowtype;
  v_distance double precision;
  v_visits integer;
  v_awarded integer := 0;
begin
  if v_me is null then
    raise exception 'Authentication required.';
  end if;
  select * into v_spot from public.festival_spots where id = p_spot_id and active;
  if not found then
    raise exception 'Spot not found.';
  end if;
  select * into v_walk from public.festival_walks where id = v_spot.walk_id and active;
  if not found or v_today not between v_walk.starts_on and v_walk.ends_on then
    raise exception 'This festival walk is not on today.';
  end if;
  if exists (select 1 from public.festival_checkins where user_id = v_me and created_at > now() - interval '1 minute') then
    raise exception 'Wait a minute between check-ins.';
  end if;
  v_distance := public.festival_distance_m(p_lat, p_lng, v_spot.latitude, v_spot.longitude);
  if v_distance > v_spot.radius_m + least(greatest(coalesce(p_accuracy_m, 0), 0), 75) then
    return jsonb_build_object('ok', false, 'distance_m', round(v_distance));
  end if;

  if not v_walk.per_day and exists (select 1 from public.festival_checkins where spot_id = p_spot_id and user_id = v_me) then
    return jsonb_build_object('ok', true, 'already', true, 'visits', public.festival_progress(v_walk.id, v_me), 'points', 0);
  end if;

  insert into public.festival_checkins (walk_id, spot_id, user_id, visit_date)
  values (v_walk.id, p_spot_id, v_me, v_today)
  on conflict (spot_id, user_id, visit_date) do nothing;

  v_visits := public.festival_progress(v_walk.id, v_me);
  if v_visits >= v_walk.min_visits and v_walk.points > 0
     and not exists (select 1 from public.chalega_points_transactions
                     where transaction_key = 'festival:' || v_walk.id::text || ':' || v_me::text) then
    perform public.issue_internal_chalega_coins(
      v_me, v_walk.points, 'festival_walk', 'festival:' || v_walk.id::text || ':' || v_me::text,
      'Festival walk: ' || v_walk.title, 'festival_walk');
    v_awarded := v_walk.points;
  end if;
  return jsonb_build_object('ok', true, 'already', false, 'visits', v_visits, 'points', v_awarded);
end;
$$;

create or replace function public.admin_list_festival_walks()
returns table (id uuid, title text, description text, emoji text, starts_on date, ends_on date, min_visits integer,
               per_day boolean, points integer, active boolean, walkers integer, finished integer, spots jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admins only.';
  end if;
  return query
  select w.id, w.title, w.description, w.emoji, w.starts_on, w.ends_on, w.min_visits, w.per_day, w.points, w.active,
         (select count(distinct c.user_id)::integer from public.festival_checkins c where c.walk_id = w.id),
         (select count(*)::integer from public.chalega_points_transactions x where x.transaction_key like 'festival:' || w.id::text || ':%'),
         coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'note', s.note, 'latitude', s.latitude,
                                                        'longitude', s.longitude, 'radius_m', s.radius_m, 'active', s.active,
                                                        'checkins', (select count(*) from public.festival_checkins c where c.spot_id = s.id))
                                     order by s.sort, s.name)
                   from public.festival_spots s where s.walk_id = w.id), '[]'::jsonb)
  from public.festival_walks w
  order by w.starts_on desc
  limit 50;
end;
$$;

create or replace function public.admin_save_festival_walk(
  p_id uuid, p_title text, p_description text, p_emoji text, p_starts_on date, p_ends_on date,
  p_min_visits integer, p_per_day boolean, p_points integer, p_active boolean)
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
  if p_id is null then
    insert into public.festival_walks (title, description, emoji, starts_on, ends_on, min_visits, per_day, points, active)
    values (btrim(p_title), btrim(coalesce(p_description, '')), coalesce(nullif(btrim(p_emoji), ''), '🎉'),
            p_starts_on, p_ends_on, p_min_visits, p_per_day, p_points, p_active)
    returning id into v_id;
  else
    update public.festival_walks
       set title = btrim(p_title), description = btrim(coalesce(p_description, '')),
           emoji = coalesce(nullif(btrim(p_emoji), ''), '🎉'), starts_on = p_starts_on, ends_on = p_ends_on,
           min_visits = p_min_visits, per_day = p_per_day, points = p_points, active = p_active
     where id = p_id
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

create or replace function public.admin_save_festival_spot(
  p_id uuid, p_walk_id uuid, p_name text, p_note text, p_lat double precision, p_lng double precision,
  p_radius_m integer, p_active boolean)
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
  if p_id is null then
    insert into public.festival_spots (walk_id, name, note, latitude, longitude, radius_m, active, sort)
    values (p_walk_id, btrim(p_name), btrim(coalesce(p_note, '')), p_lat, p_lng, p_radius_m, p_active,
            coalesce((select max(sort) + 1 from public.festival_spots where walk_id = p_walk_id), 1))
    returning id into v_id;
  else
    update public.festival_spots
       set name = btrim(p_name), note = btrim(coalesce(p_note, '')), latitude = p_lat, longitude = p_lng,
           radius_m = p_radius_m, active = p_active
     where id = p_id
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'list_festival_walks()',
    'get_festival_spots(uuid)',
    'check_in_festival_spot(uuid, double precision, double precision, double precision)',
    'admin_list_festival_walks()',
    'admin_save_festival_walk(uuid, text, text, text, date, date, integer, boolean, integer, boolean)',
    'admin_save_festival_spot(uuid, uuid, text, text, double precision, double precision, integer, boolean)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
