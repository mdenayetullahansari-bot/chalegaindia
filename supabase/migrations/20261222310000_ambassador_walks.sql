-- Ward ambassadors set their ward's regular group walk (days, time, place).
-- Walkers see it on My Para, and on Today when it is today or tomorrow.
-- Me shows a Ward Ambassador badge.

alter table public.ward_ambassadors
  add column if not exists walk_days smallint[] not null default '{}',
  add column if not exists walk_time text not null default '' check (char_length(walk_time) <= 20),
  add column if not exists walk_place text not null default '' check (char_length(walk_place) <= 80),
  add column if not exists walk_note text not null default '' check (char_length(walk_note) <= 200);

create or replace function public.get_my_ward_ambassador()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ward integer;
  v_out jsonb;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  select ward_id into v_ward from public.profiles where id = v_uid;
  if v_ward is null then return null; end if;
  select jsonb_build_object(
           'ward', a.ward_id,
           'name', split_part(coalesce(nullif(btrim(p.full_name), ''), 'Your ambassador'), ' ', 1),
           'since', a.started_at, 'is_me', a.user_id = v_uid,
           'days', to_jsonb(a.walk_days), 'time', a.walk_time, 'place', a.walk_place, 'note', a.walk_note)
    into v_out
    from public.ward_ambassadors a join public.profiles p on p.id = a.user_id
   where a.ward_id = v_ward and a.status = 'active';
  return v_out;
end;
$$;

create or replace function public.set_my_ambassador_walk(p_days smallint[], p_time text, p_place text, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_days smallint[];
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if not exists (select 1 from public.ward_ambassadors where user_id = v_uid and status = 'active') then
    raise exception 'Only an active ward ambassador can set the ward walk.';
  end if;
  select coalesce(array_agg(distinct d order by d), '{}') into v_days from unnest(coalesce(p_days, '{}')) d where d between 1 and 7;
  if cardinality(v_days) > 0 and char_length(btrim(coalesce(p_place, ''))) < 3 then
    raise exception 'Say where the walk meets.';
  end if;
  update public.ward_ambassadors
     set walk_days = v_days,
         walk_time = left(btrim(coalesce(p_time, '')), 20),
         walk_place = left(btrim(coalesce(p_place, '')), 80),
         walk_note = left(btrim(coalesce(p_note, '')), 200)
   where user_id = v_uid and status = 'active';
end;
$$;

revoke execute on function public.get_my_ward_ambassador() from public, anon;
revoke execute on function public.set_my_ambassador_walk(smallint[], text, text, text) from public, anon;
grant execute on function public.get_my_ward_ambassador() to authenticated;
grant execute on function public.set_my_ambassador_walk(smallint[], text, text, text) to authenticated;

create or replace function public.get_my_progress()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_m0 date := date_trunc('month', (now() at time zone 'Asia/Kolkata')::date)::date;
  v_goal integer;
  v_days integer;
  v_levels integer[] := array[0, 7, 21, 45, 90, 180];
  v_level integer := 1;
  v_month jsonb;
  v_badges jsonb;
  v_best_run integer;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  select coalesce(daily_step_goal, 8000) into v_goal from public.profiles where id = v_uid;
  v_goal := coalesce(v_goal, 8000);

  select count(*)::integer into v_days from public.daily_steps where user_id = v_uid and steps >= 2000;
  for i in 1..array_length(v_levels, 1) loop
    if v_days >= v_levels[i] then v_level := i; end if;
  end loop;

  -- Longest run of consecutive walking days.
  select coalesce(max(n), 0)::integer into v_best_run from (
    select count(*) as n from (
      select step_date, step_date - (row_number() over (order by step_date))::integer as grp
      from public.daily_steps where user_id = v_uid and steps >= 2000
    ) g group by grp
  ) runs;

  select coalesce(jsonb_agg(jsonb_build_object('day', d::date, 'steps', coalesce(s.steps, 0)) order by d), '[]'::jsonb)
    into v_month
    from generate_series(v_m0, (v_m0 + interval '1 month - 1 day')::date, interval '1 day') d
    left join public.daily_steps s on s.user_id = v_uid and s.step_date = d::date;

  v_badges := jsonb_build_array(
    jsonb_build_object('key', 'firstWalk', 'earned', v_days >= 1),
    jsonb_build_object('key', 'week', 'earned', v_best_run >= 7),
    jsonb_build_object('key', 'month20', 'earned', exists (
      select 1 from public.daily_steps where user_id = v_uid and steps >= 2000
      group by date_trunc('month', step_date) having count(*) >= 20)),
    jsonb_build_object('key', 'tenK', 'earned', exists (select 1 from public.daily_steps where user_id = v_uid and steps >= 10000)),
    jsonb_build_object('key', 'laps10', 'earned', coalesce((select sum(laps) from public.recorded_walks where user_id = v_uid), 0) >= 10),
    jsonb_build_object('key', 'festival', 'earned', exists (select 1 from public.festival_checkins where user_id = v_uid)),
    jsonb_build_object('key', 'communityDay', 'earned', exists (
      select 1 from public.community_days c join public.daily_steps s on s.step_date = c.day
      where s.user_id = v_uid and s.steps >= 2000)),
    jsonb_build_object('key', 'cause', 'earned', exists (select 1 from public.cause_supporters where user_id = v_uid)),
    jsonb_build_object('key', 'friends3', 'earned', (select count(*) from public.friendships where user_id = v_uid) >= 3),
    jsonb_build_object('key', 'shabash10', 'earned', (select count(*) from public.shabash_cheers where to_id = v_uid) >= 10),
    jsonb_build_object('key', 'family', 'earned', exists (select 1 from public.chalega_family_circle_members where user_id = v_uid)),
    jsonb_build_object('key', 'fitness', 'earned', exists (select 1 from public.fitness_checks where user_id = v_uid))
  );

  return jsonb_build_object(
    'walking_days', v_days,
    'level', v_level,
    'level_from', v_levels[v_level],
    'level_to', case when v_level < array_length(v_levels, 1) then v_levels[v_level + 1] end,
    'best_run', v_best_run,
    'goal', v_goal,
    'today', v_today,
    'month', v_month,
    'badges', v_badges,
    'ambassador_ward', (select ward_id from public.ward_ambassadors where user_id = v_uid and status = 'active')
  );
end;
$$;

create or replace function public.get_my_today()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_ward integer;
  v_goal integer;
  v_steps integer;
  v_battle jsonb;
  v_event jsonb;
  v_cday jsonb;
  v_family jsonb;
  v_festival jsonb;
  v_para jsonb;
  v_amb jsonb;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  select ward_id, coalesce(daily_step_goal, 8000) into v_ward, v_goal from public.profiles where id = v_uid;
  v_goal := coalesce(v_goal, 8000);
  select coalesce(steps, 0) into v_steps from public.daily_steps where user_id = v_uid and step_date = v_today;
  v_steps := coalesce(v_steps, 0);

  -- My ward against the ward just above it (or just below, when we lead).
  if v_ward is not null then
    with t as (select * from public.get_ward_vs_ward(null) where rank is not null),
         me as (select * from t where is_mine)
    select case when me.ward_id is null then null else jsonb_build_object(
             'ward', me.ward_number, 'rank', me.rank, 'avg', me.avg_daily_steps,
             'other_ward', coalesce(up.ward_number, down.ward_number),
             'other_avg', coalesce(up.avg_daily_steps, down.avg_daily_steps),
             'leading', up.ward_id is null) end
      into v_battle
      from me
      left join lateral (select * from t where t.rank < me.rank order by t.rank desc limit 1) up on true
      left join lateral (select * from t where t.rank > me.rank order by t.rank limit 1) down on true;
  end if;

  select jsonb_build_object('id', e.id, 'title', e.title, 'starts_at', e.starts_at, 'venue', e.venue,
           'going', (select count(*) from public.chalega_event_rsvps r where r.event_id = e.id),
           'me_going', exists (select 1 from public.chalega_event_rsvps r where r.event_id = e.id and r.user_id = v_uid))
    into v_event
    from public.chalega_events e
   where e.status = 'published' and e.starts_at > now() and e.starts_at < now() + interval '7 days'
     and (e.ward_id is null or e.ward_id = v_ward)
   order by (e.ward_id is null), e.starts_at limit 1;

  select jsonb_build_object('day', c.day, 'title', c.title, 'meet_time', c.meet_time)
    into v_cday from public.community_days c
   where c.day >= v_today and c.day <= v_today + 10 order by c.day limit 1;

  -- Family members who share and have not walked much yet today.
  select jsonb_build_object('name', split_part(coalesce(nullif(btrim(p.full_name), ''), 'Family'), ' ', 1),
                            'steps', coalesce(s.steps, 0),
                            'others', (count(*) over ()) - 1)
    into v_family
    from public.chalega_family_circle_members mine
    join public.chalega_family_circle_members m on m.circle_id = mine.circle_id and m.user_id <> v_uid and m.sharing
    join public.profiles p on p.id = m.user_id
    left join public.daily_steps s on s.user_id = m.user_id and s.step_date = v_today
   where mine.user_id = v_uid and coalesce(s.steps, 0) < 1000
   order by coalesce(s.steps, 0) limit 1;

  select jsonb_build_object('id', f.id, 'title', f.title, 'ends_on', f.ends_on,
           'visited', exists (select 1 from public.festival_checkins c where c.walk_id = f.id and c.user_id = v_uid))
    into v_festival from public.festival_walks f
   where f.active and v_today between f.starts_on and f.ends_on order by f.ends_on limit 1;

  -- Live para: counts for the ward, first names only for friends.
  select jsonb_build_object(
    'walking_now', (select count(*) from public.daily_steps s join public.profiles p on p.id = s.user_id
                     where s.step_date = v_today and s.steps > 0 and s.updated_at > now() - interval '20 minutes'
                       and p.ward_id = v_ward and s.user_id <> v_uid),
    'walked_today', (select count(*) from public.daily_steps s join public.profiles p on p.id = s.user_id
                      where s.step_date = v_today and s.steps >= 1000 and p.ward_id = v_ward),
    'friends', coalesce((select jsonb_agg(x) from (
                 select split_part(coalesce(nullif(btrim(p.full_name), ''), 'Friend'), ' ', 1) as name,
                        s.steps, s.steps >= coalesce(p.daily_step_goal, 8000) as goal_hit
                   from public.friendships f
                   join public.daily_steps s on s.user_id = f.friend_id and s.step_date = v_today and s.steps >= 1000
                   join public.profiles p on p.id = f.friend_id
                  where f.user_id = v_uid order by s.updated_at desc limit 3) x), '[]'::jsonb))
    into v_para;

  -- The ward ambassador's regular group walk, if it is today or tomorrow.
  select jsonb_build_object(
           'name', split_part(coalesce(nullif(btrim(p.full_name), ''), 'Your ambassador'), ' ', 1),
           'time', a.walk_time, 'place', a.walk_place,
           'when', case when extract(isodow from v_today)::smallint = any (a.walk_days) then 'today' else 'tomorrow' end)
    into v_amb
    from public.ward_ambassadors a join public.profiles p on p.id = a.user_id
   where a.ward_id = v_ward and a.status = 'active' and a.user_id <> v_uid
     and a.walk_place <> '' and cardinality(a.walk_days) > 0
     and (extract(isodow from v_today)::smallint = any (a.walk_days)
          or extract(isodow from v_today + 1)::smallint = any (a.walk_days));

  return jsonb_build_object('ward', v_ward, 'goal', v_goal, 'steps', v_steps, 'battle', v_battle,
    'event', v_event, 'community_day', v_cday, 'family', v_family, 'festival', v_festival, 'para', v_para, 'ambassador_walk', v_amb);
end;
$$;

