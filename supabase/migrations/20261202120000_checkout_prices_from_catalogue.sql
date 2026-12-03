-- Checkout prices orders from public.chalega_products (the product catalogue).
--
-- Before this, create_chalega_order (both overloads) read prices and
-- availability from public.shop_products, and admin_update_product had to
-- write every price change to both tables. Now there is one price list:
--
-- - create_chalega_order (11 arguments, with delivery latitude/longitude):
--   validates, prices and snapshots every item from public.chalega_products.
--   A product that is inactive (active = false) counts as invalid; one that
--   is unavailable (available = false) is refused as before. Everything else
--   is unchanged: same arguments, same results, same checks, same delivery
--   fee (0 if subtotal >= 499, 29 if >= 299, else 49), same 24-hour deadline.
-- - create_chalega_order (9 arguments, no location): now calls the
--   11-argument version with no location, so there is only one pricing path.
--   Note: Postgres cannot actually pick this overload today. A 9-argument
--   call also matches the 11-argument version (its last two arguments have
--   defaults), so the call fails as ambiguous. The app always sends the
--   location, so it is unaffected. Dropping this overload is a separate
--   clean-up.
-- - admin_update_product: no longer writes to public.shop_products.
-- - public.shop_products is kept (not dropped) but nothing uses it any more.
--
-- Safety: aborts without changing anything if any product that checkout
-- sells today is missing from public.chalega_products, or has a different
-- price or availability there.
--
-- Note for the app: while FEATURES.remoteCatalog is off, the app shows prices
-- from its built-in list (src/data/products.ts). Checkout always charges the
-- catalogue price, so only change prices in the admin screen once
-- remoteCatalog is on.

begin;

do $$
declare
  v_missing integer;
  v_different integer;
begin
  select count(*) into v_missing
    from public.shop_products s
    left join public.chalega_products c on c.id = s.id
   where c.id is null or not c.active;

  select count(*) into v_different
    from public.shop_products s
    join public.chalega_products c on c.id = s.id
   where c.price <> s.price or c.available <> s.available;

  if v_missing > 0 or v_different > 0 then
    raise exception
      'Catalogue does not match checkout (% missing or inactive, % with a different price or availability). Nothing was changed.',
      v_missing, v_different;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Checkout, with delivery location (the version the app calls)
-- ---------------------------------------------------------------------------

create or replace function public.create_chalega_order(
  p_order_id text,
  p_customer_name text,
  p_customer_phone text,
  p_address text,
  p_area text,
  p_pin text,
  p_items jsonb,
  p_delivery text default 'Chalega 24-Hour'::text,
  p_payment_method text default 'COD'::text,
  p_latitude double precision default null::double precision,
  p_longitude double precision default null::double precision
)
returns table (
  id uuid, order_id text, subtotal numeric, delivery_fee numeric,
  total numeric, delivery_deadline timestamp with time zone
)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_user_id uuid;
  v_subtotal numeric := 0;
  v_delivery_fee numeric := 0;
  v_total numeric := 0;
  v_delivery_deadline timestamptz;
  v_product_count integer := 0;
  v_valid_product_count integer := 0;
  v_available_product_count integer := 0;
  v_duplicate_count integer := 0;
  v_order_id text;
  v_order_uuid uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_order_id is null or btrim(p_order_id) = '' then raise exception 'Order ID is required'; end if;
  if p_customer_name is null or btrim(p_customer_name) = '' then raise exception 'Customer name is required'; end if;
  if p_customer_phone is null or btrim(p_customer_phone) = '' then raise exception 'Customer phone is required'; end if;
  if p_address is null or btrim(p_address) = '' then raise exception 'Delivery address is required'; end if;
  if p_payment_method not in ('COD','Razorpay') then raise exception 'Invalid payment method'; end if;
  if p_delivery <> 'Chalega 24-Hour' then raise exception 'Invalid delivery option'; end if;
  if p_latitude is not null and p_latitude not between -90 and 90 then raise exception 'Invalid delivery latitude'; end if;
  if p_longitude is not null and p_longitude not between -180 and 180 then raise exception 'Invalid delivery longitude'; end if;
  if (p_latitude is null) <> (p_longitude is null) then raise exception 'Delivery latitude and longitude must be provided together'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Cart is empty'; end if;

  select count(*), count(distinct item->>'id')
  into v_product_count, v_duplicate_count
  from jsonb_array_elements(p_items) as elements(item);
  if v_product_count = 0 then raise exception 'Cart is empty'; end if;
  if v_product_count <> v_duplicate_count then raise exception 'Duplicate products are not allowed'; end if;

  if exists (
    select 1 from jsonb_array_elements(p_items) as elements(item)
    where coalesce(item->>'id','') = ''
       or coalesce((item->>'quantity')::integer,0) <= 0
       or coalesce((item->>'quantity')::integer,0) > 100
  ) then raise exception 'Invalid product quantity'; end if;

  -- Every product must exist in the catalogue and be active.
  select count(*) into v_valid_product_count
  from jsonb_array_elements(p_items) as elements(item)
  join public.chalega_products sp on sp.id = elements.item->>'id'
  where sp.active;
  if v_valid_product_count <> v_product_count then raise exception 'One or more products are invalid'; end if;

  select count(*) into v_available_product_count
  from jsonb_array_elements(p_items) as elements(item)
  join public.chalega_products sp on sp.id = elements.item->>'id'
  where sp.active and sp.available = true;
  if v_available_product_count <> v_product_count then raise exception 'One or more products are currently unavailable'; end if;

  -- Prices come only from the catalogue, never from p_items.
  select coalesce(sum(sp.price * (elements.item->>'quantity')::integer),0)
  into v_subtotal
  from jsonb_array_elements(p_items) as elements(item)
  join public.chalega_products sp on sp.id = elements.item->>'id'
  where sp.active and sp.available = true;

  v_delivery_fee := case when v_subtotal >= 499 then 0 when v_subtotal >= 299 then 29 else 49 end;
  v_total := v_subtotal + v_delivery_fee;
  v_delivery_deadline := now() + interval '24 hours';

  with cart_items as (
    select elements.item->>'id' as product_id,
           (elements.item->>'quantity')::integer as quantity,
           elements.ordinality as item_position
    from jsonb_array_elements(p_items) with ordinality as elements(item, ordinality)
  )
  select jsonb_agg(
    jsonb_build_object(
      'id', sp.id, 'name', sp.name, 'price', sp.price, 'unit', sp.unit,
      'category', sp.category, 'emoji', sp.emoji, 'quantity', cart_items.quantity
    ) order by cart_items.item_position
  )
  into strict p_items
  from cart_items
  join public.chalega_products sp on sp.id = cart_items.product_id
  where sp.active and sp.available = true;

  insert into public.orders (
    user_id, order_id, customer_name, customer_phone, address, area, pin,
    latitude, longitude, location_accuracy_m, products, subtotal, delivery_fee, total,
    delivery, delivery_promise, delivery_deadline, status, payment_method, payment_status
  )
  values (
    v_user_id, btrim(p_order_id), btrim(p_customer_name), btrim(p_customer_phone),
    btrim(p_address), nullif(btrim(p_area),''), nullif(btrim(p_pin),''),
    p_latitude, p_longitude, null, p_items, v_subtotal, v_delivery_fee, v_total,
    'Chalega 24-Hour', 'Within 24 hours', v_delivery_deadline, 'Order Received',
    p_payment_method, 'pending'
  )
  returning public.orders.id, public.orders.order_id into v_order_uuid, v_order_id;

  return query select v_order_uuid, v_order_id, v_subtotal, v_delivery_fee, v_total, v_delivery_deadline;
end;
$function$;

-- ---------------------------------------------------------------------------
-- Checkout without location (older app versions): same rules, one code path
-- ---------------------------------------------------------------------------

create or replace function public.create_chalega_order(
  p_order_id text,
  p_customer_name text,
  p_customer_phone text,
  p_address text,
  p_area text,
  p_pin text,
  p_items jsonb,
  p_delivery text default 'Chalega 24-Hour'::text,
  p_payment_method text default 'COD'::text
)
returns table (
  id uuid, order_id text, subtotal numeric, delivery_fee numeric,
  total numeric, delivery_deadline timestamp with time zone
)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  return query
  select o.id, o.order_id, o.subtotal, o.delivery_fee, o.total, o.delivery_deadline
    from public.create_chalega_order(
      p_order_id, p_customer_name, p_customer_phone, p_address, p_area, p_pin,
      p_items, p_delivery, p_payment_method,
      null::double precision, null::double precision
    ) as o;
end;
$function$;

-- Same access as before: signed-in users only.
revoke all on function public.create_chalega_order(text, text, text, text, text, text, jsonb, text, text) from public, anon;
grant execute on function public.create_chalega_order(text, text, text, text, text, text, jsonb, text, text) to authenticated;
revoke all on function public.create_chalega_order(text, text, text, text, text, text, jsonb, text, text, double precision, double precision) from public, anon;
grant execute on function public.create_chalega_order(text, text, text, text, text, text, jsonb, text, text, double precision, double precision) to authenticated;

-- ---------------------------------------------------------------------------
-- Admin price changes: catalogue only
-- ---------------------------------------------------------------------------

create or replace function public.admin_update_product(
  p_product_id     text,
  p_price          numeric,
  p_available      boolean,
  p_featured_today boolean default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.chalega_products%rowtype;
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required.';
  end if;

  select * into v_old from public.chalega_products where id = p_product_id for update;
  if not found then
    raise exception 'Product not found.';
  end if;

  if p_price is null or p_price <= 0 or p_price > 100000 then
    raise exception 'Please enter a price above zero.';
  end if;

  if p_price > v_old.price * 3 or p_price < v_old.price / 3 then
    raise exception 'That is more than 3 times different from the current price (₹%). Please check it, or change it in two steps.', v_old.price;
  end if;

  update public.chalega_products
     set price          = round(p_price, 2),
         available      = coalesce(p_available, available),
         featured_today = coalesce(p_featured_today, featured_today),
         updated_at     = now(),
         updated_by     = auth.uid()
   where id = p_product_id;

  if v_old.price is distinct from round(p_price, 2)
     or v_old.available is distinct from coalesce(p_available, v_old.available) then
    insert into public.chalega_product_price_history
      (product_id, old_price, new_price, old_available, new_available, changed_by)
    values
      (p_product_id, v_old.price, round(p_price, 2), v_old.available,
       coalesce(p_available, v_old.available), auth.uid());
  end if;
end;
$$;

revoke all on function public.admin_update_product(text, numeric, boolean, boolean) from public, anon;
grant execute on function public.admin_update_product(text, numeric, boolean, boolean) to authenticated;

comment on table public.shop_products is
  'Retired 2 Dec 2026: checkout prices from public.chalega_products. Kept for reference only; not updated any more.';

commit;

-- Verification (read-only, after applying): expect no rows.
--   select p.oid::regprocedure from pg_proc p
--    where p.prosrc ilike '%shop_products%';
