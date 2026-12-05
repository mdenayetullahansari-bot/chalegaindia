-- Points limits: read-only check before writing the migration.
-- Run in Supabase -> SQL Editor. Changes nothing. Returns no names, emails or ids.
--
-- 1. Are the three functions in production the same as the repo copies in
--    20261001191920_harden_step_referral_coin_backend.sql?
-- 2. Which columns do the tables the limits use have?
-- 3. What does honest use look like (to set limits above it)?

with fn(name, expected_md5) as (
  values
    ('sync_my_daily_steps',          'e7dfd938d31ebd30f6ed43e96cae4e26'),
    ('issue_internal_chalega_coins', '056b77815689fb8e8a6271ae182b52b5'),
    ('qualify_my_referral',          'eb32eb6fa87622d6f7c5fd7c144d9509')
)
select 'function' as check, fn.name as item,
       case
         when count(p.oid) = 0 then 'MISSING'
         when count(p.oid) > 1 then 'OVERLOADED: ' || count(p.oid)
         when md5(replace(max(p.prosrc), E'\r\n', E'\n')) = fn.expected_md5 then 'matches repo'
         else 'DIFFERENT from repo'
       end as detail
  from fn
  left join pg_proc p
    on p.proname = fn.name
   and p.pronamespace = 'public'::regnamespace
 group by fn.name, fn.expected_md5

union all
select 'columns', c.table_name,
       string_agg(c.column_name || ' ' || c.data_type, ', ' order by c.ordinal_position)
  from information_schema.columns c
 where c.table_schema = 'public'
   and c.table_name in ('daily_steps', 'chalega_points_transactions', 'chalega_referrals')
 group by c.table_name

union all
select 'steps per day, last 30 days', 'max / 99th pct / 95th pct',
       coalesce(max(steps)::text, '-') || ' / ' ||
       coalesce(round(percentile_cont(0.99) within group (order by steps))::text, '-') || ' / ' ||
       coalesce(round(percentile_cont(0.95) within group (order by steps))::text, '-')
  from public.daily_steps
 where step_date >= current_date - 30

union all
select 'step days over 60,000, last 30 days', 'rows',
       count(*)::text
  from public.daily_steps
 where step_date >= current_date - 30 and steps > 60000

union all
select 'rewarded ads per person per day, last 30 days', 'max / days with more than 5',
       coalesce(max(n)::text, '0') || ' / ' || count(*) filter (where n > 5)::text
  from (
    select user_id, (created_at at time zone 'Asia/Kolkata')::date, count(*) as n
      from public.chalega_points_transactions
     where transaction_type = 'rewarded_ad'
       and created_at >= now() - interval '30 days'
     group by 1, 2
  ) a

union all
select 'referral rewards per referrer, last 30 days', 'max / referrers with more than 10',
       coalesce(max(n)::text, '0') || ' / ' || count(*) filter (where n > 10)::text
  from (
    select referrer_user_id, count(*) as n
      from public.chalega_referrals
     where status = 'rewarded'
       and coalesce(rewarded_at, created_at) >= now() - interval '30 days'
     group by 1
  ) r;
