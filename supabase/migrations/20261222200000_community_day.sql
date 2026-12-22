-- Monthly Community Day: one Sunday a month when the whole city walks.
-- Walk 5,000 steps that day and claim a bonus that doubles the points you
-- earned that day (up to 200), plus 50 for the walk and 50 more for a
-- recorded walk at a maidan. Claim on the day or the two days after.

create table if not exists public.community_days (
  day date primary key,
  title text not null check (char_length(btrim(title)) between 3 and 80),
  meet_time text not null default '7:00 AM' check (char_length(meet_time) <= 40),
  meet_note text not null default '' check (char_length(meet_note) <= 300),
  reminded_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.community_days enable row level security;
revoke all on public.community_days from anon, authenticated;

insert into public.community_days (day, title, meet_note) values
  ('2027-01-24', 'Maidan Walk Challenge launch', 'Meet at the main gate of every maidan. Bring a neighbour.'),
  ('2027-02-21', 'Maidan Walk Challenge finale', 'Last day of the challenge. Winning teams announced at the maidans.'),
  ('2027-03-28', 'March Community Day', 'Meet at the main gate of every maidan.'),
  ('2027-04-25', 'April Community Day', 'Meet at the main gate of every maidan.')
on conflict (day) do nothing;

create or replace function public.get_community_days()
returns table (
  day date,
  title text,
  meet_time text,
  meet_note text,
  is_today boolean,
  can_claim boolean,
  claimed_points integer,
  my_steps integer,
  city_walkers integer,
  city_steps bigint,
  maidans text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select c.day, c.title, c.meet_time, c.meet_note,
         c.day = t.d,
         t.d between c.day and c.day + 2,
         (select x.amount from public.chalega_points_transactions x
           where x.transaction_key = 'community_day:' || c.day::text || ':' || auth.uid()::text),
         (select s.steps from public.daily_steps s where s.user_id = auth.uid() and s.step_date = c.day),
         (select count(*)::integer from public.daily_steps s where s.step_date = c.day and s.steps >= 5000),
         (select coalesce(sum(s.steps), 0)::bigint from public.daily_steps s where s.step_date = c.day),
         (select coalesce(array_agg(p.name order by p.name), '{}') from public.walk_places p where p.active)
  from public.community_days c, today t
  where c.day >= t.d - 2
  order by c.day
  limit 6;
$$;

create or replace function public.claim_community_day_bonus(p_day date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_steps integer;
  v_doubled integer;
  v_walk integer := 50;
  v_maidan integer := 0;
  v_total integer;
  v_title text;
begin
  if v_me is null then
    raise exception 'Authentication required.';
  end if;
  select title into v_title from public.community_days where day = p_day;
  if not found then
    raise exception 'Not a Community Day.';
  end if;
  if v_today < p_day or v_today > p_day + 2 then
    raise exception 'Claim on the day or the two days after.';
  end if;
  if exists (select 1 from public.chalega_points_transactions
             where transaction_key = 'community_day:' || p_day::text || ':' || v_me::text) then
    raise exception 'Already claimed.';
  end if;
  select steps into v_steps from public.daily_steps where user_id = v_me and step_date = p_day;
  if coalesce(v_steps, 0) < 5000 then
    raise exception 'Walk 5,000 steps on Community Day first.';
  end if;

  -- Double what was earned that day, leaving out prizes, redemptions and bonuses.
  select least(coalesce(sum(x.amount), 0), 200)::integer into v_doubled
  from public.chalega_points_transactions x
  where x.user_id = v_me and x.amount > 0
    and (x.created_at at time zone 'Asia/Kolkata')::date = p_day
    and x.transaction_type not in ('competition_reward', 'community_day_bonus')
    and x.transaction_type not like '%redemption%';

  if exists (select 1 from public.recorded_walks w where w.user_id = v_me and w.walk_date = p_day and w.counts_for_legend) then
    v_maidan := 50;
  end if;

  v_total := v_doubled + v_walk + v_maidan;
  perform public.issue_internal_chalega_coins(
    v_me, v_total, 'community_day_bonus', 'community_day:' || p_day::text || ':' || v_me::text,
    'Community Day bonus: ' || v_title, 'community_day_bonus');

  return jsonb_build_object('total', v_total, 'doubled', v_doubled, 'walk', v_walk, 'maidan', v_maidan);
end;
$$;

create or replace function public.admin_list_community_days()
returns table (day date, title text, meet_time text, meet_note text, reminded_at timestamptz, claims integer)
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
  select c.day, c.title, c.meet_time, c.meet_note, c.reminded_at,
         (select count(*)::integer from public.chalega_points_transactions x
           where x.transaction_key like 'community_day:' || c.day::text || ':%')
  from public.community_days c
  order by c.day desc
  limit 60;
end;
$$;

create or replace function public.admin_save_community_day(p_day date, p_title text, p_meet_time text, p_meet_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admins only.';
  end if;
  insert into public.community_days (day, title, meet_time, meet_note)
  values (p_day, btrim(p_title), coalesce(nullif(btrim(p_meet_time), ''), '7:00 AM'), btrim(coalesce(p_meet_note, '')))
  on conflict (day) do update
    set title = excluded.title, meet_time = excluded.meet_time, meet_note = excluded.meet_note;
end;
$$;

create or replace function public.admin_delete_community_day(p_day date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admins only.';
  end if;
  delete from public.community_days where day = p_day;
end;
$$;

-- Sends one push to every phone with notifications on. Once per Community Day.
create or replace function public.admin_send_community_day_reminder(p_day date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day public.community_days%rowtype;
  v_messages jsonb;
  v_count integer;
begin
  if not public.is_chalega_admin() then
    raise exception 'Admins only.';
  end if;
  select * into v_day from public.community_days where day = p_day for update;
  if not found then
    raise exception 'Not a Community Day.';
  end if;
  if v_day.reminded_at is not null then
    raise exception 'Reminder already sent.';
  end if;
  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', 'Community Day: ' || v_day.title,
           'body', 'Walk 5,000 steps on ' || to_char(v_day.day, 'FMDay DD Mon') || ' for double points. ' || v_day.meet_time || ' at every maidan.',
           'sound', 'default', 'channelId', 'orders',
           'data', jsonb_build_object('url', '/community-day'))),
         count(*)::integer
    into v_messages, v_count
    from public.push_tokens t;
  if v_messages is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := v_messages,
      params := '{}'::jsonb,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb,
      timeout_milliseconds := 10000
    );
  end if;
  update public.community_days set reminded_at = now() where day = p_day;
  return coalesce(v_count, 0);
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'get_community_days()',
    'claim_community_day_bonus(date)',
    'admin_list_community_days()',
    'admin_save_community_day(date, text, text, text)',
    'admin_delete_community_day(date)',
    'admin_send_community_day_reminder(date)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
