-- Pay It Forward: buy a basket for a neighbour, as a normal Chalega sale.
--
-- Applied 3 Dec 2026 through the dashboard SQL editor and verified
-- (order_kind column, 3 checks, gift trigger, 6 functions, delivery skip,
-- get_admin_orders.order_kind; no gift orders yet).
-- The app keeps it hidden until FEATURES.payItForwardPayments is on.
--
-- What it does
-- - A signed-in (non-guest) customer buys 1–5 of one Pay It Forward basket.
--   This is a purchase from Chalega, not a donation: no NGO, no tax receipt.
-- - The order is a normal row in public.orders with order_kind = 'pif_gift':
--   price = basket value x quantity (from chalega_pif_baskets, never from the
--   app), delivery fee 0, Razorpay only, no address or phone.
-- - Payment uses the existing Edge Functions and reconcile_razorpay_payment
--   unchanged (they only need id, user_id, total, payment_method 'Razorpay').
-- - When the order becomes paid, a trigger records one confirmed
--   chalega_pif_donations row per basket (source 'basket', order_uuid,
--   unit_no). These are "gift units".
-- - When an admin plans a delivery of a basket, the oldest waiting gift unit
--   of that basket is used first (FIFO) and linked via
--   chalega_pif_distributions.donation_id, with the gift's own price as the
--   value. Cancelling the delivery puts the unit back to waiting. With no
--   waiting gift, planning works as before, but can no longer spend money
--   that is earmarked for waiting gifts.
-- - Refund (shop policy): only while every basket of the order is still
--   waiting. admin_mark_pif_gift_refunded records it; the money itself is
--   refunded in the Razorpay dashboard.
-- - No delivery job: gift orders are delivered later through Pay It Forward
--   distributions, so create_delivery_job_for_paid_order returns early.
-- - Donor identity is never shown publicly: get_pif_gift_summary returns
--   totals only; get_my_pif_gifts returns only the caller's own orders.
--
-- Function bodies copied from the live database (pg_get_functiondef,
-- 3 Dec 2026) and changed only where marked "PIF gift":
--   create_delivery_job_for_paid_order, get_admin_orders, get_admin_customers.
-- Bodies copied from 20261202110000_pay_it_forward.sql and changed only where
-- marked: admin_create_pif_distribution, admin_cancel_pif_distribution.
--
-- Not changed (checked, already safe for gift orders):
--   sync_community_grower_earning_eligibility (returns early: no
--   community_listing_id), reconcile_razorpay_payment, the Edge Functions,
--   get_admin_business_overview (gift sales count as paid orders, fee 0),
--   admin_list_pif_donations (gift units show with source 'basket' and the
--   order number as reference), pif_available_balance, get_pif_summary.

begin;

-- ---------------------------------------------------------------------------
-- 1. orders: order kind, and no address/phone for gift orders
-- ---------------------------------------------------------------------------

alter table public.orders
  add column if not exists order_kind text not null default 'shop';

alter table public.orders
  drop constraint if exists orders_order_kind_check;
alter table public.orders
  add constraint orders_order_kind_check check (order_kind in ('shop', 'pif_gift'));

alter table public.orders alter column customer_phone drop not null;
alter table public.orders alter column address drop not null;

-- Shop orders still need an address and phone, exactly as before.
alter table public.orders
  drop constraint if exists orders_shop_needs_address_check;
alter table public.orders
  add constraint orders_shop_needs_address_check
  check (order_kind = 'pif_gift' or (address is not null and customer_phone is not null));

-- Gift orders are always online-paid with no delivery fee.
alter table public.orders
  drop constraint if exists orders_pif_gift_shape_check;
alter table public.orders
  add constraint orders_pif_gift_shape_check
  check (order_kind = 'shop' or (payment_method = 'Razorpay' and delivery_fee = 0));

create index if not exists orders_order_kind_created_idx
  on public.orders (order_kind, created_at desc);

-- ---------------------------------------------------------------------------
-- 2. Gift units and their link to deliveries
-- ---------------------------------------------------------------------------

alter table public.chalega_pif_donations
  add column if not exists order_uuid uuid references public.orders (id) on delete restrict,
  add column if not exists unit_no smallint;

alter table public.chalega_pif_donations
  drop constraint if exists chalega_pif_donations_order_unit_key;
alter table public.chalega_pif_donations
  add constraint chalega_pif_donations_order_unit_key unique (order_uuid, unit_no);

alter table public.chalega_pif_donations
  drop constraint if exists chalega_pif_donations_gift_unit_check;
alter table public.chalega_pif_donations
  add constraint chalega_pif_donations_gift_unit_check
  check (
    (order_uuid is null and unit_no is null)
    or (order_uuid is not null and unit_no between 1 and 5
        and source = 'basket' and basket_id is not null)
  );

alter table public.chalega_pif_distributions
  add column if not exists donation_id uuid references public.chalega_pif_donations (id) on delete restrict;

-- A gift unit can feed only one live (planned or delivered) delivery.
-- Cancelled deliveries keep their link for history.
create unique index if not exists chalega_pif_distributions_donation_live_idx
  on public.chalega_pif_distributions (donation_id)
  where donation_id is not null and status <> 'cancelled';
create index if not exists chalega_pif_distributions_donation_idx
  on public.chalega_pif_distributions (donation_id);

-- ---------------------------------------------------------------------------
-- 3. Internal helper: money held for gift units still waiting
-- ---------------------------------------------------------------------------

create or replace function public.pif_waiting_gift_value()
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(d.amount), 0)
    from public.chalega_pif_donations d
   where d.order_uuid is not null
     and d.status = 'confirmed'
     and not exists (
       select 1 from public.chalega_pif_distributions x
        where x.donation_id = d.id and x.status in ('planned', 'delivered'));
$$;

revoke all on function public.pif_waiting_gift_value() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Create a gift order (customer)
-- ---------------------------------------------------------------------------

create or replace function public.create_pif_gift_order(p_basket_id text, p_quantity integer)
returns table (id uuid, order_id text, total numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_basket public.chalega_pif_baskets%rowtype;
  v_name text;
  v_total numeric;
  v_order_id text;
  v_order_uuid uuid;
begin
  if v_user_id is null then
    raise exception 'Please sign in to buy a basket.';
  end if;

  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Please create a Chalega account to buy a basket. Guest accounts can''t pay online.';
  end if;

  if p_quantity is null or p_quantity < 1 or p_quantity > 5 then
    raise exception 'You can buy 1 to 5 baskets at a time.';
  end if;

  select * into v_basket from public.chalega_pif_baskets k where k.id = p_basket_id and k.active;
  if not found then
    raise exception 'This basket is not available.';
  end if;

  -- One request at a time per user, so the daily limit can't be raced.
  perform pg_advisory_xact_lock(hashtext('chalega_pif_gift:' || v_user_id::text));

  if (select count(*) from public.orders o
       where o.user_id = v_user_id
         and o.order_kind = 'pif_gift'
         and o.payment_status <> 'paid'
         and o.created_at > now() - interval '1 day') >= 10 then
    raise exception 'You have several unpaid basket orders today. Please try again tomorrow.';
  end if;

  select coalesce(nullif(btrim(p.full_name), ''), 'Chalega customer')
    into v_name
    from public.profiles p
   where p.id = v_user_id;
  v_name := coalesce(v_name, 'Chalega customer');

  v_total := v_basket.value * p_quantity;
  v_order_id := 'PIF-' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY') || '-'
                || upper(encode(extensions.gen_random_bytes(5), 'hex'));

  insert into public.orders (
    user_id, order_id, order_kind, customer_name, customer_phone, address, area, pin,
    products, subtotal, delivery_fee, total,
    delivery, delivery_promise, delivery_deadline, status, payment_method, payment_status
  )
  values (
    v_user_id, v_order_id, 'pif_gift', v_name, null, null, null, null,
    jsonb_build_array(jsonb_build_object(
      'id', 'pif:' || v_basket.id,
      'pif_gift', true,
      'basket_id', v_basket.id,
      'name', v_basket.name,
      'price', v_basket.value,
      'unit', 'basket',
      'category', 'Pay It Forward',
      'emoji', v_basket.emoji,
      'quantity', p_quantity
    )),
    v_total, 0, v_total,
    'Pay It Forward', 'Delivered to a verified neighbour', null, 'Order Received', 'Razorpay', 'pending'
  )
  returning public.orders.id into v_order_uuid;

  return query select v_order_uuid, v_order_id, v_total;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Paid gift order -> one confirmed gift unit per basket (trigger)
-- ---------------------------------------------------------------------------

create or replace function public.pif_record_paid_gift()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb := NEW.products -> 0;
  v_basket_id text := v_item ->> 'basket_id';
  v_price numeric := (v_item ->> 'price')::numeric;
  v_qty integer := (v_item ->> 'quantity')::integer;
begin
  if TG_OP = 'UPDATE' and OLD.payment_status = 'paid' then
    return NEW;
  end if;

  -- The order must match what create_pif_gift_order wrote.
  if v_basket_id is null or v_price is null or v_price <= 0
     or v_qty is null or v_qty < 1 or v_qty > 5
     or jsonb_array_length(NEW.products) <> 1
     or NEW.total <> v_price * v_qty then
    raise exception 'Pay It Forward order % does not match its basket.', NEW.order_id;
  end if;

  insert into public.chalega_pif_donations
    (donor_id, amount, source, basket_id, reference, status, confirmed_at, order_uuid, unit_no)
  select NEW.user_id, v_price, 'basket', v_basket_id, NEW.order_id, 'confirmed', now(), NEW.id, g
    from generate_series(1, v_qty) g
  on conflict (order_uuid, unit_no) do nothing;

  return NEW;
end;
$$;

revoke all on function public.pif_record_paid_gift() from public, anon, authenticated;

drop trigger if exists orders_record_pif_gift_after_payment on public.orders;
create trigger orders_record_pif_gift_after_payment
after insert or update of payment_status on public.orders
for each row
when (NEW.order_kind = 'pif_gift' and NEW.payment_status = 'paid')
execute function public.pif_record_paid_gift();

-- ---------------------------------------------------------------------------
-- 6. No delivery job for gift orders (live body; one change marked)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_delivery_job_for_paid_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_job_id uuid;
  v_breakdown jsonb;
  v_should_create boolean := false;
  v_listing public.chalega_grower_listings%rowtype;
  v_grower public.chalega_community_growers%rowtype;
  v_community_listing_id text;
begin
  -- PIF gift: baskets are delivered later through Pay It Forward, not as an order.
  if NEW.order_kind = 'pif_gift' then
    return NEW;
  end if;

  if NEW.payment_status = 'paid'
     and (TG_OP = 'INSERT' or OLD.payment_status is distinct from 'paid') then
    v_should_create := true;
  end if;

  if NEW.payment_method = 'COD'
     and NEW.payment_status = 'pending' then
    v_should_create := true;
  end if;

  if v_should_create then
    v_breakdown := public.calculate_delivery_partner_earnings(0, 0, 0, 0, 0, 0);
    v_community_listing_id := nullif(NEW.products->0->>'community_listing_id','');

    if v_community_listing_id is not null then
      select gl.* into v_listing
      from public.chalega_grower_listings gl
      where gl.id::text = v_community_listing_id
      limit 1;

      if found then
        select cg.* into v_grower
        from public.chalega_community_growers cg
        where cg.id = v_listing.grower_id
        limit 1;
      end if;
    end if;

    if v_community_listing_id is not null and v_listing.id is not null and v_grower.id is not null then
      insert into public.chalega_delivery_jobs (
        order_id, order_source, status,
        pickup_address, pickup_area, pickup_pin,
        drop_address, drop_area, drop_pin,
        pickup_latitude, pickup_longitude,
        drop_latitude, drop_longitude,
        delivery_fee, partner_earnings,
        distance_km, waiting_minutes, demand_bonus, community_bonus, tip_amount,
        earnings_breakdown
      )
      values (
        NEW.order_id, 'community', 'pending',
        coalesce(
          nullif(btrim(v_grower.pickup_address),''),
          concat_ws(', ',
            'Community Grower - ' || v_grower.display_name,
            nullif(btrim(v_grower.locality),''),
            nullif(btrim(v_grower.city),'')
          )
        ),
        coalesce(nullif(btrim(v_grower.pickup_area),''), nullif(btrim(v_grower.locality),'')),
        nullif(btrim(v_grower.pickup_pin),''),
        NEW.address, NEW.area, NEW.pin,
        v_grower.pickup_latitude, v_grower.pickup_longitude,
        NEW.latitude, NEW.longitude,
        coalesce(NEW.delivery_fee,0),
        coalesce((v_breakdown->>'partner_earnings')::numeric,0),
        0,0,0,0,0,v_breakdown
      )
      on conflict (order_id) do nothing
      returning id into v_job_id;

      insert into public.chalega_delivery_events (job_id,event_type,metadata)
      select j.id,'job_created',
        jsonb_build_object(
          'order_id',NEW.order_id,
          'order_source','community',
          'community_listing_id',v_listing.id,
          'grower_id',v_grower.id,
          'grower_display_name',v_grower.display_name,
          'pickup_location_mode',
            case
              when v_grower.pickup_latitude is not null and v_grower.pickup_longitude is not null then 'grower_gps'
              when v_grower.pickup_area is not null or v_grower.pickup_pin is not null or v_grower.locality is not null then 'grower_area_or_pin'
              else 'grower_address_fallback'
            end,
          'drop_location_mode',
            case
              when NEW.latitude is not null and NEW.longitude is not null then 'customer_gps'
              when NEW.area is not null or NEW.pin is not null then 'customer_area_or_pin'
              else 'customer_address_only'
            end
        )
      from public.chalega_delivery_jobs j
      where j.order_id=NEW.order_id
        and not exists (
          select 1 from public.chalega_delivery_events e
          where e.job_id=j.id and e.event_type='job_created'
        );
    else
      insert into public.chalega_delivery_jobs (
        order_id,status,pickup_address,pickup_area,pickup_pin,
        drop_address,drop_area,drop_pin,pickup_latitude,pickup_longitude,
        drop_latitude,drop_longitude,delivery_fee,partner_earnings,
        distance_km,waiting_minutes,demand_bonus,community_bonus,tip_amount,earnings_breakdown
      )
      values (
        NEW.order_id,'pending','Chalega fulfilment',null,null,
        NEW.address,NEW.area,NEW.pin,null,null,NEW.latitude,NEW.longitude,
        coalesce(NEW.delivery_fee,0),coalesce((v_breakdown->>'partner_earnings')::numeric,0),
        0,0,0,0,0,v_breakdown
      )
      on conflict (order_id) do nothing
      returning public.chalega_delivery_jobs.id into v_job_id;

      insert into public.chalega_delivery_events (job_id,event_type,metadata)
      select j.id,'job_created',
        jsonb_build_object(
          'order_id',NEW.order_id,
          'order_source','standard',
          'earnings_breakdown',coalesce(j.earnings_breakdown,'{}'::jsonb),
          'location_mode',case
            when j.pickup_latitude is not null and j.drop_latitude is not null then 'pickup_and_drop_gps'
            when j.drop_latitude is not null then 'drop_gps_fallback'
            else 'area_fallback'
          end
        )
      from public.chalega_delivery_jobs j
      where j.order_id=NEW.order_id
        and not exists (
          select 1 from public.chalega_delivery_events e
          where e.job_id=j.id and e.event_type='job_created'
        );
    end if;
  end if;

  return NEW;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 7. Deliveries: use waiting gift units first (body from 20261202110000;
--    changes marked "PIF gift")
-- ---------------------------------------------------------------------------

create or replace function public.admin_create_pif_distribution(
  p_beneficiary_id uuid,
  p_basket_id      text,
  p_planned_for    date
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_b public.chalega_pif_beneficiaries%rowtype;
  v_basket public.chalega_pif_baskets%rowtype;
  v_code text;
  v_gift public.chalega_pif_donations%rowtype;  -- PIF gift
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required.';
  end if;

  -- Serialise planning so two admins can't spend the same balance.
  perform pg_advisory_xact_lock(hashtext('chalega_pif_balance'));

  select * into v_b from public.chalega_pif_beneficiaries where id = p_beneficiary_id;
  if not found or v_b.status <> 'active' then
    raise exception 'This beneficiary is not active.';
  end if;

  if v_b.next_review_at < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'This beneficiary is due for re-verification. Please re-check their document first.';
  end if;

  select * into v_basket from public.chalega_pif_baskets where id = p_basket_id and active;
  if not found then
    raise exception 'Unknown basket.';
  end if;

  if (select count(*) from public.chalega_pif_distributions x
       where x.beneficiary_id = p_beneficiary_id and x.status in ('planned', 'delivered')
         and date_trunc('month', x.created_at at time zone 'Asia/Kolkata')
           = date_trunc('month', now() at time zone 'Asia/Kolkata')) >= 2 then
    raise exception 'This household has already received 2 baskets this month.';
  end if;

  -- PIF gift: the oldest waiting gift of this basket is used first.
  select d.* into v_gift
    from public.chalega_pif_donations d
   where d.order_uuid is not null
     and d.status = 'confirmed'
     and d.basket_id = p_basket_id
     and not exists (
       select 1 from public.chalega_pif_distributions x
        where x.donation_id = d.id and x.status in ('planned', 'delivered'))
   order by d.confirmed_at, d.created_at, d.unit_no
   limit 1;

  -- PIF gift: without a waiting gift, use only money not earmarked for gifts.
  if v_gift.id is null
     and public.pif_available_balance() - public.pif_waiting_gift_value() < v_basket.value then
    raise exception 'Not enough donations available (₹% left). Record more donations first.',
      public.pif_available_balance() - public.pif_waiting_gift_value();
  end if;

  if p_planned_for is null or p_planned_for < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Please choose today or a future date.';
  end if;

  -- Secure random source (random() is predictable).
  v_code := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 10000))::text, 4, '0');

  insert into public.chalega_pif_distributions
    (beneficiary_id, basket_id, value, delivery_code, planned_for, created_by, donation_id)
  values
    (p_beneficiary_id, p_basket_id, coalesce(v_gift.amount, v_basket.value), v_code, p_planned_for, auth.uid(), v_gift.id);

  return v_code;
end;
$$;

-- Cancelling a planned delivery: unchanged, but now also takes the planning
-- lock so a gift refund can't interleave. A linked gift unit goes back to
-- waiting automatically (only planned/delivered links count).
create or replace function public.admin_cancel_pif_distribution(p_distribution_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required.';
  end if;

  -- PIF gift: same lock as planning and refunds.
  perform pg_advisory_xact_lock(hashtext('chalega_pif_balance'));

  update public.chalega_pif_distributions
     set status = 'cancelled', cancelled_at = now()
   where id = p_distribution_id and status = 'planned';

  if not found then
    raise exception 'Only a planned delivery can be cancelled.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Refund a gift order (admin), only while every basket is waiting
-- ---------------------------------------------------------------------------

create or replace function public.admin_mark_pif_gift_refunded(p_order_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required.';
  end if;

  perform pg_advisory_xact_lock(hashtext('chalega_pif_balance'));

  select * into v_order from public.orders o
   where o.order_id = btrim(p_order_id) and o.order_kind = 'pif_gift'
   for update;
  if not found then
    raise exception 'Pay It Forward order not found.';
  end if;

  if v_order.payment_status <> 'paid' then
    raise exception 'Only a paid order can be refunded (this one is %).', v_order.payment_status;
  end if;

  if exists (
    select 1
      from public.chalega_pif_donations d
      join public.chalega_pif_distributions x on x.donation_id = d.id
     where d.order_uuid = v_order.id and x.status in ('planned', 'delivered')
  ) then
    raise exception 'Some baskets from this order are already planned or delivered, so it can''t be refunded.';
  end if;

  update public.chalega_pif_donations
     set status = 'refunded'
   where order_uuid = v_order.id and status = 'confirmed';

  update public.orders
     set payment_status = 'refunded', status = 'Cancelled', updated_at = now()
   where id = v_order.id;

  return jsonb_build_object(
    'order_id', v_order.order_id,
    'amount', v_order.total,
    'razorpay_payment_id', v_order.razorpay_payment_id,
    'next_step', 'Refund this amount for this payment in the Razorpay dashboard.'
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Gift ledger (totals only) and the caller's own gifts
-- ---------------------------------------------------------------------------

create or replace function public.get_pif_gift_summary()
returns table (
  bought integer, bought_value numeric,
  delivered integer, delivered_value numeric,
  on_the_way integer,
  waiting integer, waiting_value numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with units as (
    select d.amount,
           (select x.status from public.chalega_pif_distributions x
             where x.donation_id = d.id and x.status in ('planned', 'delivered')
             limit 1) as state
      from public.chalega_pif_donations d
     where d.order_uuid is not null and d.status = 'confirmed'
  )
  select count(*)::integer,
         coalesce(sum(u.amount), 0),
         (count(*) filter (where u.state = 'delivered'))::integer,
         coalesce(sum(u.amount) filter (where u.state = 'delivered'), 0),
         (count(*) filter (where u.state = 'planned'))::integer,
         (count(*) filter (where u.state is null))::integer,
         coalesce(sum(u.amount) filter (where u.state is null), 0)
    from units u
   where auth.uid() is not null;
$$;

create or replace function public.get_my_pif_gifts()
returns table (
  order_id text, created_at timestamptz, basket_name text, emoji text,
  quantity integer, total numeric, payment_status text,
  delivered integer, on_the_way integer, waiting integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.order_id, o.created_at,
         coalesce(o.products -> 0 ->> 'name', 'Basket'),
         coalesce(o.products -> 0 ->> 'emoji', '🧺'),
         coalesce((o.products -> 0 ->> 'quantity')::integer, 0),
         o.total, o.payment_status,
         (select count(*)::integer from public.chalega_pif_donations d
           join public.chalega_pif_distributions x on x.donation_id = d.id
          where d.order_uuid = o.id and d.status = 'confirmed' and x.status = 'delivered'),
         (select count(*)::integer from public.chalega_pif_donations d
           join public.chalega_pif_distributions x on x.donation_id = d.id
          where d.order_uuid = o.id and d.status = 'confirmed' and x.status = 'planned'),
         (select count(*)::integer from public.chalega_pif_donations d
          where d.order_uuid = o.id and d.status = 'confirmed'
            and not exists (select 1 from public.chalega_pif_distributions x
                             where x.donation_id = d.id and x.status in ('planned', 'delivered')))
    from public.orders o
   where o.user_id = auth.uid()
     and o.order_kind = 'pif_gift'
     and (o.payment_status in ('paid', 'refunded') or o.created_at > now() - interval '1 day')
   order by o.created_at desc
   limit 50;
$$;

-- ---------------------------------------------------------------------------
-- 10. Admin lists (live bodies; changes marked "PIF gift")
-- ---------------------------------------------------------------------------

-- Return type gains order_kind, so the function must be dropped first.
drop function if exists public.get_admin_orders();

CREATE FUNCTION public.get_admin_orders()
 RETURNS TABLE(id uuid, order_id text, user_id uuid, customer_name text, customer_phone text, area text, pin text, total numeric, delivery_fee numeric, payment_method text, payment_status text, order_status text, created_at timestamp with time zone, updated_at timestamp with time zone, delivery_job_id uuid, delivery_job_status text, partner_name text, partner_phone text, partner_vehicle text, partner_area text, partner_earnings numeric, order_kind text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_chalega_admin() then raise exception 'Admin access required'; end if;
  set local row_security = off;
  return query
  select o.id, o.order_id, o.user_id, o.customer_name, o.customer_phone, o.area, o.pin,
    o.total, o.delivery_fee, o.payment_method, o.payment_status, o.status, o.created_at, o.updated_at,
    j.id, j.status, coalesce(pr.full_name,''), coalesce(p.phone,''), coalesce(p.vehicle_number,''), coalesce(p.city_area,''), coalesce(j.partner_earnings,0),
    o.order_kind  -- PIF gift
  from public.orders o
  left join public.chalega_delivery_jobs j on j.order_id=o.order_id
  left join public.chalega_delivery_partners p on p.id = (select a.partner_id from public.chalega_delivery_assignments a where a.job_id=j.id and a.status='accepted' order by a.accepted_at desc limit 1)
  left join public.profiles pr on pr.id=p.user_id
  order by o.created_at desc;
end; $function$;

revoke all on function public.get_admin_orders() from public, anon;
grant execute on function public.get_admin_orders() to authenticated;

-- Customer phone: skip gift orders (they have no phone).
CREATE OR REPLACE FUNCTION public.get_admin_customers()
 RETURNS TABLE(id uuid, full_name text, username text, email text, phone text, area text, ward_id integer, points integer, created_at timestamp with time zone, orders_count bigint, total_spend numeric, last_order_at timestamp with time zone, last_order_status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required';
  end if;

  set local row_security = off;

  return query
  select
    p.id::uuid,
    coalesce(p.full_name, 'Customer')::text,
    coalesce(p.username, '')::text,
    coalesce(u.email, '')::text,
    coalesce((
      select o.customer_phone::text
      from public.orders o
      where o.user_id = p.id
        and o.customer_phone is not null  -- PIF gift
      order by o.created_at desc
      limit 1
    ), '')::text,
    p.area::text,
    p.ward_id::integer,
    coalesce(p.points, 0)::integer,
    p.created_at::timestamptz,
    (select count(*)::bigint from public.orders o where o.user_id = p.id),
    coalesce((
      select sum(o.total)::numeric
      from public.orders o
      where o.user_id = p.id and o.payment_status = 'paid'
    ), 0::numeric),
    (
      select o.created_at::timestamptz
      from public.orders o
      where o.user_id = p.id
      order by o.created_at desc
      limit 1
    ),
    (
      select o.status::text
      from public.orders o
      where o.user_id = p.id
      order by o.created_at desc
      limit 1
    )
  from public.profiles p
  left join auth.users u on u.id = p.id
  order by p.created_at desc;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 11. Function permissions
-- ---------------------------------------------------------------------------

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.create_pif_gift_order(text, integer)',
    'public.admin_mark_pif_gift_refunded(text)',
    'public.get_pif_gift_summary()',
    'public.get_my_pif_gifts()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$$;

commit;
