-- Health profile and body measurements (Milestone 1).
--
-- Sensitive health data is kept OUT of public.profiles: profiles has
-- column-level grants and is read by admin SECURITY DEFINER RPCs. These two
-- tables are readable and writable only by their owner. No admin policies.
--
-- Reused from profiles (unchanged): age, gender, daily_step_goal.
-- Current weight = the latest body_measurements.weight_kg; BMI is computed
-- on the device. Measurements can be added only after health-data consent.
--
-- Live checks before writing (2 Dec 2026): profiles columns as expected;
-- health_profiles and body_measurements did not exist.

begin;

create table public.health_profiles (
  user_id uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  date_of_birth date check (date_of_birth >= date '1900-01-01'),
  height_cm numeric(4,1) check (height_cm between 50 and 250),
  activity_level text check (activity_level in ('sedentary','light','moderate','active')),
  goal_type text check (goal_type in ('lose_weight','maintain','gain_weight','general_health')),
  target_weight_kg numeric(5,2) check (target_weight_kg between 20 and 300),
  water_goal_glasses smallint not null default 8 check (water_goal_glasses between 1 and 20),
  sleep_goal_hours numeric(3,1) not null default 8 check (sleep_goal_hours between 3 and 14),
  health_data_consent_at timestamptz,
  consent_version text check (char_length(consent_version) <= 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint health_profiles_consent_pair check ((health_data_consent_at is null) = (consent_version is null))
);

create table public.body_measurements (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  measured_at timestamptz not null default now(),
  weight_kg numeric(5,2) check (weight_kg between 20 and 300),
  waist_cm numeric(4,1) check (waist_cm between 30 and 250),
  systolic_bp smallint check (systolic_bp between 60 and 260),
  diastolic_bp smallint check (diastolic_bp between 30 and 160),
  resting_heart_rate smallint check (resting_heart_rate between 25 and 250),
  blood_glucose_mg_dl smallint check (blood_glucose_mg_dl between 20 and 600),
  glucose_context text check (glucose_context in ('fasting','after_meal','random')),
  note text check (char_length(note) <= 500),
  source text not null default 'manual' check (source = 'manual'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint body_measurements_bp_pair check ((systolic_bp is null) = (diastolic_bp is null)),
  constraint body_measurements_bp_order check (systolic_bp is null or systolic_bp > diastolic_bp),
  constraint body_measurements_glucose_context check (blood_glucose_mg_dl is not null or glucose_context is null),
  constraint body_measurements_has_value check (num_nonnulls(weight_kg, waist_cm, systolic_bp, resting_heart_rate, blood_glucose_mg_dl) > 0)
);

create index body_measurements_user_time_idx on public.body_measurements (user_id, measured_at desc);

-- Sets updated_at and blocks future dates (a CHECK can't safely use now()).
-- Postgres checks EXECUTE only when the trigger is created, so revoking it
-- from users still lets the triggers run; users just can't call it directly.
create or replace function public.health_rows_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  if tg_table_name = 'health_profiles' and new.date_of_birth > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Date of birth cannot be in the future.';
  end if;
  if tg_table_name = 'body_measurements' and new.measured_at > now() + interval '10 minutes' then
    raise exception 'Measurement time cannot be in the future.';
  end if;
  return new;
end $$;
revoke all on function public.health_rows_guard() from public, anon, authenticated;

create trigger health_profiles_guard before insert or update on public.health_profiles
  for each row execute function public.health_rows_guard();
create trigger body_measurements_guard before insert or update on public.body_measurements
  for each row execute function public.health_rows_guard();

alter table public.health_profiles enable row level security;
alter table public.body_measurements enable row level security;

create policy "Own health profile: read" on public.health_profiles for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Own health profile: create" on public.health_profiles for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Own health profile: update" on public.health_profiles for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own health profile: delete" on public.health_profiles for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "Own measurements: read" on public.body_measurements for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Own measurements: create after consent" on public.body_measurements for insert to authenticated
  with check ((select auth.uid()) = user_id and exists (
    select 1 from public.health_profiles hp
    where hp.user_id = (select auth.uid()) and hp.health_data_consent_at is not null));
create policy "Own measurements: update" on public.body_measurements for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own measurements: delete" on public.body_measurements for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.health_profiles, public.body_measurements from anon, authenticated;
grant select, insert, update, delete on public.health_profiles, public.body_measurements to authenticated;

commit;
