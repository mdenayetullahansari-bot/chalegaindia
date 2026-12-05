-- Push tokens for order notifications (launch item 1, step A).
--
-- The app saves this phone's Expo push token after the person allows
-- notifications, and removes it when they sign out. Step B (a later
-- migration) sends order status updates to these tokens.
--
-- public.push_tokens
-- - One row per phone (the token is the key). A token belongs to whoever
--   signed in on that phone most recently, so a shared or handed-down phone
--   stops getting the previous person's order updates.
-- - Deleted with the account (profiles cascade).
-- - No direct access for app users: RLS on, all privileges revoked from
--   anon and authenticated. The app uses the two functions below.
--
-- register_push_token / unregister_push_token are SECURITY DEFINER with a
-- fixed search_path because moving a token from one account to another
-- changes a row the caller does not own, which RLS would (rightly) block for
-- direct writes. Each function only ever acts for auth.uid() and checks the
-- token's format.

begin;

create table if not exists public.push_tokens (
  token text primary key
    check (char_length(token) between 20 and 200
           and token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$'),
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text not null check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_tokens_user_id_idx on public.push_tokens(user_id);

alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;
grant all on public.push_tokens to service_role;

create or replace function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_token text := trim(p_token);
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if v_token is null
     or char_length(v_token) not between 20 and 200
     or v_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$' then
    raise exception 'Invalid push token.' using errcode = '22023';
  end if;

  if p_platform not in ('android', 'ios') then
    raise exception 'Invalid platform.' using errcode = '22023';
  end if;

  insert into public.push_tokens (token, user_id, platform)
  values (v_token, v_user_id, p_platform)
  on conflict (token) do update
     set user_id = excluded.user_id,
         platform = excluded.platform,
         updated_at = now();

  -- Keep at most 10 phones per person (oldest dropped).
  delete from public.push_tokens t
   where t.user_id = v_user_id
     and t.token in (
       select token from public.push_tokens
        where user_id = v_user_id
        order by updated_at desc
        offset 10
     );
end;
$$;

create or replace function public.unregister_push_token(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  delete from public.push_tokens
   where token = trim(p_token)
     and user_id = auth.uid();
end;
$$;

revoke execute on function public.register_push_token(text, text) from public, anon;
revoke execute on function public.unregister_push_token(text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;

commit;
