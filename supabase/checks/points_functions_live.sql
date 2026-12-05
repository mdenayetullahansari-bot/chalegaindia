-- Read-only: the live text of the two points functions that differ from
-- the repo. Run in Supabase -> SQL Editor and copy both rows.
-- Changes nothing. Function code only, no user data.

select p.proname as function_name,
       pg_get_functiondef(p.oid) as definition
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and p.proname in ('issue_internal_chalega_coins', 'qualify_my_referral')
 order by p.proname;
