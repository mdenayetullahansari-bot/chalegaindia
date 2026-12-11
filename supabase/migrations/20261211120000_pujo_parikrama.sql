-- Pujo Parikrama: Durga Puja walking challenge (check-ins at pandals on foot,
-- para teams and ward boards).
--
-- DRAFT for review, not applied. Design: "Pujo Parikrama: design for Durga
-- Puja 2027" (Claude Doc). Planned: apply in July 2027 after review, test at
-- the Janmashtami dry run (25 August), open joining at Mahalaya
-- (29 September), check-ins Shashthi to Nabami (5–9 October).
--
-- Security model (same as the bazaar board and wet streets)
-- - RLS on every table and all direct access revoked; everything goes
--   through SECURITY DEFINER functions with search_path = ''.
-- - Guests cannot join. Joining needs a ward on the profile (Find my ward).
-- - Coordinates sent with a check-in are used for the checks and not kept.
-- - Boards show ward and team totals only, never people. Under-18s and
--   people an admin removed are left out of the boards; their own card
--   still counts everything.
-- - "Today" means today in Kolkata (Asia/Kolkata), not UTC.
--
-- Check-in rules (from the design)
-- - Within the year's check-in dates, joined, accuracy under 100 m.
-- - Within 150 m of a listed, active pandal; once per pandal per year.
-- - Since the previous check-in, enough time to walk the straight-line
--   distance at 7 km/h (so a car or metro hop doesn't count).
-- - At most 25 check-ins a day.
-- - 10 points a check-in, at most 100 points a day, through the existing
--   points ledger (chalega_points_transactions, unique transaction_key).

begin;

-- ===========================================================================
-- Tables
-- ===========================================================================

-- One row per year: when joining opens and when check-ins count.
create table if not exists public.chalega_parikrama_years (
  year          integer primary key check (year between 2026 and 2100),
  joins_from    date not null,
  checkins_from date not null,
  checkins_to   date not null,
  check (joins_from <= checkins_from and checkins_from <= checkins_to)
);

insert into public.chalega_parikrama_years (year, joins_from, checkins_from, checkins_to)
values (2027, date '2027-09-29', date '2027-10-05', date '2027-10-09')
on conflict (year) do nothing;

create table if not exists public.chalega_parikrama_pandals (
  id         uuid primary key default gen_random_uuid(),
  year       integer not null references public.chalega_parikrama_years (year),
  name_en    text not null check (char_length(name_en) between 2 and 120),
  name_bn    text not null check (char_length(name_bn) between 2 and 120),
  ward_id    integer not null,
  lat        double precision not null check (lat between 22.3 and 22.8),
  lng        double precision not null check (lng between 88.2 and 88.6),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists chalega_parikrama_pandals_geo_idx
  on public.chalega_parikrama_pandals (year, active, lat, lng);

create table if not exists public.chalega_parikrama_teams (
  id         uuid primary key default gen_random_uuid(),
  year       integer not null references public.chalega_parikrama_years (year),
  name       text not null check (char_length(name) between 3 and 40),
  code       text not null unique,
  owner_id   uuid references auth.users (id) on delete set null,
  -- Team names appear on boards only after an admin approves them.
  status     text not null default 'pending' check (status in ('pending', 'approved', 'hidden')),
  created_at timestamptz not null default now()
);

create table if not exists public.chalega_parikrama_participants (
  user_id             uuid not null references auth.users (id) on delete cascade,
  year                integer not null references public.chalega_parikrama_years (year),
  ward_id             integer not null,
  team_id             uuid references public.chalega_parikrama_teams (id) on delete set null,
  removed_from_boards boolean not null default false,
  joined_at           timestamptz not null default now(),
  primary key (user_id, year)
);

create index if not exists chalega_parikrama_participants_team_idx
  on public.chalega_parikrama_participants (team_id);
create index if not exists chalega_parikrama_participants_ward_idx
  on public.chalega_parikrama_participants (year, ward_id);

create table if not exists public.chalega_parikrama_checkins (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  year          integer not null,
  pandal_id     uuid not null references public.chalega_parikrama_pandals (id),
  checked_in_at timestamptz not null default now(),
  points        integer not null default 0 check (points between 0 and 10),
  unique (user_id, pandal_id)
);

create index if not exists chalega_parikrama_checkins_user_idx
  on public.chalega_parikrama_checkins (user_id, checked_in_at desc);
create index if not exists chalega_parikrama_checkins_year_idx
  on public.chalega_parikrama_checkins (year, user_id);

alter table public.chalega_parikrama_years        enable row level security;
alter table public.chalega_parikrama_pandals      enable row level security;
alter table public.chalega_parikrama_teams        enable row level security;
alter table public.chalega_parikrama_participants enable row level security;
alter table public.chalega_parikrama_checkins     enable row level security;

revoke all on table public.chalega_parikrama_years        from anon, authenticated;
revoke all on table public.chalega_parikrama_pandals      from anon, authenticated;
revoke all on table public.chalega_parikrama_teams        from anon, authenticated;
revoke all on table public.chalega_parikrama_participants from anon, authenticated;
revoke all on table public.chalega_parikrama_checkins     from anon, authenticated;

-- ===========================================================================
-- Helpers (internal)
-- ===========================================================================

-- Metres between two points (haversine). Also defined by the wet streets
-- migration; create or replace keeps one copy whichever runs first.
create or replace function public.chalega_distance_m(
  p_lat1 double precision, p_lng1 double precision,
  p_lat2 double precision, p_lng2 double precision
)
returns double precision
language sql
immutable
set search_path = ''
as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(p_lat2 - p_lat1) / 2), 2)
    + cos(radians(p_lat1)) * cos(radians(p_lat2)) * power(sin(radians(p_lng2 - p_lng1) / 2), 2)
  ));
$$;

create or replace function public.chalega_kolkata_today()
returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

-- A new, unused team code: 6 characters from 32 easy-to-read symbols.
create or replace function public.chalega_parikrama_new_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  loop
    select string_agg(substr(v_alphabet, 1 + (get_byte(b, i) % 32), 1), '')
      into v_code
      from (select extensions.gen_random_bytes(6) as b) r, generate_series(0, 5) i;
    exit when not exists (select 1 from public.chalega_parikrama_teams t where t.code = v_code);
  end loop;
  return v_code;
end;
$$;

-- ===========================================================================
-- Joining and teams
-- ===========================================================================

create or replace function public.parikrama_join(p_year integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_year  public.chalega_parikrama_years%rowtype;
  v_ward  integer;
begin
  if not public.chalega_is_registered_user() then
    raise exception 'Please create an account to join Pujo Parikrama.';
  end if;

  select * into v_year from public.chalega_parikrama_years y where y.year = p_year;
  if not found then
    raise exception 'Pujo Parikrama is not set up for this year.';
  end if;
  if public.chalega_kolkata_today() < v_year.joins_from then
    raise exception 'Joining opens on %.', to_char(v_year.joins_from, 'FMDD Mon YYYY');
  end if;
  if public.chalega_kolkata_today() > v_year.checkins_to then
    raise exception 'Pujo Parikrama is over for this year.';
  end if;

  select p.ward_id into v_ward from public.profiles p where p.id = auth.uid();
  if v_ward is null then
    raise exception 'Please set your ward first (More → Find my ward), so your walking counts for it.';
  end if;

  insert into public.chalega_parikrama_participants (user_id, year, ward_id)
  values (auth.uid(), p_year, v_ward)
  on conflict (user_id, year) do nothing;
end;
$$;

-- Creates a team, puts its creator in it, and returns the code to share.
create or replace function public.parikrama_create_team(p_year integer, p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_team uuid;
  v_code text;
begin
  if not exists (select 1 from public.chalega_parikrama_participants x
                  where x.user_id = auth.uid() and x.year = p_year) then
    raise exception 'Join Pujo Parikrama first.';
  end if;
  if char_length(v_name) not between 3 and 40 then
    raise exception 'Please give your team a name of 3 to 40 characters.';
  end if;
  if (select count(*) from public.chalega_parikrama_teams t
       where t.owner_id = auth.uid() and t.year = p_year) >= 3 then
    raise exception 'You have already made 3 teams this year.';
  end if;

  v_code := public.chalega_parikrama_new_code();
  insert into public.chalega_parikrama_teams (year, name, code, owner_id)
  values (p_year, v_name, v_code, auth.uid())
  returning id into v_team;

  update public.chalega_parikrama_participants
     set team_id = v_team
   where user_id = auth.uid() and year = p_year;

  return v_code;
end;
$$;

-- Joins (or moves to) the team with this code. A team holds at most 10 people.
create or replace function public.parikrama_join_team(p_year integer, p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team public.chalega_parikrama_teams%rowtype;
begin
  if not exists (select 1 from public.chalega_parikrama_participants x
                  where x.user_id = auth.uid() and x.year = p_year) then
    raise exception 'Join Pujo Parikrama first.';
  end if;

  select * into v_team
    from public.chalega_parikrama_teams t
   where t.code = upper(btrim(coalesce(p_code, ''))) and t.year = p_year and t.status <> 'hidden'
   for update;
  if not found then
    raise exception 'No team has this code. Please check it.';
  end if;

  if (select count(*) from public.chalega_parikrama_participants x
       where x.team_id = v_team.id and x.user_id <> auth.uid()) >= 10 then
    raise exception 'This team is full (10 people).';
  end if;

  update public.chalega_parikrama_participants
     set team_id = v_team.id
   where user_id = auth.uid() and year = p_year;

  return v_team.name;
end;
$$;

create or replace function public.parikrama_leave_team(p_year integer)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.chalega_parikrama_participants
     set team_id = null
   where user_id = auth.uid() and year = p_year;
$$;

-- ===========================================================================
-- Pandals near a point, with whether the caller has checked in
-- ===========================================================================

create or replace function public.parikrama_pandals_near(
  p_year integer, p_lat double precision, p_lng double precision
)
returns table (
  id uuid, name_en text, name_bn text, ward_id integer,
  lat double precision, lng double precision, distance_m integer, visited boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, d.name_en, d.name_bn, d.ward_id, d.lat, d.lng,
         round(public.chalega_distance_m(d.lat, d.lng, p_lat, p_lng))::integer,
         exists (select 1 from public.chalega_parikrama_checkins c
                  where c.pandal_id = d.id and c.user_id = auth.uid())
    from public.chalega_parikrama_pandals d
   where d.year = p_year and d.active
     and auth.uid() is not null
     and d.lat between p_lat - 0.03 and p_lat + 0.03
     and d.lng between p_lng - 0.03 and p_lng + 0.03
     and public.chalega_distance_m(d.lat, d.lng, p_lat, p_lng) <= 3000
   order by public.chalega_distance_m(d.lat, d.lng, p_lat, p_lng)
   limit 60;
$$;

-- ===========================================================================
-- Check in
-- ===========================================================================

create or replace function public.parikrama_check_in(
  p_pandal_id  uuid,
  p_lat        double precision,
  p_lng        double precision,
  p_accuracy_m double precision
)
returns table (checkin_id uuid, points integer, visited_total integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_radius_m      constant double precision := 150;
  c_walk_mps      constant double precision := 7000.0 / 3600.0;  -- 7 km/h
  c_max_per_day   constant integer := 25;
  c_points_each   constant integer := 10;
  c_points_day    constant integer := 100;
  v_pandal        public.chalega_parikrama_pandals%rowtype;
  v_year          public.chalega_parikrama_years%rowtype;
  v_today         date := public.chalega_kolkata_today();
  v_last          record;
  v_needed_s      double precision;
  v_points        integer := 0;
  v_points_today  integer;
  v_balance       integer;
  v_id            uuid;
begin
  if not public.chalega_is_registered_user() then
    raise exception 'Please create an account to check in.';
  end if;

  select * into v_pandal from public.chalega_parikrama_pandals d where d.id = p_pandal_id and d.active;
  if not found then
    raise exception 'This pandal is not on the list.';
  end if;

  select * into v_year from public.chalega_parikrama_years y where y.year = v_pandal.year;
  if v_today not between v_year.checkins_from and v_year.checkins_to then
    raise exception 'Check-ins count from % to %.',
      to_char(v_year.checkins_from, 'FMDD Mon'), to_char(v_year.checkins_to, 'FMDD Mon YYYY');
  end if;

  if not exists (select 1 from public.chalega_parikrama_participants x
                  where x.user_id = auth.uid() and x.year = v_pandal.year) then
    raise exception 'Join Pujo Parikrama first.';
  end if;

  if p_lat is null or p_lng is null or p_accuracy_m is null or p_accuracy_m <= 0 or p_accuracy_m >= 100 then
    raise exception 'Your location is not accurate enough yet. Please wait a moment and try again.';
  end if;

  if public.chalega_distance_m(v_pandal.lat, v_pandal.lng, p_lat, p_lng) > c_radius_m then
    raise exception 'You need to be at the pandal (within 150 m) to check in.';
  end if;

  -- One person's check-ins happen one at a time (the speed and daily rules read them).
  perform 1 from public.profiles p where p.id = auth.uid() for update;

  if exists (select 1 from public.chalega_parikrama_checkins c
              where c.user_id = auth.uid() and c.pandal_id = p_pandal_id) then
    raise exception 'You have already checked in at this pandal.';
  end if;

  if (select count(*) from public.chalega_parikrama_checkins c
       where c.user_id = auth.uid()
         and (c.checked_in_at at time zone 'Asia/Kolkata')::date = v_today) >= c_max_per_day then
    raise exception 'That is 25 pandals today. Wonderful! Rest now and carry on tomorrow.';
  end if;

  -- Walking speed rule, against the previous check-in.
  select c.checked_in_at, d.lat, d.lng into v_last
    from public.chalega_parikrama_checkins c
    join public.chalega_parikrama_pandals d on d.id = c.pandal_id
   where c.user_id = auth.uid() and c.year = v_pandal.year
   order by c.checked_in_at desc
   limit 1;
  if found then
    v_needed_s := public.chalega_distance_m(v_last.lat, v_last.lng, v_pandal.lat, v_pandal.lng) / c_walk_mps;
    if extract(epoch from (now() - v_last.checked_in_at)) < v_needed_s then
      raise exception 'That was quicker than walking. Pujo Parikrama counts pandals reached on foot; try again in % minutes.',
        ceil((v_needed_s - extract(epoch from (now() - v_last.checked_in_at))) / 60)::integer;
    end if;
  end if;

  select coalesce(sum(c.points), 0) into v_points_today
    from public.chalega_parikrama_checkins c
   where c.user_id = auth.uid()
     and (c.checked_in_at at time zone 'Asia/Kolkata')::date = v_today;
  v_points := greatest(0, least(c_points_each, c_points_day - v_points_today));

  insert into public.chalega_parikrama_checkins (user_id, year, pandal_id, points)
  values (auth.uid(), v_pandal.year, p_pandal_id, v_points)
  returning id into v_id;

  if v_points > 0 then
    update public.profiles p
       set points = coalesce(p.points, 0) + v_points
     where p.id = auth.uid()
    returning p.points into v_balance;

    insert into public.chalega_points_transactions (
      user_id, amount, balance_after, transaction_type, transaction_key, description
    )
    values (
      auth.uid(), v_points, v_balance, 'parikrama_checkin',
      'parikrama_checkin:' || v_id::text, 'Pujo Parikrama check-in'
    );
  end if;

  return query
    select v_id, v_points,
           (select count(*)::integer from public.chalega_parikrama_checkins c
             where c.user_id = auth.uid() and c.year = v_pandal.year);
end;
$$;

-- ===========================================================================
-- My card and the boards
-- ===========================================================================

create or replace function public.parikrama_my_card(p_year integer)
returns table (
  joined boolean, ward_id integer, team_name text, team_code text, team_status text,
  visited integer, visited_today integer, points_today integer,
  joins_from date, checkins_from date, checkins_to date
)
language sql
stable
security definer
set search_path = ''
as $$
  select x.user_id is not null,
         x.ward_id,
         t.name,
         t.code,
         t.status,
         (select count(*)::integer from public.chalega_parikrama_checkins c
           where c.user_id = auth.uid() and c.year = p_year),
         (select count(*)::integer from public.chalega_parikrama_checkins c
           where c.user_id = auth.uid() and c.year = p_year
             and (c.checked_in_at at time zone 'Asia/Kolkata')::date = public.chalega_kolkata_today()),
         (select coalesce(sum(c.points), 0)::integer from public.chalega_parikrama_checkins c
           where c.user_id = auth.uid() and c.year = p_year
             and (c.checked_in_at at time zone 'Asia/Kolkata')::date = public.chalega_kolkata_today()),
         y.joins_from, y.checkins_from, y.checkins_to
    from public.chalega_parikrama_years y
    left join public.chalega_parikrama_participants x
      on x.year = y.year and x.user_id = auth.uid()
    left join public.chalega_parikrama_teams t
      on t.id = x.team_id
   where y.year = p_year and auth.uid() is not null;
$$;

-- Ward board and team board: check-ins per counted participant. Wards need at
-- least 3 counted participants and teams at least 3 counted members (and an
-- approved name) to appear, so no one can be picked out.
create or replace function public.parikrama_boards(p_year integer)
returns table (
  board text, ward_id integer, team_name text,
  participants integer, checkins integer, per_person numeric, rank integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with counted as (
    select x.user_id, x.ward_id, x.team_id
      from public.chalega_parikrama_participants x
      join public.profiles p on p.id = x.user_id
     where x.year = p_year
       and not x.removed_from_boards
       and coalesce(p.age, 99) >= 18
  ),
  per_user as (
    select u.user_id, u.ward_id, u.team_id,
           (select count(*) from public.chalega_parikrama_checkins c
             where c.user_id = u.user_id and c.year = p_year) as n
      from counted u
  ),
  wards as (
    select 'ward'::text as board, w.ward_id, null::text as team_name,
           count(*)::integer as participants, sum(w.n)::integer as checkins,
           round(sum(w.n)::numeric / count(*), 2) as per_person
      from per_user w
     group by w.ward_id
    having count(*) >= 3
  ),
  teams as (
    select 'team'::text, null::integer, t.name,
           count(*)::integer, sum(m.n)::integer,
           round(sum(m.n)::numeric / count(*), 2)
      from per_user m
      join public.chalega_parikrama_teams t on t.id = m.team_id and t.status = 'approved'
     group by t.id, t.name
    having count(*) >= 3
  )
  select b.*, (rank() over (partition by b.board order by b.per_person desc))::integer
    from (select * from wards union all select * from teams) b
   where auth.uid() is not null
   order by b.board desc, 7;
$$;

-- ===========================================================================
-- Admin
-- ===========================================================================

create or replace function public.admin_parikrama_save_pandal(
  p_id uuid, p_year integer, p_name_en text, p_name_bn text,
  p_lat double precision, p_lng double precision, p_active boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ward integer;
  v_id   uuid;
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required';
  end if;

  select w.ward_id into v_ward from public.find_kmc_ward_by_point(p_lat, p_lng) w;
  if v_ward is null then
    raise exception 'This pin is outside the KMC wards.';
  end if;

  if p_id is null then
    insert into public.chalega_parikrama_pandals (year, name_en, name_bn, ward_id, lat, lng, active)
    values (p_year, btrim(p_name_en), btrim(p_name_bn), v_ward, p_lat, p_lng, coalesce(p_active, true))
    returning id into v_id;
  else
    update public.chalega_parikrama_pandals
       set name_en = btrim(p_name_en), name_bn = btrim(p_name_bn), ward_id = v_ward,
           lat = p_lat, lng = p_lng, active = coalesce(p_active, true), updated_at = now()
     where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'Pandal not found.';
    end if;
  end if;
  return v_id;
end;
$$;

-- Every pandal of the year, active or not, with how many check-ins it has.
create or replace function public.admin_parikrama_pandals(p_year integer)
returns table (
  id uuid, name_en text, name_bn text, ward_id integer, lat double precision, lng double precision,
  active boolean, checkins integer, updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required';
  end if;
  return query
    select d.id, d.name_en, d.name_bn, d.ward_id, d.lat, d.lng, d.active,
           (select count(*)::integer from public.chalega_parikrama_checkins c where c.pandal_id = d.id),
           d.updated_at
      from public.chalega_parikrama_pandals d
     where d.year = p_year
     order by d.ward_id, d.name_en;
end;
$$;

create or replace function public.admin_parikrama_teams(p_year integer)
returns table (id uuid, name text, code text, status text, members integer, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required';
  end if;
  return query
    select t.id, t.name, t.code, t.status,
           (select count(*)::integer from public.chalega_parikrama_participants x where x.team_id = t.id),
           t.created_at
      from public.chalega_parikrama_teams t
     where t.year = p_year
     order by (t.status = 'pending') desc, t.created_at desc;
end;
$$;

create or replace function public.admin_parikrama_set_team_status(p_team_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required';
  end if;
  if p_status not in ('pending', 'approved', 'hidden') then
    raise exception 'Invalid status.';
  end if;
  update public.chalega_parikrama_teams set status = p_status where id = p_team_id;
  if not found then
    raise exception 'Team not found.';
  end if;
end;
$$;

-- Keeps the person's own history; only takes them off (or back on) the boards.
create or replace function public.admin_parikrama_set_on_boards(p_user_id uuid, p_year integer, p_on_boards boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required';
  end if;
  update public.chalega_parikrama_participants
     set removed_from_boards = not p_on_boards
   where user_id = p_user_id and year = p_year;
  if not found then
    raise exception 'This person has not joined that year.';
  end if;
end;
$$;

-- For the dry run and for next year: dates are data, not code.
create or replace function public.admin_parikrama_set_dates(
  p_year integer, p_joins_from date, p_checkins_from date, p_checkins_to date
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required';
  end if;
  insert into public.chalega_parikrama_years (year, joins_from, checkins_from, checkins_to)
  values (p_year, p_joins_from, p_checkins_from, p_checkins_to)
  on conflict (year) do update
    set joins_from = excluded.joins_from,
        checkins_from = excluded.checkins_from,
        checkins_to = excluded.checkins_to;
end;
$$;

-- ===========================================================================
-- Function permissions
-- ===========================================================================

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.chalega_distance_m(double precision, double precision, double precision, double precision)',
    'public.chalega_kolkata_today()',
    'public.chalega_parikrama_new_code()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;

  foreach f in array array[
    'public.parikrama_join(integer)',
    'public.parikrama_create_team(integer, text)',
    'public.parikrama_join_team(integer, text)',
    'public.parikrama_leave_team(integer)',
    'public.parikrama_pandals_near(integer, double precision, double precision)',
    'public.parikrama_check_in(uuid, double precision, double precision, double precision)',
    'public.parikrama_my_card(integer)',
    'public.parikrama_boards(integer)',
    'public.admin_parikrama_save_pandal(uuid, integer, text, text, double precision, double precision, boolean)',
    'public.admin_parikrama_pandals(integer)',
    'public.admin_parikrama_teams(integer)',
    'public.admin_parikrama_set_team_status(uuid, text)',
    'public.admin_parikrama_set_on_boards(uuid, integer, boolean)',
    'public.admin_parikrama_set_dates(integer, date, date, date)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$$;

commit;
