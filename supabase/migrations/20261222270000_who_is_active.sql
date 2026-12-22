-- Who's active: the app pings when it opens and when the screen changes
-- (at most once a minute per screen), so an admin can see who is using
-- Chalega now. Stores only the last ping per person: time, screen path,
-- platform and app version. No location.
create table if not exists public.app_presence (
  user_id uuid primary key references auth.users (id) on delete cascade,
  last_seen_at timestamptz not null default now(),
  last_screen text not null default '' check (char_length(last_screen) <= 80),
  platform text not null default '' check (char_length(platform) <= 20),
  app_version text not null default '' check (char_length(app_version) <= 20)
);
alter table public.app_presence enable row level security;
revoke all on public.app_presence from anon, authenticated;

create or replace function public.touch_my_presence(p_screen text, p_platform text, p_version text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.app_presence (user_id, last_seen_at, last_screen, platform, app_version)
  select auth.uid(), now(), left(coalesce(p_screen, ''), 80), left(coalesce(p_platform, ''), 20), left(coalesce(p_version, ''), 20)
  where auth.uid() is not null
  on conflict (user_id) do update
    set last_seen_at = excluded.last_seen_at, last_screen = excluded.last_screen,
        platform = excluded.platform, app_version = excluded.app_version;
$$;

-- Counts and the list of people seen in the last 7 days. "Seen" is the
-- latest of the app ping, a sign-in refresh and a step upload.
create or replace function public.admin_active_users()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'Asia/Kolkata')) at time zone 'Asia/Kolkata';
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_result jsonb;
begin
  if not public.is_chalega_admin() then
    raise exception 'Admins only.';
  end if;
  with seen as (
    select u.id,
           greatest(
             (select a.last_seen_at from public.app_presence a where a.user_id = u.id),
             (select max(coalesce(s.refreshed_at, s.updated_at, s.created_at)) from auth.sessions s where s.user_id = u.id),
             u.last_sign_in_at,
             (select max(d.updated_at) from public.daily_steps d where d.user_id = u.id)
           ) as last_seen
    from auth.users u
  )
  select jsonb_build_object(
    'total', (select count(*) from auth.users),
    'last_5_min', (select count(*) from seen where last_seen > now() - interval '5 minutes'),
    'last_hour', (select count(*) from seen where last_seen > now() - interval '1 hour'),
    'today', (select count(*) from seen where last_seen >= v_day_start),
    'last_7_days', (select count(*) from seen where last_seen > now() - interval '7 days'),
    'last_30_days', (select count(*) from seen where last_seen > now() - interval '30 days'),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', coalesce(nullif(btrim(p.full_name), ''), nullif(btrim(p.username), '')),
               'last_seen', s.last_seen,
               'screen', a.last_screen,
               'platform', a.platform,
               'version', a.app_version,
               'steps_today', (select d.steps from public.daily_steps d where d.user_id = s.id and d.step_date = v_today),
               'ward', p.ward_id,
               'age_gender', p.age is not null and p.gender is not null,
               'notifications', exists (select 1 from public.push_tokens t where t.user_id = s.id))
             order by s.last_seen desc)
      from seen s
      join public.profiles p on p.id = s.id
      left join public.app_presence a on a.user_id = s.id
      where s.last_seen > now() - interval '7 days'), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

-- Finish your profile now also needs a name (leaderboards, family and
-- Para Bodol show first names).
create or replace function public.get_my_profile_completion()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', nullif(btrim(p.full_name), ''),
    'ward', p.ward_id is not null,
    'ward_number', (select k.ward_number from public.kmc_wards k where k.ward_id = p.ward_id),
    'age', p.age,
    'gender', p.gender,
    'notifications', exists (select 1 from public.push_tokens t where t.user_id = p.id),
    'claimed', exists (select 1 from public.chalega_points_transactions x where x.transaction_key = 'profile_complete:' || p.id::text)
  )
  from public.profiles p
  where p.id = auth.uid();
$$;

create or replace function public.claim_profile_complete_bonus()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_p public.profiles%rowtype;
  v_result jsonb;
begin
  if v_me is null then
    raise exception 'Authentication required.';
  end if;
  select * into v_p from public.profiles where id = v_me;
  if not found or nullif(btrim(v_p.full_name), '') is null or v_p.ward_id is null or v_p.age is null
     or v_p.gender is null or not exists (select 1 from public.push_tokens t where t.user_id = v_me) then
    raise exception 'Finish all five steps first.';
  end if;
  v_result := public.issue_internal_chalega_coins(
    v_me, 50, 'profile_complete', 'profile_complete:' || v_me::text,
    'Finished your profile', 'profile_complete');
  return coalesce((v_result ->> 'coins_awarded')::integer, 0);
end;
$$;

revoke execute on function public.touch_my_presence(text, text, text) from public, anon;
grant execute on function public.touch_my_presence(text, text, text) to authenticated;
revoke execute on function public.admin_active_users() from public, anon;
grant execute on function public.admin_active_users() to authenticated;
revoke execute on function public.get_my_profile_completion() from public, anon;
grant execute on function public.get_my_profile_completion() to authenticated;
revoke execute on function public.claim_profile_complete_bonus() from public, anon;
grant execute on function public.claim_profile_complete_bonus() to authenticated;
