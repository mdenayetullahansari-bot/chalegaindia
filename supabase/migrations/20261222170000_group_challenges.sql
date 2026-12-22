-- Group challenges for clubs, schools, colleges and companies.
--
-- Anyone signed in can start a group and becomes its organiser. The group has
-- a join code to share with members (WhatsApp, notice board), and optional
-- teams such as departments, classes or houses. Organisers create step
-- challenges with dates; members appear on the group's leaderboard (first
-- name and initial) and their team on the team board (average daily steps per
-- member, so team size doesn't decide). Steps come from daily_steps, which
-- the app already saves. Free during the pilot.

create table if not exists public.walk_groups_org (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 60),
  kind text not null check (kind in ('club', 'school', 'college', 'company', 'other')),
  join_code text not null unique,
  owner_id uuid not null references auth.users (id) on delete cascade,
  teams text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists public.walk_group_members (
  group_id uuid not null references public.walk_groups_org (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  team text,
  role text not null default 'member' check (role in ('organiser', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table if not exists public.walk_group_challenges (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.walk_groups_org (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 80),
  starts_on date not null,
  ends_on date not null,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on <= 92)
);

alter table public.walk_groups_org enable row level security;
alter table public.walk_group_members enable row level security;
alter table public.walk_group_challenges enable row level security;
revoke all on public.walk_groups_org, public.walk_group_members, public.walk_group_challenges from anon, authenticated;

create or replace function public.is_walk_group_organiser(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.walk_group_members
                 where group_id = p_group_id and user_id = auth.uid() and role = 'organiser');
$$;

create or replace function public.create_walk_group(p_name text, p_kind text, p_teams text[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_code text;
  v_teams text[];
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;
  if (select count(*) from public.walk_groups_org where owner_id = auth.uid()) >= 10 then
    raise exception 'You can start up to 10 groups.';
  end if;
  select coalesce(array_agg(distinct left(btrim(t), 40)) filter (where btrim(t) <> ''), '{}')
    into v_teams from unnest(coalesce(p_teams, '{}')) t;
  if array_length(v_teams, 1) > 30 then
    raise exception 'A group can have up to 30 teams.';
  end if;
  loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (select 1 from public.walk_groups_org where join_code = v_code);
  end loop;
  insert into public.walk_groups_org (name, kind, join_code, owner_id, teams)
  values (btrim(p_name), p_kind, v_code, auth.uid(), v_teams)
  returning id into v_id;
  insert into public.walk_group_members (group_id, user_id, role) values (v_id, auth.uid(), 'organiser');
  return v_id;
end;
$$;

-- Join with a code. Returns the group id. Call again with a team to change team.
create or replace function public.join_walk_group(p_code text, p_team text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.walk_groups_org%rowtype;
  v_team text := nullif(btrim(coalesce(p_team, '')), '');
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;
  select * into v_group from public.walk_groups_org where join_code = upper(btrim(p_code));
  if not found then
    raise exception 'No group has that code.';
  end if;
  if v_team is not null and not (v_team = any (v_group.teams)) then
    raise exception 'That team is not in this group.';
  end if;
  if (select count(*) from public.walk_group_members where group_id = v_group.id) >= 5000 then
    raise exception 'This group is full.';
  end if;
  insert into public.walk_group_members (group_id, user_id, team)
  values (v_group.id, auth.uid(), v_team)
  on conflict (group_id, user_id) do update set team = excluded.team;
  return v_group.id;
end;
$$;

create or replace function public.leave_walk_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.walk_groups_org where id = p_group_id and owner_id = auth.uid()) then
    raise exception 'The organiser who started the group cannot leave it.';
  end if;
  delete from public.walk_group_members where group_id = p_group_id and user_id = auth.uid();
end;
$$;

create or replace function public.list_my_walk_groups()
returns table (
  id uuid,
  name text,
  kind text,
  join_code text,
  teams text[],
  my_team text,
  is_organiser boolean,
  members integer,
  live_challenges integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.name, g.kind, g.join_code, g.teams, m.team, m.role = 'organiser',
         (select count(*)::integer from public.walk_group_members x where x.group_id = g.id),
         (select count(*)::integer from public.walk_group_challenges c
          where c.group_id = g.id and c.ends_on >= (now() at time zone 'Asia/Kolkata')::date)
  from public.walk_group_members m
  join public.walk_groups_org g on g.id = m.group_id
  where m.user_id = auth.uid()
  order by g.created_at desc;
$$;

create or replace function public.create_walk_group_challenge(p_group_id uuid, p_title text, p_starts_on date, p_ends_on date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.is_walk_group_organiser(p_group_id) then
    raise exception 'Only organisers can create challenges.';
  end if;
  if p_starts_on < (now() at time zone 'Asia/Kolkata')::date - 7 then
    raise exception 'A challenge cannot start more than a week ago.';
  end if;
  insert into public.walk_group_challenges (group_id, title, starts_on, ends_on)
  values (p_group_id, btrim(p_title), p_starts_on, p_ends_on)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.list_walk_group_challenges(p_group_id uuid)
returns table (id uuid, title text, starts_on date, ends_on date)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.walk_group_members m where m.group_id = p_group_id and m.user_id = auth.uid()) then
    raise exception 'You are not in this group.';
  end if;
  return query
  select c.id, c.title, c.starts_on, c.ends_on from public.walk_group_challenges c
  where c.group_id = p_group_id
  order by (c.ends_on < (now() at time zone 'Asia/Kolkata')::date), c.starts_on desc;
end;
$$;

-- One board for a challenge: kind 'person' rows (top 50 and the caller) and
-- kind 'team' rows (every team with members).
create or replace function public.get_walk_group_board(p_challenge_id uuid)
returns table (
  kind text,
  rank integer,
  label text,
  team text,
  members integer,
  steps bigint,
  average_daily integer,
  is_me boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ch public.walk_group_challenges%rowtype;
  v_upto date;
  v_days integer;
begin
  select * into v_ch from public.walk_group_challenges c where c.id = p_challenge_id;
  if not found or not exists (
    select 1 from public.walk_group_members m where m.group_id = v_ch.group_id and m.user_id = auth.uid()
  ) then
    raise exception 'You are not in this group.';
  end if;
  v_upto := least(v_ch.ends_on, (now() at time zone 'Asia/Kolkata')::date);
  v_days := greatest(1, v_upto - v_ch.starts_on + 1);

  return query
  with per as (
    select m.user_id as uid, m.team as tm,
           coalesce((select sum(ds.steps) from public.daily_steps ds
                     where ds.user_id = m.user_id and ds.step_date between v_ch.starts_on and v_upto), 0)::bigint as s
    from public.walk_group_members m
    where m.group_id = v_ch.group_id
  ),
  people as (
    select p.uid, p.tm, p.s, row_number() over (order by p.s desc, p.uid)::integer as rnk from per p
  ),
  tms as (
    select p.tm, count(*)::integer as n, sum(p.s)::bigint as s
    from per p where p.tm is not null group by p.tm
  )
  select 'person'::text, pe.rnk,
         case when pe.uid = auth.uid() then coalesce(nullif(trim(pr.full_name), ''), 'You')
              else coalesce(nullif(trim(split_part(trim(pr.full_name), ' ', 1) || ' ' ||
                   left(nullif(split_part(trim(pr.full_name), ' ', 2), ''), 1)), ''), 'Chalega Walker') end,
         pe.tm, 1, pe.s, (pe.s / v_days)::integer, pe.uid = auth.uid()
  from people pe
  left join public.profiles pr on pr.id = pe.uid
  where pe.rnk <= 50 or pe.uid = auth.uid()
  union all
  select 'team'::text,
         (row_number() over (order by t.s::numeric / t.n desc, t.tm))::integer,
         t.tm, t.tm, t.n, t.s, (t.s / t.n / v_days)::integer,
         exists (select 1 from per p where p.uid = auth.uid() and p.tm = t.tm)
  from tms t
  order by 1, 2;
end;
$$;

revoke execute on function public.is_walk_group_organiser(uuid) from public, anon;
revoke execute on function public.create_walk_group(text, text, text[]) from public, anon;
revoke execute on function public.join_walk_group(text, text) from public, anon;
revoke execute on function public.leave_walk_group(uuid) from public, anon;
revoke execute on function public.list_my_walk_groups() from public, anon;
revoke execute on function public.create_walk_group_challenge(uuid, text, date, date) from public, anon;
revoke execute on function public.list_walk_group_challenges(uuid) from public, anon;
revoke execute on function public.get_walk_group_board(uuid) from public, anon;
grant execute on function public.is_walk_group_organiser(uuid) to authenticated;
grant execute on function public.create_walk_group(text, text, text[]) to authenticated;
grant execute on function public.join_walk_group(text, text) to authenticated;
grant execute on function public.leave_walk_group(uuid) to authenticated;
grant execute on function public.list_my_walk_groups() to authenticated;
grant execute on function public.create_walk_group_challenge(uuid, text, date, date) to authenticated;
grant execute on function public.list_walk_group_challenges(uuid) to authenticated;
grant execute on function public.get_walk_group_board(uuid) to authenticated;
