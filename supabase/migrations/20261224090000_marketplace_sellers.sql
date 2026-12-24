-- Sell on Chalega, step 1: local businesses register a shop and list products;
-- Chalega approves both. Shops can be browsed in the Bazaar; checkout stays
-- "coming soon" until GST/TCS, FSSAI and Razorpay Route are in place.
-- Fees live in marketplace_rates (editable in Admin) so the seller's fee
-- calculator and, later, payouts use the same numbers.

create table if not exists public.marketplace_rates (
  id boolean primary key default true check (id),
  -- Commission by shop category, percent of the item price.
  commission jsonb not null default '{"packaged":12,"cooked":12,"fresh":8,"grocery":8,"health":12,"home":12,"other":12}',
  order_fee integer not null default 10 check (order_fee between 0 and 500),          -- per order, paid by the seller
  platform_fee integer not null default 5 check (platform_fee between 0 and 100),      -- per order, paid by the customer
  delivery_fee integer not null default 29 check (delivery_fee between 0 and 500),     -- paid by the customer below free_delivery_from
  free_delivery_from integer not null default 699 check (free_delivery_from >= 0),
  cod_fee integer not null default 15 check (cod_fee between 0 and 200),
  launch_discount_pct integer not null default 50 check (launch_discount_pct between 0 and 100),
  launch_days integer not null default 30 check (launch_days between 0 and 365),
  payout_hold_days integer not null default 7 check (payout_hold_days between 0 and 60),
  tcs_pct numeric not null default 0.5 check (tcs_pct between 0 and 5),   -- GST TCS, section 52
  tds_pct numeric not null default 0.1 check (tds_pct between 0 and 5),   -- income tax TDS, section 194-O
  updated_at timestamptz not null default now()
);
insert into public.marketplace_rates (id) values (true) on conflict do nothing;

create table if not exists public.marketplace_sellers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  business_name text not null check (char_length(btrim(business_name)) between 2 and 80),
  owner_name text not null check (char_length(btrim(owner_name)) between 2 and 80),
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  category text not null check (category in ('packaged', 'cooked', 'fresh', 'grocery', 'health', 'home', 'other')),
  ward_id integer references public.kmc_wards (ward_id),
  area text not null default '' check (char_length(area) <= 80),
  address text not null default '' check (char_length(address) <= 300),
  about text not null default '' check (char_length(about) <= 500),
  emoji text not null default '🛍️' check (char_length(emoji) <= 8),
  pan text not null default '' check (pan = '' or pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
  gstin text not null default '' check (gstin = '' or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  gst_enrolment text not null default '' check (char_length(gst_enrolment) <= 30),
  fssai text not null default '' check (fssai = '' or fssai ~ '^[0-9]{14}$'),
  return_policy text not null default '' check (char_length(return_policy) <= 300),
  status text not null default 'pending' check (status in ('pending', 'approved', 'paused', 'rejected')),
  admin_note text not null default '' check (char_length(admin_note) <= 300),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists marketplace_sellers_status_idx on public.marketplace_sellers (status);

create table if not exists public.marketplace_products (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.marketplace_sellers (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 80),
  description text not null default '' check (char_length(description) <= 400),
  price integer not null check (price between 1 and 500000),
  unit text not null default 'piece' check (char_length(btrim(unit)) between 1 and 30),
  stock integer not null default 0 check (stock between 0 and 100000),
  emoji text not null default '📦' check (char_length(emoji) <= 8),
  status text not null default 'pending' check (status in ('pending', 'approved', 'paused', 'rejected')),
  admin_note text not null default '' check (char_length(admin_note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists marketplace_products_seller_idx on public.marketplace_products (seller_id);

alter table public.marketplace_rates enable row level security;
alter table public.marketplace_sellers enable row level security;
alter table public.marketplace_products enable row level security;
revoke all on public.marketplace_rates, public.marketplace_sellers, public.marketplace_products from anon, authenticated;

create or replace function public.marketplace_rates_json()
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(r) - 'id' - 'updated_at' from public.marketplace_rates r where r.id;
$$;
revoke execute on function public.marketplace_rates_json() from public, anon;
grant execute on function public.marketplace_rates_json() to authenticated;

-- ---------- Seller side ----------

create or replace function public.get_my_seller()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_s public.marketplace_sellers%rowtype;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  select * into v_s from public.marketplace_sellers where user_id = v_uid;
  return jsonb_build_object(
    'rates', public.marketplace_rates_json(),
    'seller', case when v_s.id is null then null else to_jsonb(v_s) - 'user_id' end,
    'products', coalesce((select jsonb_agg(to_jsonb(p) - 'seller_id' order by p.created_at desc)
                          from public.marketplace_products p where p.seller_id = v_s.id), '[]'::jsonb));
end;
$$;

create or replace function public.save_my_seller(
  p_business_name text, p_owner_name text, p_phone text, p_category text, p_area text, p_address text,
  p_about text, p_emoji text, p_pan text, p_gstin text, p_gst_enrolment text, p_fssai text, p_return_policy text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_phone text := right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 10);
  v_pan text := upper(btrim(coalesce(p_pan, '')));
  v_gstin text := upper(btrim(coalesce(p_gstin, '')));
  v_ward integer;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if v_gstin = '' and btrim(coalesce(p_gst_enrolment, '')) = '' then
    raise exception 'Enter your GSTIN, or your GST enrolment number for small sellers.';
  end if;
  if p_category in ('packaged', 'cooked', 'fresh', 'grocery', 'health') and btrim(coalesce(p_fssai, '')) = '' then
    raise exception 'Food and health sellers need an FSSAI registration or licence number.';
  end if;
  select ward_id into v_ward from public.profiles where id = v_uid;
  insert into public.marketplace_sellers (user_id, business_name, owner_name, phone, category, ward_id, area, address, about, emoji,
                                          pan, gstin, gst_enrolment, fssai, return_policy)
  values (v_uid, btrim(p_business_name), btrim(p_owner_name), v_phone, p_category, v_ward, btrim(coalesce(p_area, '')),
          btrim(coalesce(p_address, '')), btrim(coalesce(p_about, '')), coalesce(nullif(btrim(p_emoji), ''), '🛍️'),
          v_pan, v_gstin, btrim(coalesce(p_gst_enrolment, '')), btrim(coalesce(p_fssai, '')), btrim(coalesce(p_return_policy, '')))
  on conflict (user_id) do update set
    business_name = excluded.business_name, owner_name = excluded.owner_name, phone = excluded.phone,
    category = excluded.category, ward_id = excluded.ward_id, area = excluded.area, address = excluded.address,
    about = excluded.about, emoji = excluded.emoji, pan = excluded.pan, gstin = excluded.gstin,
    gst_enrolment = excluded.gst_enrolment, fssai = excluded.fssai, return_policy = excluded.return_policy,
    -- Changing tax or food details sends an approved shop back for review.
    status = case when public.marketplace_sellers.status = 'approved'
                   and (public.marketplace_sellers.gstin, public.marketplace_sellers.gst_enrolment, public.marketplace_sellers.fssai,
                        public.marketplace_sellers.pan, public.marketplace_sellers.category)
                       is distinct from (excluded.gstin, excluded.gst_enrolment, excluded.fssai, excluded.pan, excluded.category)
                  then 'pending'
                  when public.marketplace_sellers.status = 'rejected' then 'pending'
                  else public.marketplace_sellers.status end,
    updated_at = now();
end;
$$;

-- New or edited products go to review; stock changes alone do not.
create or replace function public.save_my_product(p_id uuid, p_title text, p_description text, p_price integer,
                                                  p_unit text, p_stock integer, p_emoji text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_seller uuid;
  v_id uuid;
begin
  select id into v_seller from public.marketplace_sellers where user_id = auth.uid() and status <> 'rejected';
  if v_seller is null then raise exception 'Register your shop first.'; end if;
  if (select count(*) from public.marketplace_products where seller_id = v_seller) >= 200 and p_id is null then
    raise exception 'A shop can list up to 200 products.';
  end if;
  if p_id is null then
    insert into public.marketplace_products (seller_id, title, description, price, unit, stock, emoji)
    values (v_seller, btrim(p_title), btrim(coalesce(p_description, '')), p_price, btrim(coalesce(nullif(p_unit, ''), 'piece')),
            greatest(coalesce(p_stock, 0), 0), coalesce(nullif(btrim(p_emoji), ''), '📦'))
    returning id into v_id;
  else
    update public.marketplace_products
       set status = case when (title, description, price, unit, emoji)
                              is distinct from (btrim(p_title), btrim(coalesce(p_description, '')), p_price,
                                                btrim(coalesce(nullif(p_unit, ''), 'piece')), coalesce(nullif(btrim(p_emoji), ''), '📦'))
                         then 'pending' else status end,
           title = btrim(p_title), description = btrim(coalesce(p_description, '')), price = p_price,
           unit = btrim(coalesce(nullif(p_unit, ''), 'piece')), stock = greatest(coalesce(p_stock, 0), 0),
           emoji = coalesce(nullif(btrim(p_emoji), ''), '📦'), updated_at = now()
     where id = p_id and seller_id = v_seller
    returning id into v_id;
    if v_id is null then raise exception 'Product not found.'; end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.set_my_product_paused(p_id uuid, p_paused boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.marketplace_products p
     set status = case when p_paused then 'paused' when p.status = 'paused' then 'approved' else p.status end, updated_at = now()
   where p.id = p_id and p.status in ('approved', 'paused')
     and p.seller_id = (select id from public.marketplace_sellers where user_id = auth.uid());
end;
$$;

-- ---------- Shoppers ----------

create or replace function public.list_marketplace_shops()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'name', s.business_name, 'category', s.category, 'area', s.area, 'ward', s.ward_id,
           'about', s.about, 'emoji', s.emoji,
           'products', (select count(*) from public.marketplace_products p where p.seller_id = s.id and p.status = 'approved'))
         order by s.approved_at), '[]'::jsonb)
  from public.marketplace_sellers s
  where s.status = 'approved'
    and exists (select 1 from public.marketplace_products p where p.seller_id = s.id and p.status = 'approved');
$$;

create or replace function public.get_marketplace_shop(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', s.id, 'name', s.business_name, 'owner', s.owner_name, 'category', s.category, 'area', s.area, 'ward', s.ward_id,
    'address', s.address, 'about', s.about, 'emoji', s.emoji, 'gstin', s.gstin, 'fssai', s.fssai,
    'return_policy', s.return_policy,
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'description', p.description,
                                                              'price', p.price, 'unit', p.unit, 'stock', p.stock, 'emoji', p.emoji)
                                           order by p.created_at)
                          from public.marketplace_products p where p.seller_id = s.id and p.status = 'approved'), '[]'::jsonb))
  from public.marketplace_sellers s
  where s.id = p_id and s.status = 'approved';
$$;

-- ---------- Admin ----------

create or replace function public.admin_list_sellers()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  return jsonb_build_object(
    'rates', public.marketplace_rates_json(),
    'sellers', coalesce((select jsonb_agg(to_jsonb(s) - 'user_id' ||
                                          jsonb_build_object('products', (select count(*) from public.marketplace_products p where p.seller_id = s.id),
                                                             'pending_products', (select count(*) from public.marketplace_products p
                                                                                  where p.seller_id = s.id and p.status = 'pending'))
                                          order by (s.status = 'pending') desc, s.created_at desc)
                         from public.marketplace_sellers s), '[]'::jsonb),
    'pending_products', coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object('shop', s.business_name) order by p.created_at)
                                  from public.marketplace_products p join public.marketplace_sellers s on s.id = p.seller_id
                                  where p.status = 'pending'), '[]'::jsonb));
end;
$$;

create or replace function public.admin_set_seller_status(p_id uuid, p_status text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  if p_status not in ('pending', 'approved', 'paused', 'rejected') then raise exception 'Unknown status.'; end if;
  update public.marketplace_sellers
     set status = p_status, admin_note = left(btrim(coalesce(p_note, '')), 300),
         approved_at = case when p_status = 'approved' then coalesce(approved_at, now()) else approved_at end,
         updated_at = now()
   where id = p_id;
end;
$$;

create or replace function public.admin_set_product_status(p_id uuid, p_status text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  if p_status not in ('pending', 'approved', 'paused', 'rejected') then raise exception 'Unknown status.'; end if;
  update public.marketplace_products set status = p_status, admin_note = left(btrim(coalesce(p_note, '')), 300), updated_at = now()
   where id = p_id;
end;
$$;

create or replace function public.admin_save_marketplace_rates(p_rates jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  update public.marketplace_rates set
    commission = coalesce(p_rates -> 'commission', commission),
    order_fee = coalesce((p_rates ->> 'order_fee')::integer, order_fee),
    platform_fee = coalesce((p_rates ->> 'platform_fee')::integer, platform_fee),
    delivery_fee = coalesce((p_rates ->> 'delivery_fee')::integer, delivery_fee),
    free_delivery_from = coalesce((p_rates ->> 'free_delivery_from')::integer, free_delivery_from),
    cod_fee = coalesce((p_rates ->> 'cod_fee')::integer, cod_fee),
    launch_discount_pct = coalesce((p_rates ->> 'launch_discount_pct')::integer, launch_discount_pct),
    launch_days = coalesce((p_rates ->> 'launch_days')::integer, launch_days),
    payout_hold_days = coalesce((p_rates ->> 'payout_hold_days')::integer, payout_hold_days),
    updated_at = now()
  where id;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'get_my_seller()',
    'save_my_seller(text, text, text, text, text, text, text, text, text, text, text, text, text)',
    'save_my_product(uuid, text, text, integer, text, integer, text)',
    'set_my_product_paused(uuid, boolean)',
    'list_marketplace_shops()',
    'get_marketplace_shop(uuid)',
    'admin_list_sellers()',
    'admin_set_seller_status(uuid, text, text)',
    'admin_set_product_status(uuid, text, text)',
    'admin_save_marketplace_rates(jsonb)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;

-- First shop: Chalega's own, with saffron at a placeholder price until the
-- real rate is confirmed (owned by the admin account).
insert into public.marketplace_sellers (user_id, business_name, owner_name, phone, category, area, about, emoji,
                                        gst_enrolment, fssai, return_policy, status, approved_at)
select u.id, 'Chalega Picks', 'Chalega Kolkata', '9000000000', 'packaged', 'Kolkata',
       'Hand-picked quality goods, chosen by the Chalega team.', '🌸', 'applied', '', 'Unopened packs can be returned within 7 days.', 'approved', now()
from auth.users u where u.id = '7ec6a113-304b-4186-91f4-624ec2fa5b16'
on conflict (user_id) do nothing;

insert into public.marketplace_products (seller_id, title, description, price, unit, stock, emoji, status)
select s.id, 'Saffron (kesar)', 'Pure saffron threads. Price to be confirmed.', 350, '1 g', 50, '🌸', 'approved'
from public.marketplace_sellers s
where s.business_name = 'Chalega Picks'
  and not exists (select 1 from public.marketplace_products p where p.seller_id = s.id and p.title = 'Saffron (kesar)');
