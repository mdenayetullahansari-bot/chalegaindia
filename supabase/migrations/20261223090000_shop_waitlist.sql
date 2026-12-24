-- Shop preview: people can browse the Bazaar and fill a basket before ordering
-- opens. At checkout they see "coming soon" and can ask to be told when it
-- opens. One row per person; the basket size shows what they wanted.

create table if not exists public.shop_waitlist (
  user_id uuid primary key references auth.users (id) on delete cascade,
  items integer not null default 0 check (items between 0 and 999),
  basket_total integer not null default 0 check (basket_total between 0 and 10000000),
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.shop_waitlist enable row level security;
-- No policies: read and written only through the functions below.

/** Adds or refreshes the caller on the waitlist. Returns how many people are on it. */
create or replace function public.join_shop_waitlist(p_items integer, p_total integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
begin
  if v_uid is null then
    raise exception 'not_signed_in';
  end if;

  insert into public.shop_waitlist (user_id, items, basket_total)
  values (v_uid, greatest(0, least(coalesce(p_items, 0), 999)), greatest(0, least(coalesce(p_total, 0), 10000000)))
  on conflict (user_id) do update
    set items = excluded.items,
        basket_total = excluded.basket_total,
        updated_at = now();

  select count(*) into v_count from public.shop_waitlist;
  return v_count;
end;
$$;

/** Whether the caller is already on the waitlist. */
create or replace function public.am_i_on_shop_waitlist()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.shop_waitlist where user_id = auth.uid());
$$;

revoke all on function public.join_shop_waitlist(integer, integer) from public, anon;
revoke all on function public.am_i_on_shop_waitlist() from public, anon;
grant execute on function public.join_shop_waitlist(integer, integer) to authenticated;
grant execute on function public.am_i_on_shop_waitlist() to authenticated;
