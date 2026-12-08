-- Staff order manager: never move a cancelled order to another status.
--
-- public.update_order_status (20260918020609) checked who is calling and which
-- status is asked for, but not the order's current status. An order manager
-- calling it directly could turn a 'Cancelled' order back into 'Preparing'
-- (and the order_status_push trigger would then notify the customer).
-- The Orders screen never sends this, but the server should refuse it too.
--
-- Same signature, return type, checks and grants as before; the only change is
-- that a cancelled order is refused. The status check is part of the UPDATE,
-- so it holds even if the order is cancelled at the same moment.
--
-- SECURITY DEFINER is kept, as before: order_managers is revoked from
-- authenticated, and the function must read it and update public.orders on
-- the manager's behalf. search_path is empty and every name is qualified.
--
-- Before running: compare with the live definition
--   select pg_get_functiondef('public.update_order_status(text, text)'::regprocedure);
-- If it differs from 20260918020609, merge those differences in first.

create or replace function public.update_order_status(
  p_order_id text,
  p_status text
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  if not exists (
    select 1
    from public.order_managers
    where user_id = auth.uid()
      and active = true
  ) then
    raise exception 'Not authorized to update order status';
  end if;

  if p_status not in (
    'Order Received',
    'Preparing',
    'Out for Delivery',
    'Delivered',
    'Completed'
  ) then
    raise exception 'Invalid order status';
  end if;

  update public.orders
  set status = p_status,
      updated_at = now()
  where order_id = p_order_id
    and lower(coalesce(status, '')) <> 'cancelled'
  returning * into v_order;

  if not found then
    if exists (select 1 from public.orders where order_id = p_order_id) then
      raise exception 'This order was cancelled, so its status can''t be changed';
    end if;
    raise exception 'Order not found';
  end if;

  return v_order;
end;
$$;

revoke all on function public.update_order_status(text, text) from public, anon;
grant execute on function public.update_order_status(text, text) to authenticated, service_role;
