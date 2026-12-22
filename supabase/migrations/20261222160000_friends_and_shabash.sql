-- Friends and Shabash cheers.
--
-- Everyone has a friend code. Sharing it (for example on WhatsApp) is the
-- consent: whoever enters it becomes a friend both ways, and friends see each
-- other's steps today, this week and streak. Either can remove the other.
-- A Shabash is a one-tap cheer, once per friend per day, sent as a push.

create table if not exists public.friend_codes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.friendships (
  user_id uuid not null references auth.users (id) on delete cascade,
  friend_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

create table if not exists public.shabash_cheers (
  from_id uuid not null references auth.users (id) on delete cascade,
  to_id uuid not null references auth.users (id) on delete cascade,
  cheer_date date not null,
  created_at timestamptz not null default now(),
  primary key (from_id, to_id, cheer_date)
);

alter table public.friend_codes enable row level security;
alter table public.friendships enable row level security;
alter table public.shabash_cheers enable row level security;
revoke all on public.friend_codes, public.friendships, public.shabash_cheers from anon, authenticated;

create or replace function public.get_my_friend_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;
  select code into v_code from public.friend_codes where user_id = auth.uid();
  if v_code is null then
    loop
      v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
      exit when not exists (select 1 from public.friend_codes where code = v_code);
    end loop;
    insert into public.friend_codes (user_id, code) values (auth.uid(), v_code);
  end if;
  return v_code;
end;
$$;

create or replace function public.add_friend_by_code(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_friend uuid;
  v_name text;
begin
  if v_me is null then
    raise exception 'Authentication required.';
  end if;
  select user_id into v_friend from public.friend_codes where code = upper(trim(p_code));
  if v_friend is null then
    raise exception 'No one has that friend code.';
  end if;
  if v_friend = v_me then
    raise exception 'That is your own code.';
  end if;
  if (select count(*) from public.friendships where user_id = v_me) >= 100 then
    raise exception 'You can have up to 100 friends.';
  end if;
  insert into public.friendships (user_id, friend_id) values (v_me, v_friend), (v_friend, v_me)
  on conflict do nothing;
  select coalesce(nullif(trim(full_name), ''), 'Chalega Walker') into v_name from public.profiles where id = v_friend;
  return v_name;
end;
$$;

create or replace function public.remove_friend(p_friend_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.friendships
  where (user_id = auth.uid() and friend_id = p_friend_id)
     or (user_id = p_friend_id and friend_id = auth.uid());
$$;

create or replace function public.list_friends()
returns table (
  friend_id uuid,
  name text,
  steps_today integer,
  steps_week integer,
  streak integer,
  cheered_today boolean,
  cheered_me_today boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select
    f.friend_id,
    coalesce(nullif(trim(p.full_name), ''), 'Chalega Walker'),
    coalesce((select ds.steps from public.daily_steps ds, today where ds.user_id = f.friend_id and ds.step_date = today.d), 0),
    coalesce((select sum(ds.steps)::integer from public.daily_steps ds, today
              where ds.user_id = f.friend_id and ds.step_date between today.d - 6 and today.d), 0),
    public.chalega_step_streak(f.friend_id),
    exists (select 1 from public.shabash_cheers c, today where c.from_id = auth.uid() and c.to_id = f.friend_id and c.cheer_date = today.d),
    exists (select 1 from public.shabash_cheers c, today where c.from_id = f.friend_id and c.to_id = auth.uid() and c.cheer_date = today.d)
  from public.friendships f
  left join public.profiles p on p.id = f.friend_id
  where f.user_id = auth.uid()
  order by 4 desc;
$$;

create or replace function public.send_shabash(p_friend_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_name text;
  v_messages jsonb;
begin
  if v_me is null then
    raise exception 'Authentication required.';
  end if;
  if not exists (select 1 from public.friendships where user_id = v_me and friend_id = p_friend_id) then
    raise exception 'You can cheer only your friends.';
  end if;
  insert into public.shabash_cheers (from_id, to_id, cheer_date) values (v_me, p_friend_id, v_today)
  on conflict do nothing;
  if not found then
    return;
  end if;

  select coalesce(nullif(split_part(trim(full_name), ' ', 1), ''), 'A friend') into v_name
  from public.profiles where id = v_me;

  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', 'Shabash from ' || v_name || '! 👏',
           'body', v_name || ' cheered your walking today. Keep going!',
           'sound', 'default',
           'channelId', 'orders',
           'data', jsonb_build_object('url', '/friends')))
    into v_messages
    from public.push_tokens t
   where t.user_id = p_friend_id;

  if v_messages is not null then
    begin
      perform net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        body := v_messages,
        params := '{}'::jsonb,
        headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb,
        timeout_milliseconds := 5000
      );
    exception when others then
      raise warning 'Shabash push failed: %', sqlerrm;
    end;
  end if;
end;
$$;

revoke execute on function public.get_my_friend_code() from public, anon;
revoke execute on function public.add_friend_by_code(text) from public, anon;
revoke execute on function public.remove_friend(uuid) from public, anon;
revoke execute on function public.list_friends() from public, anon;
revoke execute on function public.send_shabash(uuid) from public, anon;
grant execute on function public.get_my_friend_code() to authenticated;
grant execute on function public.add_friend_by_code(text) to authenticated;
grant execute on function public.remove_friend(uuid) to authenticated;
grant execute on function public.list_friends() to authenticated;
grant execute on function public.send_shabash(uuid) to authenticated;
