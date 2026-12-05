-- Read-only check: does the live product catalogue match the app's
-- built-in list (src/data/products.ts)?
--
-- Run before switching on FEATURES.remoteCatalog. Changes nothing.
-- Generated from src/data/products.ts; regenerate if that list changes.
--
-- One row per finding. "checkout" says which table checkout charges from
-- today. Every other row is a difference. Only the "checkout" row means
-- the two lists agree.

with app(id, price, available) as (
  values
    ('veg-potato', 35, true),
    ('veg-onion', 45, true),
    ('veg-tomato', 50, true),
    ('veg-brinjal', 55, true),
    ('veg-cauliflower', 60, true),
    ('veg-cabbage', 45, true),
    ('veg-carrot', 65, true),
    ('veg-cucumber', 50, true),
    ('veg-bhindi', 65, true),
    ('veg-green-chilli', 80, true),
    ('veg-ginger', 120, true),
    ('veg-garlic', 180, true),
    ('veg-lauki', 45, true),
    ('veg-karela', 70, true),
    ('veg-potol', 75, true),
    ('veg-pumpkin', 40, true),
    ('veg-ridge-gourd', 70, true),
    ('veg-spinach', 30, true),
    ('fish-rohu', 260, true),
    ('fish-katla', 320, true),
    ('fish-prawns-medium', 320, true),
    ('meat-chicken-free-range', 520, true),
    ('fruit-banana', 60, true),
    ('fruit-apple', 180, true),
    ('fruit-papaya', 60, true),
    ('fruit-guava', 90, true),
    ('fruit-mousambi', 110, true),
    ('fruit-orange', 140, true),
    ('fruit-pomegranate', 220, true),
    ('fruit-watermelon', 35, true),
    ('breakfast-milk', 35, true),
    ('breakfast-eggs', 90, true),
    ('breakfast-bread', 40, true),
    ('breakfast-butter', 60, true),
    ('breakfast-curd', 45, true),
    ('breakfast-paneer', 110, true),
    ('breakfast-oats', 160, true),
    ('breakfast-biscuits', 40, true),
    ('seasonal-mango', 160, true),
    ('seasonal-litchi', 180, false),
    ('seasonal-custard-apple', 150, true),
    ('today-fresh-fruit-box', 399, true),
    ('today-fresh-veg-basket', 299, true),
    ('today-breakfast-basket', 225, true),
    ('wellness-water-bottle', 399, true),
    ('wellness-walking-tshirt', 699, true),
    ('wellness-walking-cap', 299, true),
    ('nursery-money-plant', 149, true),
    ('nursery-snake-plant', 249, true),
    ('nursery-areca-palm', 399, true),
    ('nursery-jasmine', 199, true),
    ('nursery-rose', 179, true),
    ('nursery-chilli', 99, true),
    ('nursery-tomato', 89, true),
    ('nursery-tulsi', 99, true),
    ('nursery-potting-soil', 149, true),
    ('nursery-compost', 129, true),
    ('nursery-planter', 199, true),
    ('nursery-seed-kit', 249, true),
    ('garden-neem-cake', 149, true),
    ('garden-cocopeat', 99, true),
    ('garden-vermicompost', 179, true),
    ('garden-grow-bag', 129, true),
    ('garden-hand-tools', 299, true),
    ('garden-seed-pack', 149, true),
    ('garden-watering-can', 249, true),
    ('garden-plant-support', 99, true)
),
live as (
  select id, price, available, active from public.chalega_products
)
select 'checkout' as finding,
       case
         when bool_or(pg_get_functiondef(p.oid) like '%chalega_products%') then 'charges from chalega_products'
         else 'charges from shop_products'
       end as id,
       null::numeric as app_price, null::numeric as live_price, null::text as detail
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname = 'create_chalega_order'
union all
select 'only in app', a.id, a.price, null, null
  from app a left join live l on l.id = a.id where l.id is null
union all
select 'only in database', l.id, null, l.price, case when l.active then 'active' else 'inactive' end
  from live l left join app a on a.id = l.id where a.id is null
union all
select 'different price', a.id, a.price, l.price, null
  from app a join live l on l.id = a.id where a.price <> l.price
union all
select 'different availability', a.id, null, null,
       'app ' || a.available || ', database ' || l.available
  from app a join live l on l.id = a.id where a.available <> l.available
union all
select 'inactive in database', a.id, a.price, l.price, null
  from app a join live l on l.id = a.id where not l.active
union all
select 'price changes recorded', count(*)::text, null, null,
       'last ' || coalesce(max(h.changed_at)::text, 'never')
  from public.chalega_product_price_history h
order by 1, 2;
