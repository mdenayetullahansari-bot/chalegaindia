-- Pay It Forward basket prices from Kolkata retail rates (3 Dec 2026).
--
-- Applied 3 Dec 2026 through the dashboard SQL editor and verified:
-- dal-chawal 399, weekly-sabzi 279, family 1249; 0 gift orders left.
--
-- The seed values in 20261202110000_pay_it_forward.sql were examples. These
-- use mid-range Kolkata retail prices for ordinary brands (latest published
-- figures, Nov 2026) plus a small margin. Review monthly: onion, tomato and
-- eggs move week to week.
--
-- Family basket = one week for a family of 4 (2 adults, 2 children):
--   rice 5 kg ₹275, atta 2 kg ₹90, masoor dal 1 kg ₹110, soya chunks 200 g ₹30,
--   mustard oil 1 L ₹205, potato 3 kg ₹90, onion 1 kg ₹60, seasonal veg 2 kg ₹80,
--   eggs 12 ₹95, salt 1 kg ₹28, turmeric 100 g ₹30, sugar 1 kg ₹65,
--   tea 250 g ₹70  =  ₹1,228  ->  ₹1,249.
--
-- Also removes unpaid test gift orders from the first phone test (nothing was
-- paid; gift buying is still switched off, so no customer has one).

begin;

update public.chalega_pif_baskets set value = 399,
       contents = 'Rice 2 kg, masoor dal 1 kg, mustard oil 500 ml, salt 1 kg'
 where id = 'dal-chawal';

update public.chalega_pif_baskets set value = 279,
       contents = 'Potato 2 kg, onion 1 kg, tomato 1 kg, seasonal greens, eggs (6)'
 where id = 'weekly-sabzi';

update public.chalega_pif_baskets set value = 1249,
       contents = 'One week for a family of 4: rice 5 kg, atta 2 kg, masoor dal 1 kg, soya chunks 200 g, mustard oil 1 L, potato 3 kg, onion 1 kg, seasonal vegetables 2 kg, eggs (12), salt 1 kg, turmeric 100 g, sugar 1 kg, tea 250 g'
 where id = 'family';

delete from public.orders
 where order_kind = 'pif_gift'
   and payment_status = 'pending'
   and not exists (select 1 from public.chalega_pif_donations d where d.order_uuid = orders.id);

commit;
