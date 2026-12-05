-- Order notifications, step B: read-only check before writing the triggers.
-- Run in Supabase -> SQL Editor after enabling pg_net. Changes nothing.
-- Returns no names, phones, emails, ids or order numbers.

select 'extension' as check, e.extname as item, e.extversion || ' in schema ' || n.nspname as detail
  from pg_extension e join pg_namespace n on n.oid = e.extnamespace
 where e.extname in ('pg_net', 'pg_cron')

union all
select 'columns', c.table_name,
       string_agg(c.column_name || ' ' || c.data_type || case when c.is_nullable = 'NO' then ' not null' else '' end,
                  ', ' order by c.ordinal_position)
  from information_schema.columns c
 where c.table_schema = 'public'
   and c.table_name in ('orders', 'chalega_home_kitchen_orders')
 group by c.table_name

union all
select 'status check', t.relname, pg_get_constraintdef(k.oid)
  from pg_constraint k join pg_class t on t.oid = k.conrelid
 where t.relnamespace = 'public'::regnamespace
   and t.relname in ('orders', 'chalega_home_kitchen_orders')
   and k.contype = 'c'
   and pg_get_constraintdef(k.oid) ilike '%status%'

union all
select 'status values, last 90 days', 'orders', string_agg(status || ': ' || n, ', ' order by n desc)
  from (select status, count(*) as n from public.orders
         where created_at >= now() - interval '90 days' group by status) s

union all
select 'status values, last 90 days', 'chalega_home_kitchen_orders', string_agg(status || ': ' || n, ', ' order by n desc)
  from (select status, count(*) as n from public.chalega_home_kitchen_orders
         where created_at >= now() - interval '90 days' group by status) s

union all
select 'order number shape', 'orders',
       count(*) || ' total, ' || count(*) filter (where order_id ~ '^[A-Za-z0-9_-]+$') || ' plain letters/digits/-/_'
  from public.orders

union all
select 'order number shape', 'chalega_home_kitchen_orders',
       count(*) || ' total, ' || count(*) filter (where order_id ~ '^[A-Za-z0-9_-]+$') || ' plain letters/digits/-/_'
  from public.chalega_home_kitchen_orders

union all
select 'push tokens saved', 'push_tokens', count(*)::text
  from public.push_tokens;
