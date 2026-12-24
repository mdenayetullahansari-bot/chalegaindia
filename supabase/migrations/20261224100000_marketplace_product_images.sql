-- Product photos (up to 4 public image URLs) and the real first listing:
-- KASERI Mongra Saffron from Baharat Spices & Nuts, ₹350 for 1 g.
alter table public.marketplace_products
  add column if not exists image_urls text[] not null default '{}'
  check (cardinality(image_urls) <= 4);

create or replace function public.get_marketplace_shop(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', s.id, 'name', s.business_name, 'owner', s.owner_name, 'category', s.category, 'area', s.area, 'ward', s.ward_id,
    'address', s.address, 'about', s.about, 'emoji', s.emoji, 'gstin', s.gstin, 'fssai', s.fssai,
    'return_policy', s.return_policy,
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'description', p.description,
                                                              'price', p.price, 'unit', p.unit, 'stock', p.stock, 'emoji', p.emoji,
                                                              'image_urls', to_jsonb(p.image_urls))
                                           order by p.created_at)
                          from public.marketplace_products p where p.seller_id = s.id and p.status = 'approved'), '[]'::jsonb))
  from public.marketplace_sellers s
  where s.id = p_id and s.status = 'approved';
$$;

create or replace function public.list_marketplace_shops()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'name', s.business_name, 'category', s.category, 'area', s.area, 'ward', s.ward_id,
           'about', s.about, 'emoji', s.emoji,
           'products', (select count(*) from public.marketplace_products p where p.seller_id = s.id and p.status = 'approved'),
           'image', (select p.image_urls[1] from public.marketplace_products p
                     where p.seller_id = s.id and p.status = 'approved' and cardinality(p.image_urls) > 0
                     order by p.created_at limit 1))
         order by s.approved_at), '[]'::jsonb)
  from public.marketplace_sellers s
  where s.status = 'approved'
    and exists (select 1 from public.marketplace_products p where p.seller_id = s.id and p.status = 'approved');
$$;

update public.marketplace_sellers
   set business_name = 'Baharat Spices & Nuts',
       owner_name = 'Baharat Spices & Nuts',
       about = 'KASERI saffron from Kashmir, packed fresh.',
       emoji = '🌸',
       updated_at = now()
 where business_name = 'Chalega Picks';

update public.marketplace_products p
   set title = 'KASERI Mongra Saffron',
       description = 'Deep crimson Mongra threads. Product of Kashmir. 1 g net, inclusive of all taxes.',
       price = 350,
       unit = '1 g',
       image_urls = array['https://chalegaindia.vercel.app/marketplace/kaseri-front.jpg',
                          'https://chalegaindia.vercel.app/marketplace/kaseri-lifestyle.jpg'],
       updated_at = now()
  from public.marketplace_sellers s
 where s.id = p.seller_id and s.business_name = 'Baharat Spices & Nuts' and p.title = 'Saffron (kesar)';
