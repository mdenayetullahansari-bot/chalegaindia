-- Points limits (launch item: protect the points economy).
--
-- Points buy real rewards, so the ways to earn them need limits an honest
-- person never reaches. Checked against production on 2026-12-05
-- (supabase/checks/points_limits_precheck.sql): the three functions below
-- had the same logic as 20261001191920_harden_step_referral_coin_backend.sql
-- (formatting only), and in the last 30 days the busiest day was 531 steps,
-- with no rewarded ads and no referral rewards. Nobody is affected today.
--
-- 1. Steps (sync_my_daily_steps)
--    - At most 60,000 steps a day are stored (was 200,000). Counts above it
--      are reduced to it, not refused.
--    - Steps can rise at most 3.5 per second of time passed since the last
--      sync (a fast run), or since midnight in Kolkata for the first sync of
--      the day. A faster jump is reduced, not refused. The app always sends
--      its full count for the day, so an honest total catches up at the
--      next sync.
--    Step missions, competitions and referrals all read daily_steps, so this
--    limits them too.
--
-- 2. Rewarded ads (issue_internal_chalega_coins)
--    - At most 5 rewarded ads are credited per person per day (Kolkata
--      time). Both ad endpoints (admob-reward-ssv via
--      process_verified_rewarded_ad, and rewarded-ad-ssv directly) come
--      through this function.
--    - An ad over the limit is recorded as a 'rejected' reward event with
--      reason 'daily_limit' and no points. It is not an error, so AdMob does
--      not keep resending it, and the app shows the reason.
--
-- 3. Referrals (qualify_my_referral)
--    - A referral qualifies only on 1,000 steps synced to the server. A
--      mission row the app marked complete no longer counts on its own.
--    - The person who referred gets at most 10 referral rewards in any 30
--      days. The new member still gets their own 25 points.
--
-- Unchanged: signatures, SECURITY DEFINER with a fixed search_path (they
-- write other people's balances and the points ledger, which callers cannot
-- write directly), grants, idempotency keys and return fields. New return
-- fields are only added.

begin;

-- The ad limit records refused ads with status 'rejected'. Stop here if the
-- live table does not allow it.
do $$
begin
  if not exists (
    select 1
      from pg_constraint c
     where c.conrelid = 'public.chalega_reward_events'::regclass
       and c.contype = 'c'
       and pg_get_constraintdef(c.oid) ilike '%rejected%'
  ) then
    raise exception 'chalega_reward_events does not allow status rejected; migration stopped.';
  end if;
end;
$$;

/* 1. Steps ---------------------------------------------------------------- */

create or replace function public.sync_my_daily_steps(
  p_step_date date,
  p_steps integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_user_id uuid;
  v_existing public.daily_steps%rowtype;
  v_since timestamptz;
  v_allowed_rise integer;
  v_wanted integer;
  v_final_steps integer;
  v_row public.daily_steps%rowtype;
  -- An honest maximum for one day, and for how fast steps can be taken.
  c_daily_max constant integer := 60000;
  c_steps_per_second constant numeric := 3.5;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  if p_step_date is null then
    raise exception 'Step date is required.';
  end if;

  if p_step_date < (current_date - 1)
     or p_step_date > (current_date + 1) then
    raise exception 'Step date is outside the allowed sync window.';
  end if;

  if p_steps is null
     or p_steps < 0
     or p_steps > 200000 then
    raise exception 'Invalid step count.';
  end if;

  select *
    into v_existing
    from public.daily_steps
   where user_id = v_user_id
     and step_date = p_step_date
   for update;

  -- Time since the last sync, or since the day began in Kolkata.
  if found then
    v_since := coalesce(v_existing.updated_at, v_existing.created_at, now());
  else
    v_since := p_step_date::timestamp at time zone 'Asia/Kolkata';
  end if;

  v_allowed_rise := floor(
    greatest(extract(epoch from (now() - v_since)), 0) * c_steps_per_second
  )::integer;

  v_wanted := least(p_steps, c_daily_max);

  v_final_steps := greatest(
    coalesce(v_existing.steps, 0),
    least(v_wanted, coalesce(v_existing.steps, 0) + v_allowed_rise)
  );

  insert into public.daily_steps (
    user_id,
    step_date,
    steps,
    distance_km,
    calories
  )
  values (
    v_user_id,
    p_step_date,
    v_final_steps,
    round((v_final_steps * 0.00072)::numeric, 3),
    round(v_final_steps * 0.04)
  )
  on conflict (user_id, step_date)
  do update
     set steps = greatest(public.daily_steps.steps, excluded.steps),
         distance_km = round(
           (greatest(public.daily_steps.steps, excluded.steps) * 0.00072)::numeric,
           3
         ),
         calories = round(
           greatest(public.daily_steps.steps, excluded.steps) * 0.04
         ),
         updated_at = now()
  returning * into v_row;

  return jsonb_build_object(
    'success', true,
    'step_date', v_row.step_date,
    'steps', v_row.steps,
    'distance_km', v_row.distance_km,
    'calories', v_row.calories,
    'limited', v_row.steps < least(p_steps, c_daily_max) or p_steps > c_daily_max
  );
end;
$function$;

revoke execute on function public.sync_my_daily_steps(date, integer)
  from public, anon;
grant execute on function public.sync_my_daily_steps(date, integer)
  to authenticated;

/* 2. Rewarded ads ---------------------------------------------------------- */

create or replace function public.issue_internal_chalega_coins(
  p_user_id uuid,
  p_amount integer,
  p_transaction_type text,
  p_transaction_key text,
  p_description text,
  p_event_type text default null,
  p_provider text default null,
  p_provider_event_id text default null,
  p_metadata jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_current_points integer;
  v_new_balance integer;
  v_transaction_id uuid;
  v_existing_event public.chalega_reward_events%rowtype;
  v_ads_today integer;
  c_ads_per_day constant integer := 5;
begin
  if p_user_id is null then
    raise exception 'User ID is required.';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Coin amount must be positive.';
  end if;

  if nullif(trim(p_transaction_type), '') is null then
    raise exception 'Transaction type is required.';
  end if;

  if nullif(trim(p_transaction_key), '') is null then
    raise exception 'Transaction key is required.';
  end if;

  select *
    into v_existing_event
    from public.chalega_reward_events
   where transaction_key = trim(p_transaction_key)
   for update;

  if found then
    select points
      into v_current_points
      from public.profiles
     where id = p_user_id;

    return jsonb_build_object(
      'success', true,
      'already_awarded', true,
      'event_id', v_existing_event.id,
      'transaction_id', null,
      'coins_awarded', 0,
      'balance', coalesce(v_current_points, 0)
    );
  end if;

  select id
    into v_transaction_id
    from public.chalega_points_transactions
   where transaction_key = trim(p_transaction_key);

  if found then
    select points
      into v_current_points
      from public.profiles
     where id = p_user_id;

    insert into public.chalega_reward_events (
      user_id,
      event_type,
      provider,
      provider_event_id,
      transaction_key,
      coins,
      status,
      metadata
    )
    values (
      p_user_id,
      coalesce(nullif(trim(p_event_type), ''), trim(p_transaction_type)),
      nullif(trim(p_provider), ''),
      nullif(trim(p_provider_event_id), ''),
      trim(p_transaction_key),
      p_amount,
      'awarded',
      p_metadata
    )
    on conflict (transaction_key) do nothing;

    return jsonb_build_object(
      'success', true,
      'already_awarded', true,
      'event_id', (
        select id
        from public.chalega_reward_events
        where transaction_key = trim(p_transaction_key)
      ),
      'transaction_id', v_transaction_id,
      'coins_awarded', 0,
      'balance', coalesce(v_current_points, 0)
    );
  end if;

  -- Locking the profile also makes two ads finishing at once count in turn.
  select points
    into v_current_points
    from public.profiles
   where id = p_user_id
   for update;

  if not found then
    raise exception 'Profile not found.';
  end if;

  if trim(p_transaction_type) = 'rewarded_ad' then
    select count(*)
      into v_ads_today
      from public.chalega_points_transactions
     where user_id = p_user_id
       and transaction_type = 'rewarded_ad'
       and created_at >= (
         (now() at time zone 'Asia/Kolkata')::date::timestamp
           at time zone 'Asia/Kolkata'
       );

    if v_ads_today >= c_ads_per_day then
      insert into public.chalega_reward_events (
        user_id,
        event_type,
        provider,
        provider_event_id,
        transaction_key,
        coins,
        status,
        metadata
      )
      values (
        p_user_id,
        coalesce(nullif(trim(p_event_type), ''), trim(p_transaction_type)),
        nullif(trim(p_provider), ''),
        nullif(trim(p_provider_event_id), ''),
        trim(p_transaction_key),
        p_amount,
        'rejected',
        coalesce(p_metadata, '{}'::jsonb)
          || jsonb_build_object('reason', 'daily_limit', 'limit', c_ads_per_day)
      );

      return jsonb_build_object(
        'success', true,
        'already_awarded', false,
        'limited', true,
        'reason', 'daily_limit',
        'event_id', (
          select id
          from public.chalega_reward_events
          where transaction_key = trim(p_transaction_key)
        ),
        'transaction_id', null,
        'coins_awarded', 0,
        'balance', coalesce(v_current_points, 0)
      );
    end if;
  end if;

  v_current_points := coalesce(v_current_points, 0);
  v_new_balance := v_current_points + p_amount;

  insert into public.chalega_points_transactions (
    user_id,
    amount,
    balance_after,
    transaction_type,
    transaction_key,
    description
  )
  values (
    p_user_id,
    p_amount,
    v_new_balance,
    trim(p_transaction_type),
    trim(p_transaction_key),
    coalesce(nullif(trim(p_description), ''), 'Chalega Coins reward')
  )
  returning id into v_transaction_id;

  update public.profiles
     set points = v_new_balance
   where id = p_user_id;

  insert into public.chalega_reward_events (
    user_id,
    event_type,
    provider,
    provider_event_id,
    transaction_key,
    coins,
    status,
    metadata
  )
  values (
    p_user_id,
    coalesce(nullif(trim(p_event_type), ''), trim(p_transaction_type)),
    nullif(trim(p_provider), ''),
    nullif(trim(p_provider_event_id), ''),
    trim(p_transaction_key),
    p_amount,
    'awarded',
    p_metadata
  );

  return jsonb_build_object(
    'success', true,
    'already_awarded', false,
    'event_id', (
      select id
      from public.chalega_reward_events
      where transaction_key = trim(p_transaction_key)
    ),
    'transaction_id', v_transaction_id,
    'coins_awarded', p_amount,
    'balance', v_new_balance
  );

exception
  when unique_violation then
    select points
      into v_current_points
      from public.profiles
     where id = p_user_id;

    select id
      into v_transaction_id
      from public.chalega_points_transactions
     where transaction_key = trim(p_transaction_key);

    return jsonb_build_object(
      'success', true,
      'already_awarded', true,
      'transaction_id', v_transaction_id,
      'coins_awarded', 0,
      'balance', coalesce(v_current_points, 0)
    );
end;
$function$;

revoke execute on function public.issue_internal_chalega_coins(
  uuid, integer, text, text, text, text, text, text, jsonb
) from public, anon, authenticated;

grant execute on function public.issue_internal_chalega_coins(
  uuid, integer, text, text, text, text, text, text, jsonb
) to service_role;

/* 3. Referrals ------------------------------------------------------------- */

create or replace function public.qualify_my_referral()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_user_id uuid;
  v_referral_id uuid;
  v_referrer_id uuid;
  v_status text;
  v_completed boolean;
  v_referrer_points integer;
  v_referred_points integer;
  v_referrer_balance integer;
  v_referred_balance integer;
  v_referrer_transaction_key text;
  v_referred_transaction_key text;
  v_referrer_transaction_id uuid;
  v_referred_transaction_id uuid;
  v_referrer_recent integer;
  v_referrer_awarded integer := 0;
  v_referrer_capped boolean := false;
  c_referrer_max_30_days constant integer := 10;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select id, referrer_user_id, status
    into v_referral_id, v_referrer_id, v_status
    from public.chalega_referrals
   where referred_user_id = v_user_id
   for update;

  if v_referral_id is null then
    return jsonb_build_object(
      'success', false,
      'qualified', false,
      'reason', 'no_referral'
    );
  end if;

  if v_status = 'rewarded' then
    return jsonb_build_object(
      'success', true,
      'qualified', true,
      'already_rewarded', true,
      'referral_id', v_referral_id
    );
  end if;

  -- Only steps synced to the server count (they pass the limits in
  -- sync_my_daily_steps). A mission row alone is not enough.
  select exists (
    select 1
      from public.daily_steps
     where user_id = v_user_id
       and steps >= 1000
  )
  into v_completed;

  if not coalesce(v_completed, false) then
    return jsonb_build_object(
      'success', true,
      'qualified', false,
      'reason', 'first_1000_steps_not_completed',
      'referral_id', v_referral_id
    );
  end if;

  v_referrer_transaction_key :=
    'referral_referrer:' || v_referral_id::text;

  v_referred_transaction_key :=
    'referral_referred:' || v_referral_id::text;

  if v_referrer_id::text < v_user_id::text then
    select points into v_referrer_points
      from public.profiles where id = v_referrer_id for update;
    select points into v_referred_points
      from public.profiles where id = v_user_id for update;
  else
    select points into v_referred_points
      from public.profiles where id = v_user_id for update;
    select points into v_referrer_points
      from public.profiles where id = v_referrer_id for update;
  end if;

  v_referrer_points := coalesce(v_referrer_points, 0);
  v_referred_points := coalesce(v_referred_points, 0);

  select id
    into v_referrer_transaction_id
    from public.chalega_points_transactions
   where transaction_key = v_referrer_transaction_key;

  if v_referrer_transaction_id is null then
    -- The referrer's profile is locked above, so these count in turn.
    select count(*)
      into v_referrer_recent
      from public.chalega_points_transactions
     where user_id = v_referrer_id
       and transaction_type = 'referral_reward'
       and transaction_key like 'referral_referrer:%'
       and created_at >= now() - interval '30 days';

    if v_referrer_recent < c_referrer_max_30_days then
      v_referrer_balance := v_referrer_points + 25;

      update public.profiles
         set points = v_referrer_balance
       where id = v_referrer_id;

      insert into public.chalega_points_transactions (
        user_id, amount, balance_after, transaction_type,
        transaction_key, description
      )
      values (
        v_referrer_id, 25, v_referrer_balance, 'referral_reward',
        v_referrer_transaction_key, 'Referral reward — friend completed first 1,000 steps'
      )
      returning id into v_referrer_transaction_id;

      v_referrer_awarded := 25;
    else
      v_referrer_balance := v_referrer_points;
      v_referrer_capped := true;
    end if;
  else
    select points into v_referrer_balance
      from public.profiles where id = v_referrer_id;
  end if;

  select id
    into v_referred_transaction_id
    from public.chalega_points_transactions
   where transaction_key = v_referred_transaction_key;

  if v_referred_transaction_id is null then
    v_referred_balance := v_referred_points + 25;

    update public.profiles
       set points = v_referred_balance
     where id = v_user_id;

    insert into public.chalega_points_transactions (
      user_id, amount, balance_after, transaction_type,
      transaction_key, description
    )
    values (
      v_user_id, 25, v_referred_balance, 'referral_reward',
      v_referred_transaction_key, 'Referral reward — completed first 1,000 steps'
    )
    returning id into v_referred_transaction_id;
  else
    select points into v_referred_balance
      from public.profiles where id = v_user_id;
  end if;

  update public.chalega_referrals
     set status = 'rewarded',
         qualified_at = coalesce(qualified_at, now()),
         rewarded_at = coalesce(rewarded_at, now())
   where id = v_referral_id;

  return jsonb_build_object(
    'success', true,
    'qualified', true,
    'already_rewarded', false,
    'referral_id', v_referral_id,
    'referrer_transaction_id', v_referrer_transaction_id,
    'referred_transaction_id', v_referred_transaction_id,
    'referrer_points_awarded', v_referrer_awarded,
    'referred_points_awarded', 25,
    'referrer_limit_reached', v_referrer_capped
  );
end;
$function$;

revoke execute on function public.qualify_my_referral() from public, anon;
grant execute on function public.qualify_my_referral() to authenticated;

commit;
