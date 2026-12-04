-- Community challenges (Milestone 7).
--
-- Shared goals that anyone can join for the current week or month, such as
-- "Walk 50,000 steps this week". Everyone works towards their own target and
-- sees, together, how many people joined and how many finished. NOT YET
-- APPLIED: the app keeps it hidden until FEATURES.communityChallenges is
-- switched on (src/lib/features.ts).
--
-- How this differs from ward competitions (competitions, competition_*
-- tables): those are prize contests with categories, ranks and verification.
-- Challenges have no ranks, no prizes and no points, and they reuse data the
-- app already keeps: public.daily_steps and public.daily_health_checkins.
--
-- Challenges repeat. Each row is a template with a cadence (weekly or
-- monthly); the current period is worked out from today's date in Kolkata
-- (weeks start on Monday). Joining is per period, so a new week or month
-- starts fresh and nobody has to create new challenge rows by hand.
--
-- What other people can see: only totals. The number of people who joined,
-- how many finished, and the combined progress (shown only once at least 3
-- people joined, so one person's numbers can't be read from it). Never names
-- or anyone's own numbers.
--
-- Security model (same as the family circle in 20261204100000)
-- - RLS on, all table privileges revoked from anon and authenticated, no
--   policies: clients cannot read or write these tables directly.
-- - Every action is a SECURITY DEFINER function that checks auth.uid().
--   SECURITY DEFINER is needed because the totals add up other people's
--   steps and check-ins, which their own RLS policies (owner-only) rightly
--   block. The functions return only the totals listed above.
-- - Guests (anonymous users) cannot join.
-- - New challenges are added by an admin with SQL (insert into
--   public.chalega_challenges). There is no client function for that yet.

begin;

-- ===========================================================================
-- Tables
-- ===========================================================================

create table if not exists public.chalega_challenges (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),
  title        text not null check (char_length(btrim(title)) between 3 and 60),
  description  text not null default '' check (char_length(description) <= 300),
  -- steps:        total steps in the period
  -- active_days:  days in the period with steps at or above the person's goal
  -- checkin_days: days in the period with a health check-in
  metric       text not null check (metric in ('steps', 'active_days', 'checkin_days')),
  target       integer not null check (target > 0),
  cadence      text not null check (cadence in ('weekly', 'monthly')),
  icon         text not null default 'trophy' check (char_length(icon) between 1 and 40),
  active       boolean not null default true,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now()
);

create table if not exists public.chalega_challenge_members (
  challenge_id  uuid not null references public.chalega_challenges (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  -- First day of the week or month this membership is for.
  period_start  date not null,
  joined_at     timestamptz not null default now(),
  primary key (challenge_id, period_start, user_id)
);

create index if not exists chalega_challenge_members_user_idx
  on public.chalega_challenge_members (user_id, period_start);

alter table public.chalega_challenges         enable row level security;
alter table public.chalega_challenge_members  enable row level security;

revoke all on table public.chalega_challenges        from public, anon, authenticated;
revoke all on table public.chalega_challenge_members from public, anon, authenticated;

-- Starter challenges. Safe to run again: existing ones are left as they are.
insert into public.chalega_challenges (slug, title, description, metric, target, cadence, icon, sort_order)
values
  ('weekly-50k-steps', 'Walk 50,000 steps this week',
   'About 7,000 steps a day. Every walk counts, at home, at work or in the park.',
   'steps', 50000, 'weekly', 'walk', 10),
  ('weekly-5-active-days', 'Reach your step goal on 5 days',
   'Hit your own daily step goal on any 5 days this week.',
   'active_days', 5, 'weekly', 'flame', 20),
  ('monthly-200k-steps', 'Walk 200,000 steps this month',
   'A steady month of walking, about 6,500 steps a day.',
   'steps', 200000, 'monthly', 'trophy', 30),
  ('monthly-20-checkins', 'Check in on 20 days this month',
   'Do the 30-second daily health check-in on 20 days this month.',
   'checkin_days', 20, 'monthly', 'heart', 40)
on conflict (slug) do nothing;

-- ===========================================================================
-- Internal helpers (not callable by clients)
-- ===========================================================================

-- First day of the period that contains p_day (weeks start on Monday).
create or replace function public.chalega_challenge_period_start(p_cadence text, p_day date)
returns date
language sql
immutable
set search_path = ''
as $$
  select case p_cadence
           when 'weekly'  then date_trunc('week',  p_day::timestamp)::date
           when 'monthly' then date_trunc('month', p_day::timestamp)::date
         end;
$$;

-- Last day of the period that starts on p_start.
create or replace function public.chalega_challenge_period_end(p_cadence text, p_start date)
returns date
language sql
immutable
set search_path = ''
as $$
  select case p_cadence
           when 'weekly'  then p_start + 6
           when 'monthly' then (p_start + interval '1 month' - interval '1 day')::date
         end;
$$;

-- One person's progress for a metric between two dates (inclusive).
create or replace function public.chalega_challenge_progress(
  p_metric text, p_user_id uuid, p_start date, p_end date
)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select case p_metric
    when 'steps' then
      (select coalesce(sum(s.steps), 0)::bigint from public.daily_steps s
        where s.user_id = p_user_id and s.step_date between p_start and p_end)
    when 'active_days' then
      (select count(*)::bigint from public.daily_steps s
        where s.user_id = p_user_id and s.step_date between p_start and p_end
          and s.steps >= coalesce(
                (select nullif(p.daily_step_goal, 0) from public.profiles p where p.id = p_user_id),
                4000))
    when 'checkin_days' then
      (select count(distinct h.checkin_date)::bigint from public.daily_health_checkins h
        where h.user_id = p_user_id and h.checkin_date between p_start and p_end)
    else 0::bigint
  end;
$$;

revoke all on function public.chalega_challenge_period_start(text, date) from public, anon, authenticated;
revoke all on function public.chalega_challenge_period_end(text, date)   from public, anon, authenticated;
revoke all on function public.chalega_challenge_progress(text, uuid, date, date) from public, anon, authenticated;

-- ===========================================================================
-- Client functions
-- ===========================================================================

-- Active challenges for the current period, with the caller's own progress
-- and the community totals. community_progress is null until 3 people joined.
create or replace function public.challenge_list()
returns table (
  challenge_id uuid, slug text, title text, description text, metric text,
  target integer, cadence text, icon text,
  period_start date, period_end date, days_left integer,
  joined boolean, my_progress bigint,
  participants integer, finished integer, community_progress bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  cur as (
    select c.*,
           public.chalega_challenge_period_start(c.cadence, t.d) as p_start,
           t.d as today
      from public.chalega_challenges c, today t
     where c.active
  ),
  per as (
    select cur.*,
           public.chalega_challenge_period_end(cur.cadence, cur.p_start) as p_end
      from cur
  ),
  members as (
    select per.id as challenge_id,
           public.chalega_challenge_progress(per.metric, m.user_id, per.p_start, per.p_end) as progress
      from per
      join public.chalega_challenge_members m
        on m.challenge_id = per.id and m.period_start = per.p_start
  ),
  totals as (
    select mb.challenge_id,
           count(*)::integer as participants,
           count(*) filter (where mb.progress >= per.target)::integer as finished,
           sum(mb.progress)::bigint as community_progress
      from members mb
      join per on per.id = mb.challenge_id
     group by mb.challenge_id
  )
  select per.id, per.slug, per.title, per.description, per.metric,
         per.target, per.cadence, per.icon,
         per.p_start, per.p_end, (per.p_end - per.today)::integer,
         exists (select 1 from public.chalega_challenge_members m
                  where m.challenge_id = per.id and m.period_start = per.p_start
                    and m.user_id = auth.uid()),
         public.chalega_challenge_progress(per.metric, auth.uid(), per.p_start, per.p_end),
         coalesce(t.participants, 0),
         coalesce(t.finished, 0),
         case when coalesce(t.participants, 0) >= 3 then t.community_progress end
    from per
    left join totals t on t.challenge_id = per.id
   where auth.uid() is not null
   order by per.sort_order, per.title;
$$;

-- Join a challenge for the current period. Joining twice is fine.
create or replace function public.challenge_join(p_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cadence text;
begin
  if not public.chalega_is_registered_user() then
    raise exception 'Please create an account to join a challenge.';
  end if;

  select c.cadence into v_cadence
    from public.chalega_challenges c
   where c.id = p_challenge_id and c.active;
  if v_cadence is null then
    raise exception 'This challenge is not running any more.';
  end if;

  insert into public.chalega_challenge_members (challenge_id, user_id, period_start)
  values (p_challenge_id, auth.uid(),
          public.chalega_challenge_period_start(v_cadence, (now() at time zone 'Asia/Kolkata')::date))
  on conflict do nothing;
end;
$$;

-- Leave a challenge for the current period. Leaving when not joined is fine.
create or replace function public.challenge_leave(p_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Please sign in.';
  end if;

  delete from public.chalega_challenge_members m
   using public.chalega_challenges c
   where c.id = m.challenge_id
     and m.challenge_id = p_challenge_id
     and m.user_id = auth.uid()
     and m.period_start = public.chalega_challenge_period_start(
           c.cadence, (now() at time zone 'Asia/Kolkata')::date);
end;
$$;

-- ===========================================================================
-- Function permissions: signed-in users only
-- ===========================================================================

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.challenge_list()',
    'public.challenge_join(uuid)',
    'public.challenge_leave(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$$;

commit;

-- Make the new functions visible to the app's API straight away.
notify pgrst, 'reload schema';
