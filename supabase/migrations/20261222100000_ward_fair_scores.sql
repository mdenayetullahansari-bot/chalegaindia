-- Fair Score: one fair leaderboard per ward for every age.
--
-- A walker's score is their average daily steps over the last 7 days (India
-- time, today included) as a percentage of the healthy target for their age.
-- Targets follow the Lancet Public Health 2022 meta-analysis of 15 cohorts
-- (Paluch et al.): the benefit levels off at 8,000–10,000 steps a day under 60
-- and 6,000–8,000 at 60 and over. So a 74-year-old walking 6,600 steps scores
-- 110% and beats a 25-year-old walking 8,000 (89%).
--
-- People without an age on their profile use the 31–50 target and show as
-- "Open". Names are shortened to the first name and an initial. Only people
-- in the caller's own ward are listed; a caller with no ward set sees all of
-- Kolkata (is_citywide), so the board is never empty while wards fill in.

create or replace function public.health_step_target(p_age integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_age is null then 8000
    when p_age <= 30 then 9000
    when p_age <= 50 then 8000
    when p_age <= 70 then 7000
    else 6000
  end;
$$;

drop function if exists public.get_ward_fair_scores();

create function public.get_ward_fair_scores()
returns table (
  rank integer,
  display_name text,
  age_group text,
  average_steps integer,
  target_steps integer,
  score integer,
  is_me boolean,
  is_citywide boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select (select p.ward_id from public.profiles p where p.id = auth.uid()) as ward_id
    where auth.uid() is not null
  ),
  today as (
    select (now() at time zone 'Asia/Kolkata')::date as d
  ),
  walkers as (
    select
      p.id,
      p.full_name,
      p.age,
      (sum(ds.steps)::numeric / 7) as avg_steps,
      public.health_step_target(p.age) as target
    from public.profiles p
    cross join me
    join public.daily_steps ds on ds.user_id = p.id
    cross join today
    where ds.step_date between today.d - 6 and today.d
      and (me.ward_id is null or p.ward_id = me.ward_id)
      and (p.age is null or p.age >= 18)
    group by p.id, p.full_name, p.age
    having sum(ds.steps) > 0
  ),
  scored as (
    select
      w.*,
      round(100 * w.avg_steps / w.target)::integer as pct,
      row_number() over (order by w.avg_steps / w.target desc, w.id)::integer as rnk
    from walkers w
  )
  select
    s.rnk,
    case
      when s.id = auth.uid() then coalesce(nullif(trim(s.full_name), ''), 'You')
      else coalesce(
        nullif(
          trim(split_part(trim(s.full_name), ' ', 1) || ' ' ||
               left(nullif(split_part(trim(s.full_name), ' ', 2), ''), 1)),
          ''
        ),
        'Chalega Walker'
      )
    end,
    case
      when s.age is null then 'Open'
      when s.age <= 30 then '18–30'
      when s.age <= 50 then '31–50'
      when s.age <= 70 then '51–70'
      else '71+'
    end,
    round(s.avg_steps)::integer,
    s.target,
    s.pct,
    s.id = auth.uid(),
    (select me.ward_id is null from me)
  from scored s
  where s.rnk <= 20 or s.id = auth.uid()
  order by s.rnk;
$$;

revoke execute on function public.get_ward_fair_scores() from public, anon;
grant execute on function public.get_ward_fair_scores() to authenticated;
grant execute on function public.health_step_target(integer) to authenticated;
