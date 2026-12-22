-- Sunday story: "Your week in Kolkata". A week runs Monday to Sunday (IST).
-- get_my_week() shows this week on Sunday and last week on other days.
-- send_week_stories() pushes it on Sunday evening to people who walked.

create or replace function public.get_my_week(p_week_start date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_w0 date;
  v_w1 date;
  v_ward integer;
  v_goal integer;
  v_steps bigint;
  v_km numeric;
  v_days integer;
  v_goal_days integer;
  v_best jsonb;
  v_prev bigint;
  v_rank integer;
  v_prev_rank integer;
  v_ward_walkers integer;
  v_shabash integer;
  v_laps integer;
  v_ward_rank integer;
  v_wards integer;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  v_w0 := coalesce(date_trunc('week', p_week_start)::date,
                   case when extract(isodow from v_today) = 7 then date_trunc('week', v_today)::date
                        else (date_trunc('week', v_today) - interval '7 days')::date end);
  v_w1 := v_w0 + 6;
  select ward_id, coalesce(nullif(daily_step_goal, 0), 8000) into v_ward, v_goal from public.profiles where id = v_uid;
  v_goal := coalesce(v_goal, 8000);

  select coalesce(sum(steps), 0),
         coalesce(sum(coalesce(nullif(distance_km, 0), steps * 0.00075)), 0),
         count(*) filter (where steps >= 2000)::integer,
         count(*) filter (where steps >= v_goal)::integer
    into v_steps, v_km, v_days, v_goal_days
    from public.daily_steps where user_id = v_uid and step_date between v_w0 and v_w1;

  select jsonb_build_object('day', step_date, 'steps', steps) into v_best
    from public.daily_steps where user_id = v_uid and step_date between v_w0 and v_w1 and steps > 0
   order by steps desc limit 1;

  select coalesce(sum(steps), 0) into v_prev
    from public.daily_steps where user_id = v_uid and step_date between v_w0 - 7 and v_w0 - 1;

  -- Place among walkers in my ward, this week and the week before.
  if v_ward is not null then
    with tot as (
      select d.user_id,
             sum(d.steps) filter (where d.step_date between v_w0 and v_w1) as now_steps,
             sum(d.steps) filter (where d.step_date between v_w0 - 7 and v_w0 - 1) as prev_steps
        from public.daily_steps d join public.profiles p on p.id = d.user_id
       where p.ward_id = v_ward and d.step_date between v_w0 - 7 and v_w1 and d.steps > 0
       group by d.user_id
    ), r as (
      select user_id,
             case when now_steps > 0 then rank() over (order by coalesce(now_steps, 0) desc) end as rk_now,
             case when prev_steps > 0 then rank() over (order by coalesce(prev_steps, 0) desc) end as rk_prev,
             count(*) filter (where now_steps > 0) over () as n
        from tot
    )
    select rk_now, rk_prev, n into v_rank, v_prev_rank, v_ward_walkers from r where user_id = v_uid;

    -- My ward's place among wards with 3+ walkers, by average steps per walker.
    with w as (
      select p.ward_id, count(distinct d.user_id) as n, sum(d.steps)::numeric / count(distinct d.user_id) as avg_steps
        from public.daily_steps d join public.profiles p on p.id = d.user_id
       where p.ward_id is not null and d.step_date between v_w0 and v_w1 and d.steps > 0
       group by p.ward_id having count(distinct d.user_id) >= 3
    ), r as (select ward_id, rank() over (order by avg_steps desc) as rk, count(*) over () as total from w)
    select rk, total into v_ward_rank, v_wards from r where ward_id = v_ward;
  end if;

  select count(*)::integer into v_shabash from public.shabash_cheers
   where to_id = v_uid and cheer_date between v_w0 and v_w1;
  select coalesce(sum(laps), 0)::integer into v_laps from public.recorded_walks
   where user_id = v_uid and walk_date between v_w0 and v_w1;

  return jsonb_build_object(
    'week_start', v_w0, 'week_end', v_w1, 'complete', v_w1 <= v_today,
    'steps', v_steps, 'km', round(v_km, 1), 'days_walked', v_days, 'goal_days', v_goal_days,
    'best', v_best, 'prev_steps', v_prev,
    'ward', v_ward, 'rank', v_rank, 'prev_rank', v_prev_rank, 'ward_walkers', coalesce(v_ward_walkers, 0),
    'ward_rank', v_ward_rank, 'wards', v_wards,
    'shabash', v_shabash, 'laps', v_laps
  );
end;
$$;

revoke execute on function public.get_my_week(date) from public, anon;
grant execute on function public.get_my_week(date) to authenticated;

-- Sunday evening push to everyone with a phone token who walked this week.
create or replace function public.send_week_stories()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_w0 date := date_trunc('week', (now() at time zone 'Asia/Kolkata')::date)::date;
  v_messages jsonb;
  v_count integer;
begin
  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', 'Your week in Kolkata',
           'body', 'You walked ' || to_char(round(w.km, 1), 'FM999990.0') || ' km on ' || w.days || ' of 7 days. See your story.',
           'sound', 'default', 'channelId', 'orders',
           'data', jsonb_build_object('url', '/week-story'))),
         count(*)
    into v_messages, v_count
    from (
      select user_id, sum(coalesce(nullif(distance_km, 0), steps * 0.00075)) as km,
             count(*) filter (where steps >= 2000) as days
        from public.daily_steps where step_date between v_w0 and v_today
       group by user_id having count(*) filter (where steps >= 2000) >= 1
    ) w
    join public.push_tokens t on t.user_id = w.user_id;

  if v_messages is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := v_messages,
      params := '{}'::jsonb,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb,
      timeout_milliseconds := 10000
    );
  end if;
  return coalesce(v_count, 0);
exception when others then
  raise warning 'Week stories skipped: %', sqlerrm;
  return 0;
end;
$$;

revoke execute on function public.send_week_stories() from public, anon, authenticated;

-- Sundays at 7:13 pm IST (13:43 UTC).
do $$
begin
  if exists (select 1 from cron.job where jobname = 'chalega-week-stories') then
    perform cron.unschedule('chalega-week-stories');
  end if;
  perform cron.schedule('chalega-week-stories', '43 13 * * 0', 'select public.send_week_stories();');
end $$;
