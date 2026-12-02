-- Block direct client inserts into public.orders.
--
-- Problem: signed-in users could INSERT an orders row themselves, with any
-- subtotal/total they chose (the only checks were user_id = auth.uid(),
-- total >= 0 and total = subtotal + delivery_fee). The create-razorpay-order
-- Edge Function charges orders.total, so a crafted row could be paid for far
-- less than the goods in it.
--
-- Live status (1 Dec 2026): the INSERT grant had already been removed in the
-- live database, so direct inserts were already refused; only the policy was
-- left over. This migration was applied through the dashboard SQL editor on
-- 1 Dec 2026 to drop that policy and record the rule in the repo.
--
-- Fix: every order must be created through public.create_chalega_order(),
-- which runs with the function owner's rights. The app already does this;
-- nothing in src/ inserts into orders directly.
--
-- Safety: this migration aborts without changing anything if
-- create_chalega_order is missing or does not run as SECURITY DEFINER,
-- because revoking INSERT would then break checkout.
--
-- Not covered here: whether create_chalega_order prices items from a
-- server-side source rather than trusting client values. Its definition
-- exists only in the live database; check it with the query at the end.

begin;

do $$
declare
  v_found integer;
  v_invoker integer;
begin
  select count(*),
         count(*) filter (where not p.prosecdef)
    into v_found, v_invoker
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'create_chalega_order';

  if v_found = 0 then
    raise exception
      'public.create_chalega_order not found. Aborting: checkout would have no way to create orders.';
  end if;

  if v_invoker > 0 then
    raise exception
      'public.create_chalega_order runs as SECURITY INVOKER. Aborting: revoking INSERT on orders would break checkout. Make it SECURITY DEFINER (with set search_path) first.';
  end if;
end
$$;

-- Clients may no longer insert orders directly.
revoke insert on table public.orders from authenticated;
revoke insert on table public.orders from anon;

-- The policy that allowed it is no longer needed.
drop policy if exists "Users can create their own orders" on public.orders;

commit;

-- Verification (run after applying; read-only):
--
-- 1. Direct inserts are gone (expect no rows for anon/authenticated):
--    select grantee, privilege_type
--      from information_schema.role_table_grants
--     where table_schema = 'public' and table_name = 'orders'
--       and privilege_type = 'INSERT'
--       and grantee in ('anon', 'authenticated');
--
-- 2. Review how the order function prices items (look for where unit
--    prices come from; they must not come from p_items):
--    select pg_get_functiondef('public.create_chalega_order'::regproc);
