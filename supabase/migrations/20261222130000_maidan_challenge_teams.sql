-- Maidan Walk Challenge: residents join the team of the maidan nearest home
-- and every step counts, all week.
--
-- Teams are ranked by average daily steps per member over the challenge
-- (team steps / members / days so far), so a small team can beat a big one.
-- A team needs at least 5 members to be ranked. Steps come from daily_steps,
-- which the app already saves, so nothing extra is logged.

create table if not exists public.maidan_challenges (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  starts_on date not null,
  ends_on date not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

alter table public.maidan_challenges enable row level security;
drop policy if exists "Anyone signed in sees maidan challenges" on public.maidan_challenges;
create policy "Anyone signed in sees maidan challenges"
  on public.maidan_challenges for select to authenticated using (active = true);
revoke insert, update, delete on public.maidan_challenges from anon, authenticated;
grant select on public.maidan_challenges to authenticated;

insert into public.maidan_challenges (title, starts_on, ends_on)
select 'Maidan Walk Challenge', date '2027-01-24', date '2027-02-21'
where not exists (select 1 from public.maidan_challenges where title = 'Maidan Walk Challenge');

create table if not exists public.maidan_team_members (
  challenge_id uuid not null references public.maidan_challenges (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  place_id uuid not null references public.walk_places (id),
  joined_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);

alter table public.maidan_team_members enable row level security;
drop policy if exists "Walkers see their own team" on public.maidan_team_members;
create policy "Walkers see their own team"
  on public.maidan_team_members for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.maidan_team_members from anon, authenticated;
grant select on public.maidan_team_members to authenticated;

-- Join (or move to) a maidan's team. Moving is allowed until the challenge starts.
create or replace function public.join_maidan_team(p_challenge_id uuid, p_place_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_ch public.maidan_challenges%rowtype;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_current uuid;
begin
  if v_user is null then
    raise exception 'Authentication required.';
  end if;
  select * into v_ch from public.maidan_challenges where id = p_challenge_id and active;
  if not found then
    raise exception 'Challenge not found.';
  end if;
  if v_today > v_ch.ends_on then
    raise exception 'This challenge has ended.';
  end if;
  if not exists (select 1 from public.walk_places where id = p_place_id and active) then
    raise exception 'Maidan not found.';
  end if;

  select place_id into v_current from public.maidan_team_members
  where challenge_id = p_challenge_id and user_id = v_user;

  if v_current is null then
    insert into public.maidan_team_members (challenge_id, user_id, place_id)
    values (p_challenge_id, v_user, p_place_id);
  elsif v_current <> p_place_id then
    if v_today >= v_ch.starts_on then
      raise exception 'Teams can be changed only before the challenge starts.';
    end if;
    update public.maidan_team_members set place_id = p_place_id, joined_at = now()
    where challenge_id = p_challenge_id and user_id = v_user;
  end if;
end;
$$;

-- The current challenge with every team's standing and the caller's team.
create or replace function public.get_maidan_challenge()
returns table (
  challenge_id uuid,
  title text,
  starts_on date,
  ends_on date,
  days_done integer,
  place_id uuid,
  place_name text,
  area text,
  members integer,
  team_steps bigint,
  average_daily_steps integer,
  rank integer,
  is_my_team boolean,
  my_steps bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with ch as (
    select c.*
    from public.maidan_challenges c
    where c.active
    order by (c.ends_on < (now() at time zone 'Asia/Kolkata')::date), c.starts_on
    limit 1
  ),
  span as (
    select ch.id, ch.starts_on,
           least(ch.ends_on, (now() at time zone 'Asia/Kolkata')::date) as upto,
           greatest(0, least(ch.ends_on, (now() at time zone 'Asia/Kolkata')::date) - ch.starts_on + 1) as days
    from ch
  ),
  member_steps as (
    select m.place_id, m.user_id,
           coalesce((select sum(ds.steps) from public.daily_steps ds
                     where ds.user_id = m.user_id
                       and ds.step_date between span.starts_on and span.upto), 0)::bigint as steps
    from public.maidan_team_members m
    join span on span.id = m.challenge_id
  ),
  teams as (
    select p.id as place_id, p.name, p.area,
           count(ms.user_id)::integer as members,
           coalesce(sum(ms.steps), 0)::bigint as steps
    from public.walk_places p
    left join member_steps ms on ms.place_id = p.id
    where p.active
    group by p.id, p.name, p.area
  ),
  scored as (
    select t.*,
           case when t.members > 0 and (select days from span) > 0
                then round(t.steps::numeric / t.members / (select days from span))::integer
                else 0 end as avg_daily
    from teams t
  )
  select
    ch.id, ch.title, ch.starts_on, ch.ends_on, (select days from span),
    s.place_id, s.name, s.area, s.members, s.steps, s.avg_daily,
    case when s.members >= 5
         then (rank() over (order by (s.members >= 5) desc, s.avg_daily desc))::integer
         else null end,
    exists (select 1 from public.maidan_team_members m
            where m.challenge_id = ch.id and m.user_id = auth.uid() and m.place_id = s.place_id),
    (select ms.steps from member_steps ms where ms.user_id = auth.uid())
  from scored s
  cross join ch
  order by (s.members >= 5) desc, s.avg_daily desc, s.name;
$$;

revoke execute on function public.join_maidan_team(uuid, uuid) from public, anon;
revoke execute on function public.get_maidan_challenge() from public, anon;
grant execute on function public.join_maidan_team(uuid, uuid) to authenticated;
grant execute on function public.get_maidan_challenge() to authenticated;
