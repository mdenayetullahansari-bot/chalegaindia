-- Local partner rewards: Chalega Points buy real offers from Kolkata shops.
--
-- A partner reward is a row of chalega_reward_catalog with reward_type
-- 'partner_discount'. Redeeming one spends the points and gives the walker a code
-- (CK-XXXXXX) to show at the shop. In front of the shopkeeper, the walker taps
-- "Mark as used", so the code works once. Each walker can redeem each offer
-- once. Admins add and edit offers from the app (Admin → Partner rewards).

alter table public.chalega_reward_catalog
  add column if not exists partner_area text,
  add column if not exists valid_until date,
  add column if not exists stock integer check (stock is null or stock >= 0),
  add column if not exists terms text;

create table if not exists public.partner_reward_codes (
  id uuid primary key default gen_random_uuid(),
  reward_id text not null references public.chalega_reward_catalog (id),
  user_id uuid not null references auth.users (id) on delete cascade,
  code text not null unique,
  points_spent integer not null,
  transaction_id uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  unique (reward_id, user_id)
);

alter table public.partner_reward_codes enable row level security;

drop policy if exists "Walkers see their own partner codes" on public.partner_reward_codes;
create policy "Walkers see their own partner codes"
  on public.partner_reward_codes for select to authenticated
  using (user_id = auth.uid());

revoke insert, update, delete on public.partner_reward_codes from anon, authenticated;
grant select on public.partner_reward_codes to authenticated;

-- Redeem a partner offer: spend the points and get a code.
create or replace function public.redeem_partner_reward(p_reward_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_reward public.chalega_reward_catalog%rowtype;
  v_points integer;
  v_balance integer;
  v_key text;
  v_tx uuid;
  v_code text;
  v_expires timestamptz;
  v_existing public.partner_reward_codes%rowtype;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if v_user is null then
    raise exception 'Authentication required.';
  end if;

  select * into v_reward
  from public.chalega_reward_catalog
  where id = trim(p_reward_id)
  for update;

  if not found or v_reward.active is distinct from true or v_reward.reward_type <> 'partner_discount' then
    raise exception 'This offer is not available.';
  end if;

  select * into v_existing
  from public.partner_reward_codes
  where reward_id = v_reward.id and user_id = v_user;

  if found then
    return jsonb_build_object('success', true, 'already_redeemed', true, 'code', v_existing.code,
                              'expires_at', v_existing.expires_at);
  end if;

  if v_reward.valid_until is not null and v_reward.valid_until < v_today then
    raise exception 'This offer has ended.';
  end if;

  if v_reward.stock is not null
     and (select count(*) from public.partner_reward_codes c where c.reward_id = v_reward.id) >= v_reward.stock then
    raise exception 'This offer has run out.';
  end if;

  select points into v_points from public.profiles where id = v_user for update;
  if not found then
    raise exception 'Profile not found.';
  end if;
  v_points := coalesce(v_points, 0);

  v_key := 'reward_redemption:' || v_user::text || ':' || v_reward.id;

  -- Already paid through the older redeem_chalega_reward path: give the code
  -- without charging again.
  select t.id into v_tx from public.chalega_points_transactions t where t.transaction_key = v_key;

  if v_tx is null then
    if v_points < v_reward.cost then
      raise exception 'Insufficient Chalega Coins.';
    end if;
    v_balance := v_points - v_reward.cost;

    update public.profiles set points = v_balance, updated_at = now() where id = v_user;

    insert into public.chalega_points_transactions
      (user_id, amount, balance_after, transaction_type, transaction_key, description)
    values
      (v_user, -v_reward.cost, v_balance, 'reward_redemption', v_key,
       'Reward redeemed: ' || v_reward.title)
    returning id into v_tx;
  else
    v_balance := v_points;
  end if;

  loop
    v_code := 'CK-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (select 1 from public.partner_reward_codes c where c.code = v_code);
  end loop;

  v_expires := least(
    now() + interval '30 days',
    coalesce(((v_reward.valid_until + 1)::timestamp at time zone 'Asia/Kolkata'), now() + interval '30 days')
  );

  insert into public.partner_reward_codes (reward_id, user_id, code, points_spent, transaction_id, expires_at)
  values (v_reward.id, v_user, v_code, v_reward.cost, v_tx, v_expires);

  return jsonb_build_object('success', true, 'already_redeemed', false, 'code', v_code,
                            'expires_at', v_expires, 'balance', v_balance);
end;
$$;

-- The walker's codes, newest first.
create or replace function public.get_my_partner_codes()
returns table (
  code text,
  reward_id text,
  title text,
  emoji text,
  partner_name text,
  partner_area text,
  terms text,
  created_at timestamptz,
  expires_at timestamptz,
  used_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.code, c.reward_id, r.title, r.emoji, r.partner_name, r.partner_area, r.terms,
         c.created_at, c.expires_at, c.used_at
  from public.partner_reward_codes c
  join public.chalega_reward_catalog r on r.id = c.reward_id
  where c.user_id = auth.uid()
  order by c.created_at desc;
$$;

-- Tapped by the walker in front of the shopkeeper. A code works once.
create or replace function public.use_my_partner_code(p_code text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.partner_reward_codes%rowtype;
begin
  select * into v_row
  from public.partner_reward_codes
  where code = upper(trim(p_code)) and user_id = auth.uid()
  for update;

  if not found then
    raise exception 'Code not found.';
  end if;
  if v_row.used_at is not null then
    return v_row.used_at;
  end if;
  if v_row.expires_at < now() then
    raise exception 'This code has expired.';
  end if;

  update public.partner_reward_codes set used_at = now() where id = v_row.id;
  return now();
end;
$$;

-- Admin: every partner offer with how many codes were given and used.
create or replace function public.admin_list_partner_rewards()
returns table (
  id text,
  emoji text,
  title text,
  description text,
  partner_name text,
  partner_area text,
  cost integer,
  stock integer,
  valid_until date,
  terms text,
  active boolean,
  redeemed integer,
  used integer
)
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
  select r.id, r.emoji, r.title, r.description, r.partner_name, r.partner_area, r.cost, r.stock,
         r.valid_until, r.terms, r.active,
         (select count(*)::integer from public.partner_reward_codes c where c.reward_id = r.id),
         (select count(*)::integer from public.partner_reward_codes c where c.reward_id = r.id and c.used_at is not null)
  from public.chalega_reward_catalog r
  where r.reward_type = 'partner_discount'
  order by r.active desc, r.sort_order, r.created_at desc;
end;
$$;

-- Admin: add an offer (p_id null) or change one.
create or replace function public.admin_save_partner_reward(
  p_id text,
  p_title text,
  p_description text,
  p_partner_name text,
  p_partner_area text,
  p_cost integer,
  p_stock integer,
  p_valid_until date,
  p_terms text,
  p_emoji text,
  p_active boolean
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text;
begin
  if not public.is_chalega_admin() then
    raise exception 'Admins only.';
  end if;
  if coalesce(trim(p_title), '') = '' or coalesce(trim(p_partner_name), '') = '' then
    raise exception 'Title and partner name are required.';
  end if;
  if p_cost is null or p_cost < 1 or p_cost > 100000 then
    raise exception 'Points must be between 1 and 100000.';
  end if;
  if p_stock is not null and p_stock < 0 then
    raise exception 'Stock cannot be negative.';
  end if;

  if p_id is null then
    v_id := 'partner-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    insert into public.chalega_reward_catalog
      (id, emoji, category, title, description, cost, reward_type, partner_name, redemption_mode,
       active, sort_order, metadata, partner_area, valid_until, stock, terms)
    values
      (v_id, coalesce(nullif(trim(p_emoji), ''), '🎁'), 'LOCAL OFFER', trim(p_title), coalesce(trim(p_description), ''),
       p_cost, 'partner_discount', trim(p_partner_name), 'one_time', coalesce(p_active, true), 100, '{}'::jsonb,
       nullif(trim(p_partner_area), ''), p_valid_until, p_stock, nullif(trim(p_terms), ''));
  else
    update public.chalega_reward_catalog
    set emoji = coalesce(nullif(trim(p_emoji), ''), emoji),
        title = trim(p_title),
        description = coalesce(trim(p_description), ''),
        cost = p_cost,
        partner_name = trim(p_partner_name),
        partner_area = nullif(trim(p_partner_area), ''),
        valid_until = p_valid_until,
        stock = p_stock,
        terms = nullif(trim(p_terms), ''),
        active = coalesce(p_active, active),
        updated_at = now()
    where id = p_id and reward_type = 'partner_discount'
    returning id into v_id;
    if v_id is null then
      raise exception 'Offer not found.';
    end if;
  end if;
  return v_id;
end;
$$;

revoke execute on function public.redeem_partner_reward(text) from public, anon;
revoke execute on function public.get_my_partner_codes() from public, anon;
revoke execute on function public.use_my_partner_code(text) from public, anon;
revoke execute on function public.admin_list_partner_rewards() from public, anon;
revoke execute on function public.admin_save_partner_reward(text, text, text, text, text, integer, integer, date, text, text, boolean) from public, anon;
grant execute on function public.redeem_partner_reward(text) to authenticated;
grant execute on function public.get_my_partner_codes() to authenticated;
grant execute on function public.use_my_partner_code(text) to authenticated;
grant execute on function public.admin_list_partner_rewards() to authenticated;
grant execute on function public.admin_save_partner_reward(text, text, text, text, text, integer, integer, date, text, text, boolean) to authenticated;
