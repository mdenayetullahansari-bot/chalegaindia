-- Account deletion design (Milestone 8). READ ONLY: it changes nothing.
--
-- Lists the columns and triggers of every table that check 7b found blocking
-- account deletion, plus the tables that hold a person's order and delivery
-- details. Run it on its own and send back the whole result.
select 'column' as kind,
       c.table_name::text,
       c.column_name::text as name,
       c.data_type || case when c.is_nullable = 'NO' then ' not null' else '' end as detail
  from information_schema.columns c
 where c.table_schema = 'public'
   and c.table_name in (
     'chalega_points_transactions', 'competition_winners',
     'chalega_referrals', 'chalega_referral_codes',
     'chalega_delivery_partners', 'chalega_delivery_payouts', 'chalega_delivery_batches',
     'chalega_delivery_jobs', 'chalega_grower_earnings',
     'chalega_home_kitchen_orders', 'orders'
   )
union all
select 'trigger', t.event_object_table::text, t.trigger_name::text,
       t.action_timing || ' ' || t.event_manipulation || ': ' || t.action_statement
  from information_schema.triggers t
 where t.event_object_schema = 'public'
   and t.event_object_table in (
     'chalega_points_transactions', 'competition_winners',
     'chalega_referrals', 'chalega_referral_codes',
     'chalega_delivery_partners', 'chalega_delivery_payouts', 'chalega_delivery_batches',
     'chalega_delivery_jobs', 'chalega_grower_earnings',
     'chalega_home_kitchen_orders', 'orders', 'profiles'
   )
union all
select 'references_orders', con.conrelid::regclass::text, con.conname::text,
       pg_get_constraintdef(con.oid)
  from pg_constraint con
 where con.contype = 'f'
   and con.confrelid = 'public.orders'::regclass
 order by 1, 2, 3;
