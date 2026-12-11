-- Wet streets: residents report waterlogged spots, neighbours confirm or clear.
--
-- DRAFT for review, not applied. Design: "Monsoon waterlogging reports:
-- design for June 2027" (Claude Doc). Planned: apply in February 2027 after
-- review, then switch on FEATURES.wetStreets in the app.
--
-- Security model (same as the bazaar price board)
-- - RLS on every table and all direct access revoked; everything goes
--   through SECURITY DEFINER functions with search_path = ''.
-- - Guests (anonymous users) can read open reports but cannot report or vote.
-- - Lists never show who reported or voted. Admins can see the reporter.
-- - "Today" means today in Kolkata (Asia/Kolkata), not UTC.
--
-- Rules (from the design)
-- - Location accuracy under 100 m, inside a KMC ward (find_kmc_ward_by_point).
-- - Stored location is rounded to 4 decimal places (about 11 m).
-- - A report within 75 m of an open one counts as a "still wet" vote on it.
-- - Votes only from within 300 m of the spot. One vote a person a report;
--   voting again replaces it.
-- - A report is open until 3 hours after its last "still wet", or until two
--   different people say "cleared" after that.
-- - Limits: 10 reports and 40 votes a person a day.
-- - Closed reports are deleted after 30 days; only ward-and-day counts stay.
--
-- Distances use the haversine formula on plain latitude and longitude, so
-- this needs no PostGIS beyond the existing ward lookup. At 75–300 m the
-- error is well under a metre.

begin;

-- ===========================================================================
-- Tables
-- ===========================================================================

create table if not exists public.chalega_waterlog_reports (
  id                uuid primary key default gen_random_uuid(),
  ward_id           integer not null,
  lat               double precision not null check (lat between 22.3 and 22.8),
  lng               double precision not null check (lng between 88.2 and 88.6),
  depth             text not null check (depth in ('ankle', 'knee', 'above_knee')),
  landmark          text check (landmark is null or char_length(landmark) between 1 and 80),
  reporter_id       uuid references auth.users (id) on delete set null,
  status            text not null default 'open' check (status in ('open', 'cleared', 'expired', 'hidden')),
  created_at        timestamptz not null default now(),
  last_confirmed_at timestamptz not null default now(),
  closed_at         timestamptz
);

create index if not exists chalega_waterlog_reports_open_idx
  on public.chalega_waterlog_reports (status, lat, lng);
create index if not exists chalega_waterlog_reports_ward_idx
  on public.chalega_waterlog_reports (ward_id, status);
create index if not exists chalega_waterlog_reports_reporter_idx
  on public.chalega_waterlog_reports (reporter_id, created_at);

create table if not exists public.chalega_waterlog_votes (
  report_id  uuid not null references public.chalega_waterlog_reports (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  still_wet  boolean not null,
  created_at timestamptz not null default now(),
  primary key (report_id, user_id)
);

create index if not exists chalega_waterlog_votes_user_idx
  on public.chalega_waterlog_votes (user_id, created_at);

-- Anonymous counts kept after reports are deleted, for the season review.
create table if not exists public.chalega_waterlog_ward_days (
  ward_id integer not null,
  day     date not null,
  reports integer not null default 0,
  primary key (ward_id, day)
);

alter table public.chalega_waterlog_reports   enable row level security;
alter table public.chalega_waterlog_votes     enable row level security;
alter table public.chalega_waterlog_ward_days enable row level security;

revoke all on table public.chalega_waterlog_reports   from anon, authenticated;
revoke all on table public.chalega_waterlog_votes     from anon, authenticated;
revoke all on table public.chalega_waterlog_ward_days from anon, authenticated;

-- ===========================================================================
-- Helpers (internal)
-- ===========================================================================

-- Metres between two points.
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

-- How long an unconfirmed report stays open.
create or replace function public.chalega_waterlog_open_for()
returns interval
language sql
immutable
set search_path = ''
as $$ select interval '3 hours' $$;

create or replace function public.chalega_waterlog_check_location(
  p_lat double precision, p_lng double precision, p_accuracy_m double precision
)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_lat is null or p_lng is null or p_lat not between 22.3 and 22.8 or p_lng not between 88.2 and 88.6 then
    raise exception 'This location is outside Kolkata.';
  end if;
  if p_accuracy_m is null or p_accuracy_m <= 0 or p_accuracy_m >= 100 then
    raise exception 'Your location is not accurate enough yet. Please wait a moment outdoors and try again.';
  end if;
end;
$$;

-- Records a vote and updates the report. Callers have already checked
-- the person, the limits and the distance.
create or replace function public.chalega_waterlog_apply_vote(p_report_id uuid, p_still_wet boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report public.chalega_waterlog_reports%rowtype;
  v_cleared integer;
begin
  insert into public.chalega_waterlog_votes (report_id, user_id, still_wet, created_at)
  values (p_report_id, auth.uid(), p_still_wet, now())
  on conflict (report_id, user_id)
  do update set still_wet = excluded.still_wet, created_at = now();

  if p_still_wet then
    update public.chalega_waterlog_reports
       set last_confirmed_at = now()
     where id = p_report_id
    returning * into v_report;
    return v_report.status;
  end if;

  select * into v_report from public.chalega_waterlog_reports where id = p_report_id;

  select count(*) into v_cleared
    from public.chalega_waterlog_votes v
   where v.report_id = p_report_id
     and not v.still_wet
     and v.created_at >= v_report.last_confirmed_at;

  if v_cleared >= 2 then
    update public.chalega_waterlog_reports
       set status = 'cleared', closed_at = now()
     where id = p_report_id and status = 'open'
    returning * into v_report;
  end if;

  return v_report.status;
end;
$$;

create or replace function public.chalega_waterlog_votes_today()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
    from public.chalega_waterlog_votes v
   where v.user_id = auth.uid()
     and (v.created_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date;
$$;

-- ===========================================================================
-- Report a wet street
-- ===========================================================================

create or replace function public.waterlog_report(
  p_lat        double precision,
  p_lng        double precision,
  p_accuracy_m double precision,
  p_depth      text,
  p_landmark   text default null
)
returns table (report_id uuid, merged boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lat      double precision := round(p_lat::numeric, 4)::double precision;
  v_lng      double precision := round(p_lng::numeric, 4)::double precision;
  v_ward     integer;
  v_existing uuid;
  v_landmark text := nullif(btrim(coalesce(p_landmark, '')), '');
  v_today    date := (now() at time zone 'Asia/Kolkata')::date;
  v_id       uuid;
begin
  if not public.chalega_is_registered_user() then
    raise exception 'Please create an account to report wet streets.';
  end if;

  perform public.chalega_waterlog_check_location(p_lat, p_lng, p_accuracy_m);

  if p_depth is null or p_depth not in ('ankle', 'knee', 'above_knee') then
    raise exception 'Please choose how deep the water is.';
  end if;

  if v_landmark is not null and char_length(v_landmark) > 80 then
    raise exception 'Please keep the landmark under 80 characters.';
  end if;

  select w.ward_id into v_ward from public.find_kmc_ward_by_point(p_lat, p_lng) w;
  if v_ward is null then
    raise exception 'This spot is outside the KMC wards.';
  end if;

  -- An open report within 75 m: count this as a "still wet" vote on it.
  select r.id into v_existing
    from public.chalega_waterlog_reports r
   where r.status = 'open'
     and r.last_confirmed_at > now() - public.chalega_waterlog_open_for()
     and r.lat between p_lat - 0.001 and p_lat + 0.001
     and r.lng between p_lng - 0.001 and p_lng + 0.001
     and public.chalega_distance_m(r.lat, r.lng, p_lat, p_lng) <= 75
   order by public.chalega_distance_m(r.lat, r.lng, p_lat, p_lng)
   limit 1;

  if v_existing is not null then
    if public.chalega_waterlog_votes_today() >= 40 then
      raise exception 'Thank you! You have confirmed the most reports for today.';
    end if;
    perform public.chalega_waterlog_apply_vote(v_existing, true);
    update public.chalega_waterlog_reports
       set depth = p_depth, landmark = coalesce(landmark, v_landmark)
     where id = v_existing;
    return query select v_existing, true;
    return;
  end if;

  if (select count(*) from public.chalega_waterlog_reports r
       where r.reporter_id = auth.uid()
         and (r.created_at at time zone 'Asia/Kolkata')::date = v_today) >= 10 then
    raise exception 'Thank you! You have reported the most wet streets for today.';
  end if;

  insert into public.chalega_waterlog_reports (ward_id, lat, lng, depth, landmark, reporter_id)
  values (v_ward, v_lat, v_lng, p_depth, v_landmark, auth.uid())
  returning id into v_id;

  insert into public.chalega_waterlog_ward_days (ward_id, day, reports)
  values (v_ward, v_today, 1)
  on conflict (ward_id, day) do update set reports = public.chalega_waterlog_ward_days.reports + 1;

  return query select v_id, false;
end;
$$;

-- ===========================================================================
-- Still wet / cleared
-- ===========================================================================

create or replace function public.waterlog_vote(
  p_report_id  uuid,
  p_lat        double precision,
  p_lng        double precision,
  p_accuracy_m double precision,
  p_still_wet  boolean
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report public.chalega_waterlog_reports%rowtype;
begin
  if not public.chalega_is_registered_user() then
    raise exception 'Please create an account to confirm wet streets.';
  end if;

  if p_still_wet is null then
    raise exception 'Please choose still wet or cleared.';
  end if;

  perform public.chalega_waterlog_check_location(p_lat, p_lng, p_accuracy_m);

  select * into v_report
    from public.chalega_waterlog_reports r
   where r.id = p_report_id
     and r.status = 'open'
     and r.last_confirmed_at > now() - public.chalega_waterlog_open_for();
  if not found then
    raise exception 'This report has already closed.';
  end if;

  if public.chalega_distance_m(v_report.lat, v_report.lng, p_lat, p_lng) > 300 then
    raise exception 'You need to be near this spot (within 300 m) to confirm it.';
  end if;

  if public.chalega_waterlog_votes_today() >= 40 then
    raise exception 'Thank you! You have confirmed the most reports for today.';
  end if;

  return public.chalega_waterlog_apply_vote(p_report_id, p_still_wet);
end;
$$;

-- ===========================================================================
-- Open reports near a point (within 3 km) or in a ward
-- ===========================================================================

create or replace function public.waterlog_nearby(
  p_lat     double precision default null,
  p_lng     double precision default null,
  p_ward_id integer default null
)
returns table (
  id uuid, ward_id integer, lat double precision, lng double precision,
  depth text, landmark text, created_at timestamptz, last_confirmed_at timestamptz,
  people integer, confirmed boolean, distance_m integer, my_vote text
)
language sql
stable
security definer
set search_path = ''
as $$
  with open_reports as (
    select r.*,
           -- Everyone who has said "still wet", counting the reporter.
           (select count(distinct x.uid)::integer from (
              select r.reporter_id as uid where r.reporter_id is not null
              union
              select v.user_id from public.chalega_waterlog_votes v
               where v.report_id = r.id and v.still_wet
            ) x) as people
      from public.chalega_waterlog_reports r
     where r.status = 'open'
       and r.last_confirmed_at > now() - public.chalega_waterlog_open_for()
       and auth.uid() is not null
       and (
         (p_lat is not null and p_lng is not null
          and r.lat between p_lat - 0.03 and p_lat + 0.03
          and r.lng between p_lng - 0.03 and p_lng + 0.03
          and public.chalega_distance_m(r.lat, r.lng, p_lat, p_lng) <= 3000)
         or (p_lat is null and p_ward_id is not null and r.ward_id = p_ward_id)
       )
  )
  select o.id, o.ward_id, o.lat, o.lng, o.depth, o.landmark, o.created_at, o.last_confirmed_at,
         o.people,
         o.people >= 2,
         case when p_lat is not null and p_lng is not null
              then round(public.chalega_distance_m(o.lat, o.lng, p_lat, p_lng))::integer end,
         (select case when v.still_wet then 'still_wet' else 'cleared' end
            from public.chalega_waterlog_votes v
           where v.report_id = o.id and v.user_id = auth.uid())
    from open_reports o
   order by case when p_lat is not null then public.chalega_distance_m(o.lat, o.lng, p_lat, p_lng) end,
            o.last_confirmed_at desc
   limit 100;
$$;

-- ===========================================================================
-- Admin
-- ===========================================================================

create or replace function public.admin_waterlog_list(p_status text default 'open')
returns table (
  id uuid, ward_id integer, lat double precision, lng double precision, depth text, landmark text,
  reporter_id uuid, status text, created_at timestamptz, last_confirmed_at timestamptz, votes integer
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
    select r.id, r.ward_id, r.lat, r.lng, r.depth, r.landmark, r.reporter_id, r.status,
           r.created_at, r.last_confirmed_at,
           (select count(*)::integer from public.chalega_waterlog_votes v where v.report_id = r.id)
      from public.chalega_waterlog_reports r
     where p_status is null or r.status = p_status
     order by r.created_at desc
     limit 500;
end;
$$;

create or replace function public.admin_waterlog_hide(p_report_id uuid, p_hide boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required';
  end if;
  update public.chalega_waterlog_reports
     set status = case when p_hide then 'hidden' else 'open' end,
         closed_at = case when p_hide then now() else null end,
         last_confirmed_at = case when p_hide then last_confirmed_at else now() end
   where id = p_report_id;
  if not found then
    raise exception 'Report not found.';
  end if;
end;
$$;

-- ===========================================================================
-- Housekeeping (pg_cron): close stale reports, delete old ones
-- ===========================================================================

create or replace function public.waterlog_housekeeping()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.chalega_waterlog_reports
     set status = 'expired', closed_at = now()
   where status = 'open'
     and last_confirmed_at <= now() - public.chalega_waterlog_open_for();

  delete from public.chalega_waterlog_reports
   where status <> 'open'
     and closed_at < now() - interval '30 days';
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if not exists (select 1 from cron.job where jobname = 'chalega-waterlog-housekeeping') then
      perform cron.schedule('chalega-waterlog-housekeeping', '*/10 * * * *', 'select public.waterlog_housekeeping();');
    end if;
  end if;
end
$$;

-- ===========================================================================
-- Function permissions
-- ===========================================================================

do $$
declare
  f text;
begin
  -- Internal helpers: nobody calls these directly.
  foreach f in array array[
    'public.chalega_distance_m(double precision, double precision, double precision, double precision)',
    'public.chalega_waterlog_open_for()',
    'public.chalega_waterlog_check_location(double precision, double precision, double precision)',
    'public.chalega_waterlog_apply_vote(uuid, boolean)',
    'public.chalega_waterlog_votes_today()',
    'public.waterlog_housekeeping()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;

  -- Signed-in users (guests can read; the functions refuse their writes).
  foreach f in array array[
    'public.waterlog_report(double precision, double precision, double precision, text, text)',
    'public.waterlog_vote(uuid, double precision, double precision, double precision, boolean)',
    'public.waterlog_nearby(double precision, double precision, integer)',
    'public.admin_waterlog_list(text)',
    'public.admin_waterlog_hide(uuid, boolean)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$$;

commit;
