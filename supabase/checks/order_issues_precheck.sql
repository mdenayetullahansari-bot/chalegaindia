-- Order problems ("Report a problem"): read-only check before the migration.
-- Run in Supabase -> SQL Editor. Changes nothing. Returns no user data.

select 'table name free' as check, n as item,
       (to_regclass('public.' || n) is null)::text as detail
  from unnest(array['chalega_order_issues']) n

union all
select 'existing similar tables', c.relname, 'exists'
  from pg_class c
 where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
   and c.relname ~ '(issue|complaint|ticket|support|dispute|refund_request)'

union all
select 'function', p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
       case when p.prosecdef then 'security definer' else 'security invoker' end
         || ', returns ' || pg_get_function_result(p.oid)
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and p.proname in ('is_chalega_admin', 'report_order_issue', 'admin_update_order_issue')

union all
select 'orders.order_id unique', t.relname,
       coalesce(string_agg(pg_get_constraintdef(k.oid), '; '), 'NO UNIQUE CONSTRAINT')
  from pg_class t
  left join pg_constraint k on k.conrelid = t.oid and k.contype in ('u', 'p')
       and pg_get_constraintdef(k.oid) ilike '%order_id%'
 where t.relnamespace = 'public'::regnamespace
   and t.relname in ('orders', 'chalega_home_kitchen_orders')
 group by t.relname

union all
select 'orders select policies', tablename,
       string_agg(policyname || ' [' || cmd || '] ' || coalesce(qual, ''), ' | ')
  from pg_policies
 where schemaname = 'public' and tablename in ('orders', 'chalega_home_kitchen_orders')
   and cmd in ('SELECT', 'ALL')
 group by tablename;
