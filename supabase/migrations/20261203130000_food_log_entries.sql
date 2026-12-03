-- Food diary (Milestone 2): what the user ate, with a copy of the nutrient
-- values at the time of logging.
--
-- Applied 3 Dec 2026 through the dashboard SQL editor and verified:
-- RLS on, 3 policies, authenticated has DELETE/INSERT/SELECT, 1 guard trigger.
-- The app keeps it hidden until FEATURES.foodDiary is on.
--
-- Design
-- - One table. Each row keeps its own nutrient snapshot (per 100 g), its
--   source and the date the values were retrieved, so later changes to a
--   product or to the built-in list never change past entries.
-- - source = 'home_food' (built-in list, src/data/homeFoods.ts, each item
--   cited) or 'open_food_facts' (barcode lookup). No shared server cache.
-- - Missing nutrients stay NULL: the app never fills in a value.
-- - Owner-only. Inserts need health-data consent (same rule as
--   body_measurements). No updates: delete and add again.
-- - user_id references health_profiles, so deleting the health profile
--   ("Delete all my health data") also deletes the diary.
-- - Calories and macros only. No targets.

begin;

create table public.food_log_entries (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid()
    references public.health_profiles (user_id) on delete cascade,
  eaten_on date not null default ((now() at time zone 'Asia/Kolkata')::date),
  meal text not null check (meal in ('breakfast', 'lunch', 'dinner', 'snack')),
  source text not null check (source in ('home_food', 'open_food_facts')),
  food_ref text not null check (char_length(food_ref) between 1 and 64),
  food_name text not null check (char_length(btrim(food_name)) between 1 and 200),
  brand text check (char_length(brand) <= 200),
  amount_g numeric(6, 1) not null check (amount_g > 0 and amount_g <= 5000),
  kcal_100g numeric(6, 1) check (kcal_100g between 0 and 1000),
  protein_100g numeric(5, 2) check (protein_100g between 0 and 100),
  carbs_100g numeric(5, 2) check (carbs_100g between 0 and 100),
  fat_100g numeric(5, 2) check (fat_100g between 0 and 100),
  source_note text not null check (char_length(source_note) between 1 and 300),
  retrieved_on date not null,
  created_at timestamptz not null default now(),
  constraint food_log_entries_barcode check (source <> 'open_food_facts' or food_ref ~ '^[0-9]{8,14}$'),
  constraint food_log_entries_has_value check (num_nonnulls(kcal_100g, protein_100g, carbs_100g, fat_100g) > 0),
  constraint food_log_entries_date_range check (eaten_on >= date '2026-01-01')
);

create index food_log_entries_user_day_idx on public.food_log_entries (user_id, eaten_on desc, created_at);

-- Blocks dates in the future (a CHECK can't safely use now()).
create or replace function public.food_log_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.eaten_on > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'You can only log food for today or earlier.';
  end if;
  return new;
end $$;
revoke all on function public.food_log_guard() from public, anon, authenticated;

create trigger food_log_entries_guard before insert on public.food_log_entries
  for each row execute function public.food_log_guard();

alter table public.food_log_entries enable row level security;

create policy "Own food log: read" on public.food_log_entries for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Own food log: create after consent" on public.food_log_entries for insert to authenticated
  with check ((select auth.uid()) = user_id and exists (
    select 1 from public.health_profiles hp
    where hp.user_id = (select auth.uid()) and hp.health_data_consent_at is not null));
create policy "Own food log: delete" on public.food_log_entries for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.food_log_entries from anon, authenticated;
grant select, insert, delete on public.food_log_entries to authenticated;

commit;
