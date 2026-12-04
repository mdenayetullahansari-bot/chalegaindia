-- Production security check (Milestone 8). READ ONLY: it changes nothing.
--
-- Run in the Supabase SQL editor. Each query answers one question; run them
-- one at a time (the editor shows only the last result) and send back any
-- rows. An empty result means that check passed.
--
-- 1. Tables in exposed schemas without row level security.
select n.nspname as schema, c.relname as table_name
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
 where c.relkind in ('r', 'p')
   and n.nspname in ('public', 'storage', 'graphql_public')
   and not c.relrowsecurity
 order by 1, 2;

-- 2. Policies that let anyone (anon or public) read or write every row.
select schemaname, tablename, policyname, cmd, roles::text, qual, with_check
  from pg_policies
 where schemaname = 'public'
   and (roles && array['anon', 'public']::name[])
   and (
     -- reads, updates and deletes of every row
     (cmd <> 'INSERT' and coalesce(qual, 'true') = 'true')
     -- writes of any row (an UPDATE without WITH CHECK reuses USING)
     or (cmd in ('INSERT', 'UPDATE', 'ALL') and coalesce(with_check, qual, 'true') = 'true')
   )
 order by tablename, policyname;

-- 3. SECURITY DEFINER functions in public without a fixed search_path.
select p.proname as function_name, pg_get_function_identity_arguments(p.oid) as args
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.prosecdef
   and not exists (
     select 1 from unnest(coalesce(p.proconfig, array[]::text[])) as cfg
      where cfg like 'search_path=%'
   )
 order by 1;

-- 4. SECURITY DEFINER functions in public that signed-out users (anon) can run.
--    Some may be intended (for example a public price list); each needs a reason.
select p.proname as function_name, pg_get_function_identity_arguments(p.oid) as args
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.prosecdef
   and has_function_privilege('anon', p.oid, 'execute')
 order by 1;

-- 5. Views in public that run with the owner's rights (not security_invoker).
select c.relname as view_name
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public'
   and c.relkind = 'v'
   and not coalesce(
     (select bool_or(opt = 'security_invoker=true' or opt = 'security_invoker=on')
        from unnest(coalesce(c.reloptions, array[]::text[])) as opt),
     false)
 order by 1;

-- 6. Storage buckets that are public.
select id, name, public from storage.buckets where public order by name;

-- 7. Every foreign key to auth.users and what happens to its rows when an
--    account is deleted. "no action" or "restrict" rows BLOCK deleting an
--    account (needed before adding "Delete my account").
select con.conrelid::regclass as table_name, con.conname as constraint_name,
       case con.confdeltype when 'a' then 'no action' when 'r' then 'restrict'
         when 'c' then 'cascade' when 'n' then 'set null' when 'd' then 'set default' end as on_delete
  from pg_constraint con
 where con.contype = 'f'
   and con.confrelid = 'auth.users'::regclass
 order by on_delete, table_name;
