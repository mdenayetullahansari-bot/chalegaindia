-- Minimal stand-ins for Supabase so the migration can run unchanged.
do $$ begin if not exists (select 1 from pg_roles where rolname=$a$anon$a$) then create role anon nologin; end if; if not exists (select 1 from pg_roles where rolname=$a$authenticated$a$) then create role authenticated nologin; end if; end $$;
create schema auth;
create table auth.users (id uuid primary key, is_anonymous boolean default false);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated;
-- Ward lookup stand-in: Ward 54 is a small box around Lake Market; ward 85 next door.
create function public.find_kmc_ward_by_point(p_lat double precision, p_lng double precision)
returns table(ward_id integer, ward_number integer, boundary_version text) language sql stable as $$
  select 54, 54, 'test' where p_lat between 22.50 and 22.53 and p_lng between 88.34 and 88.36
  union all select 85, 85, 'test' where p_lat between 22.53 and 22.56 and p_lng between 88.34 and 88.36 $$;
create table public.chalega_admins (user_id uuid primary key, active boolean default true);
create function public.is_chalega_admin() returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from public.chalega_admins where user_id=auth.uid() and active) $$;
create function public.chalega_is_registered_user() returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from auth.users u where u.id = auth.uid() and coalesce(u.is_anonymous,false) = false) $$;
grant execute on function public.chalega_is_registered_user(), public.is_chalega_admin() to authenticated;
insert into auth.users values
 ('00000000-0000-0000-0000-00000000000a', false),  -- Asha
 ('00000000-0000-0000-0000-00000000000b', false),  -- Bikram
 ('00000000-0000-0000-0000-00000000000c', false),  -- Chandni
 ('00000000-0000-0000-0000-00000000000d', true),   -- guest
 ('00000000-0000-0000-0000-00000000000e', false);  -- admin
insert into public.chalega_admins values ('00000000-0000-0000-0000-00000000000e');
