-- Up to 6 ward ambassadors per ward (ambassador_rates.max_per_ward).
-- Each ambassador's personal sign-up code is their Chalega referral code, so
-- every family who joins with it is credited to them (chalega_referrals).
-- Their dashboard and Admin show who they brought and how many walk.
-- The monthly active-ward bonus is shared equally among the ward's active
-- ambassadors, so a ward costs the same however many ambassadors it has.
-- Each ambassador can set their own ward walk.

alter table public.ambassador_rates
  add column if not exists max_per_ward integer not null default 6 check (max_per_ward between 1 and 20);

drop index if exists public.ward_ambassadors_one_per_ward;
create index if not exists ward_ambassadors_ward_idx on public.ward_ambassadors (ward_id) where status <> 'ended';

-- Active ambassadors in a ward right now.
create or replace function public.ward_ambassador_count(p_ward integer)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.ward_ambassadors where ward_id = p_ward and status <> 'ended';
$$;
revoke execute on function public.ward_ambassador_count(integer) from public, anon, authenticated;

-- People an ambassador brought with their code since they became an ambassador:
-- joined, walked this month, and active (walked on p_days days this month).
create or replace function public.ambassador_brought(p_user uuid, p_month date, p_days integer)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with b as (
    select r.referred_user_id as uid
    from public.chalega_referrals r
    join public.ward_ambassadors a on a.user_id = r.referrer_user_id
    where r.referrer_user_id = p_user and r.created_at >= a.started_at
  ), d as (
    select s.user_id, count(*) as days
    from public.daily_steps s join b on b.uid = s.user_id
    where s.steps > 0
      and s.step_date >= date_trunc('month', p_month)::date
      and s.step_date < (date_trunc('month', p_month) + interval '1 month')::date
    group by s.user_id
  )
  select jsonb_build_object(
    'joined', (select count(*) from b),
    'joined_month', (select count(*) from b join public.chalega_referrals r on r.referred_user_id = b.uid
                     where r.created_at >= date_trunc('month', p_month)),
    'walked_month', (select count(*) from d),
    'active', (select count(*) from d where d.days >= p_days));
$$;
revoke execute on function public.ambassador_brought(uuid, date, integer) from public, anon, authenticated;

create or replace function public.get_my_ambassador()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_amb public.ward_ambassadors%rowtype;
  v_rates public.ambassador_rates%rowtype;
  v_month date := date_trunc('month', (now() at time zone 'Asia/Kolkata')::date)::date;
  v_fy_start date;
  v_profile record;
  v_count integer;
  v_code text;
begin
  if v_me is null then
    raise exception 'Authentication required.';
  end if;
  select * into v_rates from public.ambassador_rates where id;
  select p.ward_id, nullif(btrim(p.full_name), '') as name,
         (select count(distinct d.step_date) from public.daily_steps d where d.user_id = p.id and d.steps > 0
           and d.step_date > (now() at time zone 'Asia/Kolkata')::date - 30) as days_walked
    into v_profile from public.profiles p where p.id = v_me;
  select * into v_amb from public.ward_ambassadors where user_id = v_me and status <> 'ended';

  if not found then
    v_count := case when v_profile.ward_id is null then 0 else public.ward_ambassador_count(v_profile.ward_id) end;
    return jsonb_build_object(
      'role', 'walker',
      'ward', v_profile.ward_id,
      'has_name', v_profile.name is not null,
      'days_walked_30', coalesce(v_profile.days_walked, 0),
      'ward_count', v_count,
      'max_per_ward', v_rates.max_per_ward,
      'ward_taken', v_count >= v_rates.max_per_ward,
      'application', (select jsonb_build_object('status', a.status, 'created_at', a.created_at)
                      from public.ambassador_applications a where a.user_id = v_me order by a.created_at desc limit 1),
      'rates', to_jsonb(v_rates) - 'id' - 'updated_at');
  end if;

  v_code := public.get_my_referral_code();
  v_fy_start := make_date(extract(year from v_month)::int - case when extract(month from v_month) < 4 then 1 else 0 end, 4, 1);
  return jsonb_build_object(
    'role', 'ambassador',
    'status', v_amb.status,
    'ward', v_amb.ward_id,
    'since', v_amb.started_at,
    'rates', to_jsonb(v_rates) - 'id' - 'updated_at',
    'code', v_code,
    'brought', public.ambassador_brought(v_me, v_month, v_rates.active_days),
    'ward_count', public.ward_ambassador_count(v_amb.ward_id),
    'co_ambassadors', coalesce((
      select jsonb_agg(split_part(coalesce(nullif(btrim(p.full_name), ''), 'Ambassador'), ' ', 1) order by a.started_at)
      from public.ward_ambassadors a join public.profiles p on p.id = a.user_id
      where a.ward_id = v_amb.ward_id and a.status = 'active' and a.user_id <> v_me), '[]'::jsonb),
    'active_walkers', public.ambassador_active_walkers(v_amb.ward_id, v_month, v_rates.active_days),
    'walkers_this_month', (select count(distinct d.user_id) from public.daily_steps d join public.profiles p on p.id = d.user_id
                            where p.ward_id = v_amb.ward_id and d.steps > 0 and d.step_date >= v_month),
    'walkers_today', (select count(*) from public.daily_steps d join public.profiles p on p.id = d.user_id
                       where p.ward_id = v_amb.ward_id and d.steps > 0 and d.step_date = (now() at time zone 'Asia/Kolkata')::date),
    'members', (select count(*) from public.profiles p where p.ward_id = v_amb.ward_id),
    'new_this_month', (select count(*) from public.profiles p where p.ward_id = v_amb.ward_id and p.ward_assigned_at >= v_month),
    'top_walkers', coalesce((
      select jsonb_agg(jsonb_build_object('name', x.name, 'days', x.days) order by x.days desc, x.name)
      from (select coalesce(nullif(split_part(btrim(p.full_name), ' ', 1), ''), 'Walker') as name, count(*) as days
            from public.daily_steps d join public.profiles p on p.id = d.user_id
            where p.ward_id = v_amb.ward_id and d.steps > 0 and d.step_date >= v_month
            group by p.id, p.full_name order by count(*) desc limit 5) x), '[]'::jsonb),
    'pending_total', (select coalesce(sum(amount), 0) from public.ambassador_earnings where ambassador_id = v_me and status = 'pending'),
    'paid_fy', (select coalesce(sum(amount - tds), 0) from public.ambassador_earnings where ambassador_id = v_me and status = 'paid' and month >= v_fy_start),
    'earnings', coalesce((
      select jsonb_agg(jsonb_build_object('month', e.month, 'kind', e.kind, 'description', e.description, 'money_in', e.money_in,
                                          'rate_pct', e.rate_pct, 'amount', e.amount, 'tds', e.tds, 'status', e.status,
                                          'paid_at', e.paid_at, 'payment_ref', e.payment_ref) order by e.month desc, e.created_at desc)
      from (select * from public.ambassador_earnings where ambassador_id = v_me and status <> 'cancelled' order by month desc, created_at desc limit 60) e), '[]'::jsonb)
  );
end;
$$;

create or replace function public.admin_list_ambassador_applications()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_max integer;
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  select max_per_ward into v_max from public.ambassador_rates where id;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', a.id, 'name', p.full_name, 'ward', a.ward_id, 'why', a.why, 'community', a.community, 'phone', a.phone,
             'created_at', a.created_at,
             'days_walked_30', (select count(distinct d.step_date) from public.daily_steps d where d.user_id = a.user_id and d.steps > 0
                                 and d.step_date > (now() at time zone 'Asia/Kolkata')::date - 30),
             'ward_count', public.ward_ambassador_count(a.ward_id),
             'ward_taken', public.ward_ambassador_count(a.ward_id) >= v_max)
           order by a.created_at)
    from public.ambassador_applications a join public.profiles p on p.id = a.user_id
    where a.status = 'pending'), '[]'::jsonb);
end;
$$;

create or replace function public.admin_decide_ambassador_application(p_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app public.ambassador_applications%rowtype;
  v_max integer;
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  select * into v_app from public.ambassador_applications where id = p_id and status = 'pending' for update;
  if not found then raise exception 'Application not found.'; end if;
  if p_approve then
    select max_per_ward into v_max from public.ambassador_rates where id;
    -- Serialise approvals in one ward so two at once can't pass the limit.
    perform pg_advisory_xact_lock(hashtext('ward_ambassadors'), v_app.ward_id);
    if public.ward_ambassador_count(v_app.ward_id) >= v_max then
      raise exception 'This ward already has % ambassadors.', v_max;
    end if;
    insert into public.ward_ambassadors (user_id, ward_id, phone)
    values (v_app.user_id, v_app.ward_id, v_app.phone)
    on conflict (user_id) do update set ward_id = excluded.ward_id, status = 'active', phone = excluded.phone,
                                        started_at = now(), ended_at = null;
  end if;
  update public.ambassador_applications set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now()
  where id = p_id;
end;
$$;

create or replace function public.admin_list_ambassadors()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rates public.ambassador_rates%rowtype;
  v_month date := date_trunc('month', (now() at time zone 'Asia/Kolkata')::date)::date;
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  select * into v_rates from public.ambassador_rates where id;
  return jsonb_build_object(
    'rates', to_jsonb(v_rates) - 'id' - 'updated_at',
    'ambassadors', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', w.user_id, 'name', p.full_name, 'ward', w.ward_id, 'status', w.status, 'pan_on_file', w.pan_on_file,
               'phone', w.phone, 'since', w.started_at,
               'code', (select c.referral_code from public.chalega_referral_codes c where c.user_id = w.user_id),
               'ward_count', public.ward_ambassador_count(w.ward_id),
               'brought', public.ambassador_brought(w.user_id, v_month, v_rates.active_days),
               'active_walkers', public.ambassador_active_walkers(w.ward_id, v_month, v_rates.active_days),
               'pending_total', (select coalesce(sum(e.amount), 0) from public.ambassador_earnings e where e.ambassador_id = w.user_id and e.status = 'pending'),
               'pending', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'month', e.month, 'kind', e.kind, 'description', e.description,
                                                                        'money_in', e.money_in, 'amount', e.amount) order by e.month, e.created_at)
                                    from public.ambassador_earnings e where e.ambassador_id = w.user_id and e.status = 'pending'), '[]'::jsonb))
             order by w.status, w.ward_id, w.started_at)
      from public.ward_ambassadors w join public.profiles p on p.id = w.user_id
      where w.status <> 'ended'), '[]'::jsonb));
end;
$$;

-- Each active ambassador's share of the ward bonus for a finished month (once per month).
create or replace function public.admin_compute_ambassador_bonuses(p_month date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rates public.ambassador_rates%rowtype;
  v_month date := date_trunc('month', p_month)::date;
  v_added integer := 0;
  v_total integer := 0;
  r record;
  v_walkers integer;
  v_bonus integer;
  v_share integer;
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  if v_month >= date_trunc('month', (now() at time zone 'Asia/Kolkata')::date)::date then
    raise exception 'Bonuses are for a finished month.';
  end if;
  select * into v_rates from public.ambassador_rates where id;
  for r in
    select a.user_id, a.ward_id,
           count(*) over (partition by a.ward_id) as in_ward
    from public.ward_ambassadors a
    where a.status = 'active' and a.started_at < (v_month + interval '1 month')
  loop
    v_walkers := public.ambassador_active_walkers(r.ward_id, v_month, v_rates.active_days);
    v_bonus := case when v_walkers >= v_rates.tier2_walkers then v_rates.tier2_bonus
                    when v_walkers >= v_rates.tier1_walkers then v_rates.tier1_bonus else 0 end;
    v_share := floor(v_bonus::numeric / greatest(r.in_ward, 1));
    if v_share > 0 and not exists (select 1 from public.ambassador_earnings e where e.ambassador_id = r.user_id
                                   and e.month = v_month and e.kind = 'bonus' and e.status <> 'cancelled') then
      insert into public.ambassador_earnings (ambassador_id, month, kind, description, amount)
      values (r.user_id, v_month, 'bonus',
              'Active-ward bonus: ' || v_walkers || ' active walkers' ||
                case when r.in_ward > 1 then ', shared by ' || r.in_ward || ' ambassadors' else '' end,
              v_share);
      v_added := v_added + 1;
      v_total := v_total + v_share;
    end if;
  end loop;
  return jsonb_build_object('added', v_added, 'total', v_total);
end;
$$;

create or replace function public.admin_save_ambassador_rates(
  p_partner numeric, p_sponsor numeric, p_challenge numeric, p_event numeric, p_order numeric,
  p_active_days integer, p_tier1_walkers integer, p_tier1_bonus integer, p_tier2_walkers integer, p_tier2_bonus integer,
  p_max_per_ward integer default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  if p_tier2_walkers <= p_tier1_walkers then raise exception 'The second tier needs more walkers than the first.'; end if;
  update public.ambassador_rates
     set partner_pct = p_partner, sponsor_pct = p_sponsor, challenge_pct = p_challenge, event_pct = p_event, order_pct = p_order,
         active_days = p_active_days, tier1_walkers = p_tier1_walkers, tier1_bonus = p_tier1_bonus,
         tier2_walkers = p_tier2_walkers, tier2_bonus = p_tier2_bonus,
         max_per_ward = coalesce(p_max_per_ward, max_per_ward), updated_at = now()
   where id;
end;
$$;
drop function if exists public.admin_save_ambassador_rates(numeric, numeric, numeric, numeric, numeric, integer, integer, integer, integer, integer);

-- The ward's ambassadors and their walks. Top-level fields are you (if you are
-- one) or the longest-serving one, so older app versions keep working.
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
  v_list jsonb;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  select ward_id into v_ward from public.profiles where id = v_uid;
  if v_ward is null then return null; end if;
  select jsonb_agg(jsonb_build_object(
           'ward', a.ward_id,
           'name', split_part(coalesce(nullif(btrim(p.full_name), ''), 'Your ambassador'), ' ', 1),
           'since', a.started_at, 'is_me', a.user_id = v_uid,
           'days', to_jsonb(a.walk_days), 'time', a.walk_time, 'place', a.walk_place, 'note', a.walk_note)
         order by (a.user_id = v_uid) desc, a.started_at)
    into v_list
    from public.ward_ambassadors a join public.profiles p on p.id = a.user_id
   where a.ward_id = v_ward and a.status = 'active';
  if v_list is null then return null; end if;
  return (v_list -> 0) || jsonb_build_object('ambassadors', v_list);
end;
$$;

-- Today: with several ambassadors, show the next ward walk.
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

  -- A ward ambassador's regular group walk, if it is today or tomorrow.
  select jsonb_build_object(
           'name', split_part(coalesce(nullif(btrim(p.full_name), ''), 'Your ambassador'), ' ', 1),
           'time', a.walk_time, 'place', a.walk_place,
           'when', case when extract(isodow from v_today)::smallint = any (a.walk_days) then 'today' else 'tomorrow' end)
    into v_amb
    from public.ward_ambassadors a join public.profiles p on p.id = a.user_id
   where a.ward_id = v_ward and a.status = 'active' and a.user_id <> v_uid
     and a.walk_place <> '' and cardinality(a.walk_days) > 0
     and (extract(isodow from v_today)::smallint = any (a.walk_days)
          or extract(isodow from v_today + 1)::smallint = any (a.walk_days))
   -- Several ambassadors may lead walks: today's first, then the longest-serving.
   order by (extract(isodow from v_today)::smallint = any (a.walk_days)) desc, a.started_at
   limit 1;

  return jsonb_build_object('ward', v_ward, 'goal', v_goal, 'steps', v_steps, 'battle', v_battle,
    'event', v_event, 'community_day', v_cday, 'family', v_family, 'festival', v_festival, 'para', v_para, 'ambassador_walk', v_amb);
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'get_my_ambassador()',
    'admin_list_ambassador_applications()',
    'admin_decide_ambassador_application(uuid, boolean)',
    'admin_list_ambassadors()',
    'admin_compute_ambassador_bonuses(date)',
    'admin_save_ambassador_rates(numeric, numeric, numeric, numeric, numeric, integer, integer, integer, integer, integer, integer)',
    'get_my_ward_ambassador()'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
