-- Family Health Circle (Milestone 7).
--
-- A small private group (up to 12 people) that family members join with an
-- invite code, to encourage each other. NOT YET APPLIED: the app keeps it
-- hidden until FEATURES.familyCircle is switched on (src/lib/features.ts).
--
-- What members can see about each other, and only while that member's
-- "share" switch is on:
--   - today's steps and their daily step goal
--   - their walking streak (days in a row with steps)
--   - whether they did today's health check-in (not the answers)
-- Nothing else: no mood, sleep, water, readings, medical records or
-- location. Names come from profiles.full_name.
--
-- Security model (same as elder check-in in 20261202090100)
-- - RLS on, all table privileges revoked from anon and authenticated, no
--   policies: clients cannot read or write these tables directly.
-- - Every action is a SECURITY DEFINER function that checks auth.uid() and
--   circle membership. SECURITY DEFINER is needed because a member must
--   read other members' steps and check-in rows, which their own RLS
--   policies (owner-only) rightly block. Each function returns only the
--   fields listed above, and only for circles the caller belongs to.
-- - Guests (anonymous users) cannot create or join circles.
-- - Wrong invite codes are limited to 5 per account per 24 hours.
-- - "Today" means today in Kolkata (Asia/Kolkata).
--
-- Limits: one circle per person (v1), 12 members per circle.

begin;

-- ===========================================================================
-- Tables
-- ===========================================================================

create table if not exists public.chalega_family_circles (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users (id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 2 and 40),
  invite_code  text not null unique,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists chalega_family_circles_owner_idx
  on public.chalega_family_circles (owner_id);

create table if not exists public.chalega_family_circle_members (
  circle_id  uuid not null references public.chalega_family_circles (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  sharing    boolean not null default true,
  joined_at  timestamptz not null default now(),
  primary key (circle_id, user_id),
  -- One circle per person in v1.
  constraint chalega_family_circle_members_one_circle unique (user_id)
);

create table if not exists public.chalega_family_join_attempts (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references auth.users (id) on delete cascade,
  succeeded     boolean not null,
  attempted_at  timestamptz not null default now()
);

create index if not exists chalega_family_join_attempts_user_idx
  on public.chalega_family_join_attempts (user_id, attempted_at);

alter table public.chalega_family_circles         enable row level security;
alter table public.chalega_family_circle_members  enable row level security;
alter table public.chalega_family_join_attempts   enable row level security;

revoke all on table public.chalega_family_circles        from public, anon, authenticated;
revoke all on table public.chalega_family_circle_members from public, anon, authenticated;
revoke all on table public.chalega_family_join_attempts  from public, anon, authenticated;

-- ===========================================================================
-- Internal helpers (not callable by clients)
-- ===========================================================================

-- 8-character code from an unambiguous alphabet, from a secure random source.
create or replace function public.chalega_new_family_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  loop
    select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', get_byte(b.bytes, i) % 32 + 1, 1), '' order by i)
      into v_code
      from (select extensions.gen_random_bytes(8) as bytes) b, generate_series(0, 7) i;
    exit when not exists (select 1 from public.chalega_family_circles c where c.invite_code = v_code);
  end loop;
  return v_code;
end;
$$;

-- Days in a row, ending today (Kolkata), with steps above zero. Same rule as
-- the Health tab's streak. Looks back at most 366 days.
create or replace function public.chalega_step_streak(p_user_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  days as (
    select (t.d - g.n) as day, g.n
      from today t, generate_series(0, 365) as g(n)
  ),
  missing as (
    select min(d.n) as first_gap
      from days d
     where not exists (
       select 1 from public.daily_steps s
        where s.user_id = p_user_id and s.step_date = d.day and s.steps > 0
     )
  )
  select coalesce((select first_gap from missing), 366)::integer;
$$;

revoke all on function public.chalega_new_family_code() from public, anon, authenticated;
revoke all on function public.chalega_step_streak(uuid) from public, anon, authenticated;

-- ===========================================================================
-- Client functions
-- ===========================================================================

-- Create a circle; the caller becomes its owner and first member.
create or replace function public.family_create_circle(p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
  v_code text;
begin
  if not public.chalega_is_registered_user() then
    raise exception 'Please create an account to start a family circle.';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 40 then
    raise exception 'Give the circle a name of 2 to 40 characters.';
  end if;
  if exists (select 1 from public.chalega_family_circle_members m where m.user_id = auth.uid()) then
    raise exception 'You are already in a family circle. Leave it first to start a new one.';
  end if;

  v_code := public.chalega_new_family_code();
  insert into public.chalega_family_circles (owner_id, name, invite_code)
  values (auth.uid(), v_name, v_code)
  returning id into v_id;

  insert into public.chalega_family_circle_members (circle_id, user_id) values (v_id, auth.uid());

  return jsonb_build_object('id', v_id, 'code', v_code);
end;
$$;

-- Join with a code. Returns {"ok": true, "name": circle name} or
-- {"ok": false, "message": ...}. A wrong code returns ok = false instead of
-- raising, so the attempt record is kept and the limit works.
create or replace function public.family_join_with_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_circle public.chalega_family_circles%rowtype;
begin
  if not public.chalega_is_registered_user() then
    raise exception 'Please create an account to join a family circle.';
  end if;

  -- Serialise attempts per account so parallel requests can't skip the limit.
  perform pg_advisory_xact_lock(hashtext('chalega_family_join:' || auth.uid()::text));

  if (select count(*) from public.chalega_family_join_attempts a
       where a.user_id = auth.uid() and not a.succeeded
         and a.attempted_at > now() - interval '24 hours') >= 5 then
    return jsonb_build_object('ok', false,
      'message', 'Too many wrong codes. Please check the code with your family and try again tomorrow.');
  end if;

  select * into v_circle
    from public.chalega_family_circles c
   where c.invite_code = upper(btrim(coalesce(p_code, '')));

  if v_circle.id is null then
    insert into public.chalega_family_join_attempts (user_id, succeeded) values (auth.uid(), false);
    return jsonb_build_object('ok', false,
      'message', 'That code was not found. Please check it with your family.');
  end if;

  if exists (select 1 from public.chalega_family_circle_members m
              where m.user_id = auth.uid() and m.circle_id = v_circle.id) then
    return jsonb_build_object('ok', true, 'name', v_circle.name);
  end if;

  if exists (select 1 from public.chalega_family_circle_members m where m.user_id = auth.uid()) then
    return jsonb_build_object('ok', false,
      'message', 'You are already in a family circle. Leave it first to join another.');
  end if;

  -- Lock the circle row so two people can't both take the last place.
  perform 1 from public.chalega_family_circles c where c.id = v_circle.id for update;
  if (select count(*) from public.chalega_family_circle_members m where m.circle_id = v_circle.id) >= 12 then
    return jsonb_build_object('ok', false, 'message', 'This circle is full (12 people).');
  end if;

  insert into public.chalega_family_join_attempts (user_id, succeeded) values (auth.uid(), true);
  insert into public.chalega_family_circle_members (circle_id, user_id) values (v_circle.id, auth.uid());

  return jsonb_build_object('ok', true, 'name', v_circle.name);
end;
$$;

-- The caller's circle, or no row. The invite code is only shown to the owner.
create or replace function public.family_get_my_circle()
returns table (
  circle_id uuid, name text, is_owner boolean, invite_code text,
  member_count integer, my_sharing boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, c.owner_id = auth.uid(),
         case when c.owner_id = auth.uid() then c.invite_code end,
         (select count(*)::integer from public.chalega_family_circle_members x where x.circle_id = c.id),
         m.sharing
    from public.chalega_family_circle_members m
    join public.chalega_family_circles c on c.id = m.circle_id
   where m.user_id = auth.uid();
$$;

-- Members of the caller's circle with what they share. Stats are null for
-- members who have turned sharing off (the caller always sees their own).
create or replace function public.family_list_members()
returns table (
  user_id uuid, name text, is_owner boolean, is_me boolean, sharing boolean,
  steps_today integer, step_goal integer, streak_days integer, checked_in_today boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select m.circle_id from public.chalega_family_circle_members m where m.user_id = auth.uid()
  ),
  today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select m.user_id,
         coalesce(nullif(btrim(p.full_name), ''), 'Family member'),
         c.owner_id = m.user_id,
         m.user_id = auth.uid(),
         m.sharing,
         case when m.sharing or m.user_id = auth.uid() then
           coalesce((select s.steps from public.daily_steps s, today t
                      where s.user_id = m.user_id and s.step_date = t.d), 0)
         end,
         case when m.sharing or m.user_id = auth.uid() then
           coalesce(nullif(p.daily_step_goal, 0), 4000)
         end,
         case when m.sharing or m.user_id = auth.uid() then public.chalega_step_streak(m.user_id) end,
         case when m.sharing or m.user_id = auth.uid() then
           exists (select 1 from public.daily_health_checkins h, today t
                    where h.user_id = m.user_id and h.checkin_date = t.d)
         end
    from mine
    join public.chalega_family_circle_members m on m.circle_id = mine.circle_id
    join public.chalega_family_circles c on c.id = m.circle_id
    left join public.profiles p on p.id = m.user_id
   order by (m.user_id = auth.uid()) desc, m.joined_at;
$$;

-- Turn sharing of the caller's own activity on or off.
create or replace function public.family_set_sharing(p_sharing boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_sharing is null then
    raise exception 'Choose whether to share.';
  end if;
  update public.chalega_family_circle_members
     set sharing = p_sharing
   where user_id = auth.uid();
  if not found then
    raise exception 'You are not in a family circle.';
  end if;
end;
$$;

-- Leave the circle. If the owner leaves, the longest-standing member becomes
-- the owner; if nobody is left, the circle is deleted.
create or replace function public.family_leave_circle()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_circle uuid;
  v_next uuid;
begin
  select m.circle_id into v_circle
    from public.chalega_family_circle_members m where m.user_id = auth.uid();
  if v_circle is null then
    return;
  end if;

  perform 1 from public.chalega_family_circles c where c.id = v_circle for update;

  delete from public.chalega_family_circle_members
   where circle_id = v_circle and user_id = auth.uid();

  select m.user_id into v_next
    from public.chalega_family_circle_members m
   where m.circle_id = v_circle
   order by m.joined_at
   limit 1;

  if v_next is null then
    delete from public.chalega_family_circles where id = v_circle;
  else
    update public.chalega_family_circles
       set owner_id = v_next, updated_at = now()
     where id = v_circle and owner_id = auth.uid();
  end if;
end;
$$;

-- The owner removes someone from the circle.
create or replace function public.family_remove_member(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_circle uuid;
begin
  select c.id into v_circle
    from public.chalega_family_circles c where c.owner_id = auth.uid();
  if v_circle is null then
    raise exception 'Only the circle owner can remove people.';
  end if;
  if p_user_id is null or p_user_id = auth.uid() then
    raise exception 'To leave your own circle, use Leave circle.';
  end if;
  delete from public.chalega_family_circle_members
   where circle_id = v_circle and user_id = p_user_id;
  if not found then
    raise exception 'That person is not in your circle.';
  end if;
end;
$$;

-- The owner replaces the invite code, so the old one stops working.
create or replace function public.family_new_invite_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  if not exists (select 1 from public.chalega_family_circles c where c.owner_id = auth.uid()) then
    raise exception 'Only the circle owner can change the code.';
  end if;
  v_code := public.chalega_new_family_code();
  update public.chalega_family_circles
     set invite_code = v_code, updated_at = now()
   where owner_id = auth.uid();
  return v_code;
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
    'public.family_create_circle(text)',
    'public.family_join_with_code(text)',
    'public.family_get_my_circle()',
    'public.family_list_members()',
    'public.family_set_sharing(boolean)',
    'public.family_leave_circle()',
    'public.family_remove_member(uuid)',
    'public.family_new_invite_code()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$$;

commit;
