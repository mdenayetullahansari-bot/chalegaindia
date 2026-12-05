-- Order notifications, step B: send a push when an order's status changes.
--
-- Needs pg_net (Database -> Extensions). Stops with a message if it is missing.
--
-- When the status of an order in public.orders or
-- public.chalega_home_kitchen_orders moves to a new stage, the owner's
-- phones (public.push_tokens, step A) get one notification through Expo's
-- push service (https://exp.host, free, no key). pg_net sends it after the
-- transaction commits; a rolled-back update sends nothing.
--
-- Stages (one notification per stage, so Delivered -> Completed or
-- picked_up -> out_for_delivery does not notify twice):
--   preparing   orders 'Preparing';            kitchen 'preparing'
--   on_the_way  orders 'Out for Delivery';     kitchen 'picked_up', 'out_for_delivery'
--   delivered   orders 'Delivered','Completed'; kitchen 'delivered','completed'
--   cancelled   orders 'Cancelled';            kitchen 'cancelled'
-- No notification when:
--   - the person changed it themselves (auth.uid() is the owner, e.g. they
--     cancelled their own order);
--   - an online-payment order that was never paid is cancelled;
--   - the owner has no saved phone.
--
-- The message holds only the order number and its new stage. Tapping it
-- opens /track-order?orderId=<order number>.
--
-- A push failure never blocks the order update: errors are caught and
-- logged as a warning.
--
-- notify_order_push and the two trigger functions are SECURITY DEFINER with
-- search_path = '' because the triggers run as whoever changes the order
-- (kitchen, delivery partner, admin, the customer cancelling), and those
-- roles cannot read push_tokens or call net.http_post. None of them is
-- callable by app users; trigger functions cannot be called directly.

begin;

do $$
begin
  if to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    raise exception 'pg_net is not enabled. Enable it in Database -> Extensions, then run this again.';
  end if;
end;
$$;

create or replace function public.order_push_stage(p_status text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case lower(coalesce(p_status, ''))
    when 'preparing' then 'preparing'
    when 'out for delivery' then 'on_the_way'
    when 'out_for_delivery' then 'on_the_way'
    when 'picked_up' then 'on_the_way'
    when 'delivered' then 'delivered'
    when 'completed' then 'delivered'
    when 'cancelled' then 'cancelled'
    else null
  end;
$$;

create or replace function public.notify_order_push(p_user_id uuid, p_order_id text, p_stage text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
  v_body text;
  v_url text;
  v_messages jsonb;
begin
  if p_user_id is null or p_stage is null then
    return;
  end if;

  v_title := case p_stage
    when 'preparing' then 'Your order is being prepared'
    when 'on_the_way' then 'Your order is on its way'
    when 'delivered' then 'Your order was delivered'
    when 'cancelled' then 'Your order was cancelled'
  end;
  if v_title is null then
    return;
  end if;

  v_body := case p_stage
    when 'preparing' then 'Order ' || p_order_id || ' is being prepared.'
    when 'on_the_way' then 'Order ' || p_order_id || ' is on its way to you.'
    when 'delivered' then 'Order ' || p_order_id || ' was delivered. Enjoy!'
    when 'cancelled' then 'Order ' || p_order_id || ' was cancelled. Tap to see details.'
  end;

  v_url := case when p_order_id ~ '^[A-Za-z0-9_-]{1,64}$'
                then '/track-order?orderId=' || p_order_id end;

  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', v_title,
           'body', v_body,
           'sound', 'default',
           'priority', 'high',
           'channelId', 'orders',
           'data', case when v_url is null then '{}'::jsonb
                        else jsonb_build_object('url', v_url) end))
    into v_messages
    from public.push_tokens t
   where t.user_id = p_user_id;

  if v_messages is null then
    return;
  end if;

  perform net.http_post(
    url := 'https://exp.host/--/api/v2/push/send',
    body := v_messages,
    params := '{}'::jsonb,
    headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb,
    timeout_milliseconds := 5000
  );
exception when others then
  raise warning 'Order push skipped: %', sqlerrm;
end;
$$;

revoke execute on function public.notify_order_push(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.order_push_stage(text) from public, anon, authenticated;

create or replace function public.orders_status_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stage text := public.order_push_stage(new.status);
begin
  if v_stage is null
     or v_stage is not distinct from public.order_push_stage(old.status)
     or new.user_id is null
     or new.user_id is not distinct from auth.uid() then
    return null;
  end if;

  -- An online payment that never went through is not a real order to the person.
  if v_stage = 'cancelled'
     and upper(new.payment_method) <> 'COD'
     and new.payment_status in ('pending', 'failed') then
    return null;
  end if;

  perform public.notify_order_push(new.user_id, new.order_id, v_stage);
  return null;
exception when others then
  raise warning 'Order push skipped: %', sqlerrm;
  return null;
end;
$$;

create or replace function public.home_kitchen_orders_status_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stage text := public.order_push_stage(new.status);
begin
  if v_stage is null
     or v_stage is not distinct from public.order_push_stage(old.status)
     or new.customer_id is null
     or new.customer_id is not distinct from auth.uid() then
    return null;
  end if;

  perform public.notify_order_push(new.customer_id, new.order_id, v_stage);
  return null;
exception when others then
  raise warning 'Order push skipped: %', sqlerrm;
  return null;
end;
$$;

revoke execute on function public.orders_status_push() from public, anon, authenticated;
revoke execute on function public.home_kitchen_orders_status_push() from public, anon, authenticated;

drop trigger if exists orders_status_push on public.orders;
create trigger orders_status_push
  after update of status on public.orders
  for each row
  when (old.status is distinct from new.status)
  execute function public.orders_status_push();

drop trigger if exists home_kitchen_orders_status_push on public.chalega_home_kitchen_orders;
create trigger home_kitchen_orders_status_push
  after update of status on public.chalega_home_kitchen_orders
  for each row
  when (old.status is distinct from new.status)
  execute function public.home_kitchen_orders_status_push();

commit;
