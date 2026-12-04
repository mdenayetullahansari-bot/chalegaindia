-- Account deletion (Milestone 8).
--
-- Google Play and the App Store require an in-app way to delete an account
-- and its data. Before this migration almost no account could be deleted:
-- points history, referrals, delivery payouts, grower earnings and home
-- kitchen orders all blocked it (security check 7b, 2026-12-04).
--
-- What happens when a person deletes their account (public.delete_my_account)
-- - Their profile and everything that belongs only to them is deleted (the
--   existing ON DELETE CASCADE links), including points history and
--   referrals (changed below).
-- - Money records are KEPT for tax, accounting and disputes, with the
--   person removed: shop orders, home kitchen orders, delivery jobs,
--   delivery payouts, delivery batches, grower earnings, payments and
--   Pay It Forward donations. Their link to the person, kitchen, listing or
--   partner becomes empty, and names, phone numbers, addresses and map
--   points are cleared.
-- - It is refused while the person has an order, delivery or kitchen order
--   in progress, or unpaid earnings, so nobody loses money or food.
--
-- Also (security check 2 and 7c)
-- - user_rewards: an old table the app no longer uses. Signed-in users could
--   still add rows to it directly. That permission and its policy go; the
--   table and its rows stay.
-- - orders_backup_20260926: a copy of orders from September with personal
--   details and no link to accounts. Dropped (agreed on 2026-12-04).
--
-- Safety: the migration checks itself at the end and rolls back if any link
-- would still block deleting an account, or would delete a money record.

begin;

-- ===========================================================================
-- 1. Helper (this session only): change what a foreign key does on delete.
--    It rebuilds the constraint from its current definition, so the
--    referenced table and columns are never guessed. For SET NULL it also
--    lets the column be empty.
-- ===========================================================================

create or replace function pg_temp.chalega_set_on_delete(p_table regclass, p_constraint text, p_action text)
returns void
language plpgsql
as $$
declare
  v_oid oid;
  v_def text;
  v_col text;
begin
  select c.oid, pg_get_constraintdef(c.oid) into v_oid, v_def
    from pg_constraint c
   where c.conrelid = p_table and c.conname = p_constraint and c.contype = 'f';
  if v_oid is null then
    raise exception 'Expected foreign key % on % was not found. Nothing was changed.', p_constraint, p_table;
  end if;
  if v_def ~* 'DEFERRABLE' then
    raise exception 'Foreign key % on % is deferrable; change it by hand.', p_constraint, p_table;
  end if;
  v_def := regexp_replace(v_def, '\s+ON DELETE (NO ACTION|RESTRICT|CASCADE|SET NULL|SET DEFAULT)', '', 'i');

  if p_action = 'SET NULL' then
    for v_col in
      select a.attname
        from pg_constraint c
        join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
       where c.oid = v_oid
    loop
      execute format('alter table %s alter column %I drop not null', p_table, v_col);
    end loop;
  end if;

  execute format('alter table %s drop constraint %I, add constraint %I %s on delete %s',
                 p_table, p_constraint, p_constraint, v_def, p_action);
end;
$$;

-- ===========================================================================
-- 2. Rows that belong only to the person: deleted with the account.
-- ===========================================================================

-- Points have no cash value; the history is the person's own.
select pg_temp.chalega_set_on_delete('public.chalega_points_transactions', 'chalega_points_transactions_user_id_fkey', 'CASCADE');
select pg_temp.chalega_set_on_delete('public.chalega_points_transactions', 'chalega_points_transactions_competition_winner_id_fkey', 'SET NULL');
-- A referral goes with the code owner's account. Points both people earned
-- stay in the other person's own history.
select pg_temp.chalega_set_on_delete('public.chalega_referrals', 'chalega_referrals_referral_code_fkey', 'CASCADE');

-- ===========================================================================
-- 3. Money records: kept, with the link to the person (or to their kitchen,
--    listing, partner profile or grower profile) set to empty.
--
--    Every link from these tables to a table that is deleted with an
--    account is changed to SET NULL, whatever it is today. This includes
--    the ones check 7b listed and any CASCADE link that would have deleted
--    a money record.
-- ===========================================================================

do $$
declare
  v_kept regclass[] := array[
    'public.orders', 'public.payment_records', 'public.chalega_pif_donations',
    'public.chalega_home_kitchen_orders', 'public.chalega_delivery_jobs',
    'public.chalega_delivery_batches', 'public.chalega_delivery_payouts',
    'public.chalega_grower_earnings'
  ]::regclass[];
  r record;
begin
  for r in
    with recursive chain(tbl) as (
      select 'auth.users'::regclass
      union
      select con.conrelid::regclass
        from pg_constraint con
        join chain on con.confrelid = chain.tbl
       where con.contype = 'f'
         and con.confdeltype = 'c'
         and not (con.conrelid::regclass = any (v_kept))
    )
    select con.conrelid::regclass as tbl, con.conname
      from pg_constraint con
     where con.contype = 'f'
       and con.conrelid::regclass = any (v_kept)
       and con.confrelid in (select tbl from chain)
       and con.confdeltype <> 'n'
  loop
    raise notice 'Money record link set to SET NULL: %.%', r.tbl, r.conname;
    perform pg_temp.chalega_set_on_delete(r.tbl, r.conname, 'SET NULL');
  end loop;
end
$$;

-- ===========================================================================
-- 4. Old tables (security checks 2 and 7c)
-- ===========================================================================

drop policy if exists "Users can request rewards" on public.user_rewards;
revoke insert on table public.user_rewards from authenticated;

drop table if exists public.orders_backup_20260926;

-- ===========================================================================
-- 5. Delete my account
-- ===========================================================================

-- Statuses that mean an order or job is over. Anything else, from the last
-- 30 days, counts as in progress. (Older stuck orders don't block.)
create or replace function public.chalega_status_is_finished(p_status text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_status, '') in ('delivered', 'completed', 'cancelled', 'rejected', 'refunded', 'failed', 'collected');
$$;

-- Deletes the signed-in person's account. Returns {"ok": true} or
-- {"ok": false, "message": ...} when something must finish first.
--
-- SECURITY DEFINER because it must clear personal details from shared
-- records (orders, delivery jobs) that the person cannot write to, and
-- delete their row in auth.users. It only ever acts on auth.uid().
create or replace function public.delete_my_account()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_order_ids text[];
  v_kitchen_order_ids text[];
begin
  if v_user is null then
    raise exception 'Please sign in.';
  end if;

  -- ---- Things that must finish first -------------------------------------

  if exists (
    select 1 from public.orders o
     where o.user_id = v_user
       and not public.chalega_status_is_finished(o.status)
       and o.created_at > now() - interval '30 days'
  ) or exists (
    select 1 from public.chalega_home_kitchen_orders h
     where h.customer_id = v_user
       and not public.chalega_status_is_finished(h.status)
       and h.created_at > now() - interval '30 days'
  ) then
    return jsonb_build_object('ok', false, 'message',
      'You have an order in progress. You can delete your account once it is delivered or cancelled.');
  end if;

  if exists (
    select 1 from public.chalega_home_kitchen_orders h
      join public.chalega_home_kitchens k on k.id = h.kitchen_id
     where k.user_id = v_user
       and not public.chalega_status_is_finished(h.status)
       and h.created_at > now() - interval '30 days'
  ) then
    return jsonb_build_object('ok', false, 'message',
      'Your kitchen has orders in progress. Finish or cancel them first.');
  end if;

  if exists (
    select 1 from public.chalega_delivery_partners p
     where p.user_id = v_user
       and (
         p.availability <> 'offline'
         or exists (
           select 1 from public.chalega_delivery_batches b
            join public.chalega_delivery_jobs j on j.batch_id = b.id
           where b.partner_id = p.id
             and not public.chalega_status_is_finished(j.status)
             and j.status not in ('pending', 'offered')
         )
       )
  ) then
    return jsonb_build_object('ok', false, 'message',
      'Finish your deliveries and go offline first.');
  end if;

  if exists (
    select 1 from public.chalega_delivery_payouts y
      join public.chalega_delivery_partners p on p.id = y.partner_id
     where p.user_id = v_user
       and y.paid_at is null
       and y.status not in ('paid', 'cancelled')
  ) or exists (
    select 1 from public.chalega_grower_earnings g
      join public.chalega_community_growers c on c.id = g.grower_id
     where c.user_id = v_user
       and g.paid_at is null
       and g.status not in ('paid', 'cancelled')
  ) then
    return jsonb_build_object('ok', false, 'message',
      'You have earnings that haven’t been paid yet. Contact us so we can pay you before your account is deleted.');
  end if;

  -- ---- Clear personal details from records that are kept ---------------

  select coalesce(array_agg(o.order_id), '{}') into v_order_ids
    from public.orders o where o.user_id = v_user;
  select coalesce(array_agg(h.order_id), '{}') into v_kitchen_order_ids
    from public.chalega_home_kitchen_orders h where h.customer_id = v_user;

  update public.orders o
     set customer_name = 'Deleted account', customer_phone = null, address = null,
         latitude = null, longitude = null, location_accuracy_m = null
   where o.user_id = v_user;

  update public.chalega_home_kitchen_orders h
     set customer_name = 'Deleted account', customer_phone = '', delivery_address = '',
         delivery_latitude = null, delivery_longitude = null
   where h.customer_id = v_user;

  update public.chalega_delivery_jobs j
     set drop_address = '', drop_latitude = null, drop_longitude = null
   where j.order_id = any (v_order_ids)
      or j.home_kitchen_order_id = any (v_kitchen_order_ids);

  -- ---- Delete the account ------------------------------------------------
  -- Everything that belongs only to the person goes with it (CASCADE);
  -- the links on kept records become empty (SET NULL).
  delete from auth.users u where u.id = v_user;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.chalega_status_is_finished(text) from public, anon, authenticated;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ===========================================================================
-- 6. Self-check: roll back unless deleting an account is now possible and
--    keeps every money record.
-- ===========================================================================

do $$
declare
  v_kept regclass[] := array[
    'public.orders', 'public.payment_records', 'public.chalega_pif_donations',
    'public.chalega_home_kitchen_orders', 'public.chalega_delivery_jobs',
    'public.chalega_delivery_batches', 'public.chalega_delivery_payouts',
    'public.chalega_grower_earnings'
  ]::regclass[];
  v_problems text;
begin
  with recursive chain(tbl) as (
    select 'auth.users'::regclass
    union
    select con.conrelid::regclass
      from pg_constraint con
      join chain on con.confrelid = chain.tbl
     where con.contype = 'f' and con.confdeltype = 'c'
  )
  select string_agg(format('%s.%s (%s)', con.conrelid::regclass, con.conname,
                           case con.confdeltype when 'a' then 'no action' when 'r' then 'restrict' end), ', ')
    into v_problems
    from pg_constraint con
   where con.contype = 'f'
     and con.confdeltype in ('a', 'r')
     and con.confrelid in (select tbl from chain);
  if v_problems is not null then
    raise exception 'Account deletion would still be blocked by: %. Rolled back.', v_problems;
  end if;

  with recursive chain(tbl) as (
    select 'auth.users'::regclass
    union
    select con.conrelid::regclass
      from pg_constraint con
      join chain on con.confrelid = chain.tbl
     where con.contype = 'f' and con.confdeltype = 'c'
  )
  select string_agg(tbl::text, ', ') into v_problems
    from chain where tbl = any (v_kept);
  if v_problems is not null then
    raise exception 'Deleting an account would delete money records in: %. Rolled back.', v_problems;
  end if;
end
$$;

commit;

-- Make the new function visible to the app's API straight away.
notify pgrst, 'reload schema';
