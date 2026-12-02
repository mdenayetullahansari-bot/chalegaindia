-- Prices confirmed by the owner on 2 Dec 2026. Applied to the live project
-- through the dashboard SQL editor (24 rows inserted) and recorded in
-- supabase_migrations.schema_migrations as 20261201170200.
--
-- Add app catalogue products that are missing from public.shop_products.
--
-- Why: create_chalega_order (both overloads) prices every cart item from
-- public.shop_products and rejects any product id it cannot find there
-- ("One or more products are invalid"). As of 1 Dec 2026 the live table has
-- 43 rows; these 24 products are in src/data/products.ts but not in the
-- table, so a cart containing any of them cannot be checked out.
--
-- Values are copied from src/data/products.ts. The 40 products that exist in
-- both places already match on price, unit and availability.
--
-- on conflict do nothing: an id that already exists keeps its live price.

begin;

insert into public.shop_products (id, name, price, unit, category, emoji, available)
values
  -- New fish & meat items (added to the app on 1 Dec 2026)
  ('fish-rohu', 'Rohu (Rui)', 260, 'kg', 'Fish & Meat', '🐟', true),
  ('fish-katla', 'Katla', 320, 'kg', 'Fish & Meat', '🐟', true),
  ('fish-prawns-medium', 'Prawns (medium)', 320, '500 g', 'Fish & Meat', '🦐', true),
  ('meat-chicken-free-range', 'Free-range chicken (desi)', 520, 'kg', 'Fish & Meat', '🐔', true),

  -- Nursery & gardening items (in the app since the "Add Gardening products"
  -- commit, never added to shop_products)
  ('nursery-money-plant', 'Money Plant', 149, 'piece', 'Nursery & Plants', '🪴', true),
  ('nursery-snake-plant', 'Snake Plant', 249, 'piece', 'Nursery & Plants', '🌿', true),
  ('nursery-areca-palm', 'Areca Palm', 399, 'piece', 'Nursery & Plants', '🌴', true),
  ('nursery-jasmine', 'Jasmine Plant', 199, 'piece', 'Nursery & Plants', '🌸', true),
  ('nursery-rose', 'Rose Plant', 179, 'piece', 'Nursery & Plants', '🌹', true),
  ('nursery-chilli', 'Green Chilli Plant', 99, 'piece', 'Nursery & Plants', '🌶️', true),
  ('nursery-tomato', 'Tomato Plant', 89, 'piece', 'Nursery & Plants', '🍅', true),
  ('nursery-tulsi', 'Tulsi Plant', 99, 'piece', 'Nursery & Plants', '🌱', true),
  ('nursery-potting-soil', 'Potting Soil', 149, 'pack', 'Nursery & Plants', '🪨', true),
  ('nursery-compost', 'Organic Compost', 129, 'pack', 'Nursery & Plants', '🌾', true),
  ('nursery-planter', 'Decorative Planter', 199, 'piece', 'Nursery & Plants', '🪴', true),
  ('nursery-seed-kit', 'Home Kitchen Garden Seed Kit', 249, 'pack', 'Nursery & Plants', '🌱', true),
  ('garden-neem-cake', 'Neem Cake', 149, 'pack', 'Gardening', '🌿', true),
  ('garden-cocopeat', 'Cocopeat', 99, 'pack', 'Gardening', '🥥', true),
  ('garden-vermicompost', 'Vermicompost', 179, 'pack', 'Gardening', '🌱', true),
  ('garden-grow-bag', 'Grow Bag', 129, 'piece', 'Gardening', '🪴', true),
  ('garden-hand-tools', 'Home Gardening Tool Set', 299, 'pack', 'Gardening', '🛠️', true),
  ('garden-seed-pack', 'Balcony Vegetable Seed Pack', 149, 'pack', 'Gardening', '🥕', true),
  ('garden-watering-can', 'Watering Can', 249, 'piece', 'Gardening', '🚿', true),
  ('garden-plant-support', 'Plant Support Sticks', 99, 'pack', 'Gardening', '🎋', true)
on conflict (id) do nothing;

commit;

-- Verification (read-only): expect 24 rows with the prices above.
--   select id, price, unit, available from public.shop_products
--    where id like 'fish-%' or id like 'meat-%'
--       or id like 'nursery-%' or id like 'garden-%'
--    order by id;
