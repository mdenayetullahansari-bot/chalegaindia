-- Product catalogue in the database: one price list for the app and orders.
--
-- Applied to the live project on 2 Dec 2026 (SQL editor, recorded in
-- migration history). The app keeps using its built-in list until
-- FEATURES.remoteCatalog is switched on (src/lib/features.ts).
--
-- What this adds
-- - public.chalega_products: every Bazaar product with its current price and
--   availability. Seeded from src/data/products.ts with the same IDs, so
--   existing carts, baskets and favourites keep working.
-- - public.chalega_product_price_history: every price or availability change,
--   with who made it and when.
-- - Admin functions to change today's prices and availability.
--
-- Two price lists, kept in step
-- - create_chalega_order (checkout) still prices items from
--   public.shop_products. Until it is changed to read public.chalega_products
--   (a separate, reviewed change), admin_update_product writes the new price
--   and availability to BOTH tables in one transaction, so the app never
--   shows one price and charges another. The seed below also copies the live
--   shop_products prices.
--
-- Security: everyone signed in (including guests) can read active
-- products; nobody can write to the tables directly; admins change prices
-- through the functions below, which check public.is_chalega_admin().

begin;

create table if not exists public.chalega_products (
  id              text primary key check (id ~ '^[a-z0-9-]{3,60}$'),
  name            text not null check (char_length(btrim(name)) between 2 and 80),
  name_bn         text check (name_bn is null or char_length(name_bn) <= 80),
  category        text not null check (category in (
                    'Vegetables', 'Fish & Meat', 'Fruits', 'Breakfast & Dairy', 'Seasonal',
                    'Today''s Fresh Market', 'Wellness & Fitness', 'Nursery & Plants', 'Gardening')),
  unit            text not null check (unit in (
                    'kg', '500 g', 'piece', 'dozen', 'litre', '500 ml', 'pack', 'bunch')),
  price           numeric(10, 2) not null check (price > 0 and price <= 100000),
  emoji           text not null default '🛒',
  description     text not null default '' check (char_length(description) <= 300),
  image_url       text check (image_url is null or image_url ~ '^https://'),
  available       boolean not null default true,
  seasonal        boolean not null default false,
  featured_today  boolean not null default false,
  sort_order      integer not null default 1000,
  active          boolean not null default true,
  updated_at      timestamptz not null default now(),
  updated_by      uuid references auth.users (id) on delete set null
);

create index if not exists chalega_products_listing_idx
  on public.chalega_products (category, sort_order) where active;
create index if not exists chalega_products_updated_by_idx
  on public.chalega_products (updated_by);

create table if not exists public.chalega_product_price_history (
  id               bigint generated always as identity primary key,
  product_id       text not null references public.chalega_products (id) on delete cascade,
  old_price        numeric(10, 2),
  new_price        numeric(10, 2) not null,
  old_available    boolean,
  new_available    boolean not null,
  changed_by       uuid references auth.users (id) on delete set null,
  changed_at       timestamptz not null default now()
);

create index if not exists chalega_product_price_history_product_idx
  on public.chalega_product_price_history (product_id, changed_at desc);
create index if not exists chalega_product_price_history_changed_by_idx
  on public.chalega_product_price_history (changed_by);

alter table public.chalega_products              enable row level security;
alter table public.chalega_product_price_history enable row level security;

revoke all on table public.chalega_products              from anon, authenticated;
revoke all on table public.chalega_product_price_history from anon, authenticated;

grant select on table public.chalega_products to authenticated;

drop policy if exists "Signed-in users read active products" on public.chalega_products;
create policy "Signed-in users read active products"
  on public.chalega_products for select to authenticated
  using (active);

-- ---------------------------------------------------------------------------
-- Seed: the current app catalogue (src/data/products.ts), same IDs and prices.
-- Existing rows are left alone so re-running never overwrites live prices.
-- ---------------------------------------------------------------------------

insert into public.chalega_products
  (id, name, category, unit, price, emoji, description, available, seasonal, featured_today, sort_order)
values
  ('veg-potato', 'Potato', 'Vegetables', 'kg', 35.00, '🥔', 'Everyday fresh potatoes for the family kitchen.', true, false, false, 10),
  ('veg-onion', 'Onion', 'Vegetables', 'kg', 45.00, '🧅', 'Fresh onions for everyday cooking.', true, false, false, 20),
  ('veg-tomato', 'Tomato', 'Vegetables', 'kg', 50.00, '🍅', 'Fresh tomatoes for curries, salads and daily meals.', true, false, true, 30),
  ('veg-brinjal', 'Brinjal', 'Vegetables', 'kg', 55.00, '🍆', 'Fresh brinjal selected for everyday cooking.', true, false, true, 40),
  ('veg-cauliflower', 'Cauliflower', 'Vegetables', 'piece', 60.00, '🥦', 'Fresh cauliflower for home cooking.', true, true, false, 50),
  ('veg-cabbage', 'Cabbage', 'Vegetables', 'kg', 45.00, '🥬', 'Fresh cabbage for sabzi, stir-fry and salads.', true, true, false, 60),
  ('veg-carrot', 'Carrot', 'Vegetables', 'kg', 65.00, '🥕', 'Fresh carrots for cooking and healthy snacking.', true, false, false, 70),
  ('veg-cucumber', 'Cucumber', 'Vegetables', 'kg', 50.00, '🥒', 'Crisp fresh cucumbers for salads and everyday meals.', true, false, false, 80),
  ('veg-bhindi', 'Bhindi', 'Vegetables', 'kg', 65.00, '🥬', 'Fresh bhindi for everyday Indian cooking.', true, false, true, 90),
  ('veg-green-chilli', 'Green Chilli', 'Vegetables', 'kg', 80.00, '🌶️', 'Fresh green chillies for daily cooking.', true, false, false, 100),
  ('veg-ginger', 'Ginger', 'Vegetables', 'kg', 120.00, '🫚', 'Fresh ginger for tea, cooking and everyday use.', true, false, false, 110),
  ('veg-garlic', 'Garlic', 'Vegetables', 'kg', 180.00, '🧄', 'Fresh garlic for everyday cooking.', true, false, false, 120),
  ('veg-lauki', 'Bottle Gourd', 'Vegetables', 'piece', 45.00, '🥒', 'Fresh lauki for light everyday meals.', true, false, false, 130),
  ('veg-karela', 'Bitter Gourd', 'Vegetables', 'kg', 70.00, '🥒', 'Fresh karela for traditional home cooking.', true, false, false, 140),
  ('veg-potol', 'Potol', 'Vegetables', 'kg', 75.00, '🥒', 'Fresh pointed gourd, popular in Bengali cooking.', true, true, true, 150),
  ('veg-pumpkin', 'Pumpkin', 'Vegetables', 'kg', 40.00, '🎃', 'Fresh pumpkin for curries and home cooking.', true, false, false, 160),
  ('veg-ridge-gourd', 'Ridge Gourd', 'Vegetables', 'kg', 70.00, '🥒', 'Fresh jhinge for everyday Bengali and Indian meals.', true, true, false, 170),
  ('veg-spinach', 'Spinach', 'Vegetables', 'bunch', 30.00, '🥬', 'Fresh leafy spinach for everyday healthy meals.', true, false, true, 180),
  ('fish-rohu', 'Rohu (Rui)', 'Fish & Meat', 'kg', 260.00, '🐟', 'Fresh rohu, the everyday Bengali fish for maacher jhol. Cleaned and cut into curry pieces.', true, false, true, 190),
  ('fish-katla', 'Katla', 'Fish & Meat', 'kg', 320.00, '🐟', 'Fresh katla for jhol and kalia. Cleaned and cut into curry pieces.', true, false, true, 200),
  ('fish-prawns-medium', 'Prawns (medium)', 'Fish & Meat', '500 g', 320.00, '🦐', 'Medium prawns for chingri malai curry and bhapa. Cleaned and deveined.', true, false, false, 210),
  ('meat-chicken-free-range', 'Free-range chicken (desi)', 'Fish & Meat', 'kg', 520.00, '🐔', 'Free-range desi chicken, firmer and more flavourful than broiler. Cut to curry size.', true, false, false, 220),
  ('fruit-banana', 'Banana', 'Fruits', 'dozen', 60.00, '🍌', 'Fresh bananas for breakfast and everyday snacking.', true, false, true, 230),
  ('fruit-apple', 'Apple', 'Fruits', 'kg', 180.00, '🍎', 'Fresh apples selected for everyday family use.', true, false, false, 240),
  ('fruit-papaya', 'Papaya', 'Fruits', 'kg', 60.00, '🧡', 'Fresh papaya for breakfast and healthy snacking.', true, false, true, 250),
  ('fruit-guava', 'Guava', 'Fruits', 'kg', 90.00, '🍐', 'Fresh guava with a naturally sweet, crisp bite.', true, true, true, 260),
  ('fruit-mousambi', 'Mousambi', 'Fruits', 'kg', 110.00, '🍊', 'Fresh sweet lime, ideal for juice and snacking.', true, true, true, 270),
  ('fruit-orange', 'Orange', 'Fruits', 'kg', 140.00, '🍊', 'Fresh oranges for everyday family snacking.', true, true, false, 280),
  ('fruit-pomegranate', 'Pomegranate', 'Fruits', 'kg', 220.00, '🍎', 'Fresh pomegranates selected for home delivery.', true, false, true, 290),
  ('fruit-watermelon', 'Watermelon', 'Fruits', 'kg', 35.00, '🍉', 'Fresh watermelon for a refreshing family treat.', true, true, false, 300),
  ('breakfast-milk', 'Fresh Milk', 'Breakfast & Dairy', '500 ml', 35.00, '🥛', 'Everyday milk for tea, coffee, breakfast and cooking.', true, false, true, 310),
  ('breakfast-eggs', 'Eggs', 'Breakfast & Dairy', 'dozen', 90.00, '🥚', 'Fresh eggs for breakfast and everyday family meals.', true, false, true, 320),
  ('breakfast-bread', 'Bread', 'Breakfast & Dairy', 'pack', 40.00, '🍞', 'Fresh everyday bread for breakfast and snacks.', true, false, true, 330),
  ('breakfast-butter', 'Butter', 'Breakfast & Dairy', 'pack', 60.00, '🧈', 'Everyday butter for toast, cooking and breakfast.', true, false, false, 340),
  ('breakfast-curd', 'Curd', 'Breakfast & Dairy', '500 ml', 45.00, '🥣', 'Fresh curd for meals, breakfast and snacks.', true, false, false, 350),
  ('breakfast-paneer', 'Paneer', 'Breakfast & Dairy', '500 g', 110.00, '🧀', 'Fresh paneer for family meals.', true, false, false, 360),
  ('breakfast-oats', 'Oats', 'Breakfast & Dairy', 'pack', 160.00, '🥣', 'Simple breakfast oats for an everyday healthy routine.', true, false, false, 370),
  ('breakfast-biscuits', 'Everyday Biscuits', 'Breakfast & Dairy', 'pack', 40.00, '🍪', 'Everyday biscuits for tea-time and snacks.', true, false, false, 380),
  ('seasonal-mango', 'Seasonal Mango', 'Seasonal', 'kg', 160.00, '🥭', 'Seasonal mangoes selected according to current market availability.', true, true, true, 390),
  ('seasonal-litchi', 'Seasonal Litchi', 'Seasonal', 'kg', 180.00, '🍒', 'Seasonal litchi when fresh market supply is available.', false, true, false, 400),
  ('seasonal-custard-apple', 'Custard Apple', 'Seasonal', 'kg', 150.00, '🍈', 'Seasonal custard apple when available from the market.', true, true, false, 410),
  ('today-fresh-fruit-box', 'Today''s Fresh Fruit Box', 'Today''s Fresh Market', 'pack', 399.00, '🍎', 'A changing selection of fresh fruit based on todays market supply.', true, true, true, 420),
  ('today-fresh-veg-basket', 'Today''s Fresh Vegetable Basket', 'Today''s Fresh Market', 'pack', 299.00, '🥬', 'A useful mix of fresh vegetables selected from market supply.', true, true, true, 430),
  ('today-breakfast-basket', 'Daily Breakfast Basket', 'Today''s Fresh Market', 'pack', 225.00, '🥛', 'Milk, bread and eggs for an easy family breakfast.', true, false, true, 440),
  ('wellness-water-bottle', 'Chalega Kolkata Water Bottle', 'Wellness & Fitness', 'piece', 399.00, '💧', 'Reusable bottle for everyday hydration.', true, false, false, 450),
  ('wellness-walking-tshirt', 'Chalega Kolkata Walking T-Shirt', 'Wellness & Fitness', 'piece', 699.00, '👕', 'Comfortable T-shirt for walking and exercise.', true, false, false, 460),
  ('wellness-walking-cap', 'Walking Cap', 'Wellness & Fitness', 'piece', 299.00, '🧢', 'Lightweight cap for outdoor walks.', true, false, false, 470),
  ('nursery-money-plant', 'Money Plant', 'Nursery & Plants', 'piece', 149.00, '🪴', 'Easy-care indoor money plant for homes and offices.', true, false, true, 480),
  ('nursery-snake-plant', 'Snake Plant', 'Nursery & Plants', 'piece', 249.00, '🌿', 'Hardy indoor plant that suits modern homes and offices.', true, false, false, 490),
  ('nursery-areca-palm', 'Areca Palm', 'Nursery & Plants', 'piece', 399.00, '🌴', 'Popular indoor palm for a fresh green living space.', true, false, true, 500),
  ('nursery-jasmine', 'Jasmine Plant', 'Nursery & Plants', 'piece', 199.00, '🌸', 'Fragrant flowering plant for balconies and sunny spaces.', true, true, false, 510),
  ('nursery-rose', 'Rose Plant', 'Nursery & Plants', 'piece', 179.00, '🌹', 'Flowering rose plant suitable for balconies and gardens.', true, true, true, 520),
  ('nursery-chilli', 'Green Chilli Plant', 'Nursery & Plants', 'piece', 99.00, '🌶️', 'Kitchen-garden chilli plant for balconies and small spaces.', true, true, false, 530),
  ('nursery-tomato', 'Tomato Plant', 'Nursery & Plants', 'piece', 89.00, '🍅', 'Home-grown tomato plant for pots, terraces and balconies.', true, true, true, 540),
  ('nursery-tulsi', 'Tulsi Plant', 'Nursery & Plants', 'piece', 99.00, '🌱', 'Healthy tulsi plant for a home balcony or courtyard.', true, false, true, 550),
  ('nursery-potting-soil', 'Potting Soil', 'Nursery & Plants', 'pack', 149.00, '🪨', 'Ready-to-use growing medium for common home plants.', true, false, false, 560),
  ('nursery-compost', 'Organic Compost', 'Nursery & Plants', 'pack', 129.00, '🌾', 'Organic compost for balcony, terrace and home gardening.', true, false, false, 570),
  ('nursery-planter', 'Decorative Planter', 'Nursery & Plants', 'piece', 199.00, '🪴', 'Simple decorative planter for indoor and balcony plants.', true, false, false, 580),
  ('nursery-seed-kit', 'Home Kitchen Garden Seed Kit', 'Nursery & Plants', 'pack', 249.00, '🌱', 'Beginner-friendly seed selection for a small home kitchen garden.', true, false, true, 590),
  ('garden-neem-cake', 'Neem Cake', 'Gardening', 'pack', 149.00, '🌿', 'Natural soil amendment for everyday home gardening.', true, false, false, 600),
  ('garden-cocopeat', 'Cocopeat', 'Gardening', 'pack', 99.00, '🥥', 'Lightweight growing medium for pots and balcony gardens.', true, false, true, 610),
  ('garden-vermicompost', 'Vermicompost', 'Gardening', 'pack', 179.00, '🌱', 'Nutrient-rich compost for healthy home plants.', true, false, true, 620),
  ('garden-grow-bag', 'Grow Bag', 'Gardening', 'piece', 129.00, '🪴', 'Lightweight grow bag for vegetables, herbs and flowers.', true, false, false, 630),
  ('garden-hand-tools', 'Home Gardening Tool Set', 'Gardening', 'pack', 299.00, '🛠️', 'Basic hand tools for planting, potting and everyday garden care.', true, false, true, 640),
  ('garden-seed-pack', 'Balcony Vegetable Seed Pack', 'Gardening', 'pack', 149.00, '🥕', 'Beginner-friendly seeds for a small balcony kitchen garden.', true, true, true, 650),
  ('garden-watering-can', 'Watering Can', 'Gardening', 'piece', 249.00, '🚿', 'Compact watering can for balcony and terrace plants.', true, false, false, 660),
  ('garden-plant-support', 'Plant Support Sticks', 'Gardening', 'pack', 99.00, '🎋', 'Simple supports for climbing and growing plants.', true, false, false, 670)
on conflict (id) do nothing;

-- Checkout prices orders from public.shop_products today, so start from its
-- live prices and availability in case they changed after this file was
-- written.
update public.chalega_products c
   set price = s.price, available = s.available, updated_at = now()
  from public.shop_products s
 where s.id = c.id
   and (c.price is distinct from s.price or c.available is distinct from s.available);

-- ---------------------------------------------------------------------------
-- Admin functions
-- ---------------------------------------------------------------------------

-- Every product (including inactive) with when its price last changed.
create or replace function public.admin_list_products()
returns table (
  id text, name text, category text, unit text, price numeric, emoji text,
  available boolean, featured_today boolean, active boolean,
  updated_at timestamptz, sort_order integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required.';
  end if;

  return query
  select p.id, p.name, p.category, p.unit, p.price, p.emoji, p.available,
         p.featured_today, p.active, p.updated_at, p.sort_order
    from public.chalega_products p
   order by p.category, p.sort_order;
end;
$$;

-- Change one product's price and/or availability for today. Logs the change.
-- A price change of more than 3x up or down is refused as a likely typo.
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

  -- Checkout (create_chalega_order) still prices orders from
  -- public.shop_products. Change it in the same transaction so the price
  -- shown in the app is always the price charged. Remove this once
  -- create_chalega_order reads public.chalega_products.
  update public.shop_products
     set price      = round(p_price, 2),
         available  = coalesce(p_available, v_old.available),
         updated_at = now()
   where id = p_product_id;

  if not found then
    raise exception 'This product is missing from the checkout price list, so its price was not changed. Please contact support.';
  end if;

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

revoke all on function public.admin_list_products() from public, anon;
grant execute on function public.admin_list_products() to authenticated;
revoke all on function public.admin_update_product(text, numeric, boolean, boolean) from public, anon;
grant execute on function public.admin_update_product(text, numeric, boolean, boolean) to authenticated;

commit;

-- Verification (read-only, after applying):
--   select count(*) from public.chalega_products;            -- expect 67
--   select id, price, unit from public.chalega_products
--    where category = 'Fish & Meat' order by sort_order;     -- rohu, katla, prawns, chicken
