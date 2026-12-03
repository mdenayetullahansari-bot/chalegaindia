-- Fix health_rows_guard() from 20261203090000_health_profile_and_measurements.
--
-- The original used `if tg_table_name = 'body_measurements' and new.measured_at ...`.
-- PL/pgSQL does not skip the field lookup when the first condition is false,
-- so every insert/update on health_profiles failed with
-- 42703: record "new" has no field "measured_at".
-- Checking each table in its own branch means only that table's fields are read.

create or replace function public.health_rows_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  if tg_table_name = 'health_profiles' then
    if new.date_of_birth > (now() at time zone 'Asia/Kolkata')::date then
      raise exception 'Date of birth cannot be in the future.';
    end if;
  elsif tg_table_name = 'body_measurements' then
    if new.measured_at > now() + interval '10 minutes' then
      raise exception 'Measurement time cannot be in the future.';
    end if;
  end if;
  return new;
end $$;

revoke all on function public.health_rows_guard() from public, anon, authenticated;
