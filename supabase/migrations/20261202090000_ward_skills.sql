-- Ward Skills v1: residents offer skills, neighbours send booking requests.
--
-- Applied to the live project on 2 Dec 2026 (SQL editor, recorded in
-- migration history). The app keeps this feature hidden until
-- FEATURES.wardSkills is switched on (src/lib/features.ts).
--
-- Security model
-- - RLS is enabled on every table and clients get NO direct table grants
--   (except reading active categories). All reads and writes go through the
--   SECURITY DEFINER functions below, which check auth.uid() and allowed
--   state changes.
-- - A provider's phone and a customer's phone/area are returned only to the
--   other party AFTER the provider has accepted the request.
-- - Admin functions require public.is_chalega_admin().
-- - Version 1 holds no money: customers pay providers directly after the job.

begin;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.chalega_skill_categories (
  id               text primary key,
  name_en          text not null,
  name_bn          text not null,
  icon             text not null,
  needs_home_visit boolean not null default false,
  sort_order       integer not null default 100,
  active           boolean not null default true
);

create table if not exists public.chalega_skill_providers (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null unique references auth.users (id) on delete cascade,
  display_name   text not null check (char_length(btrim(display_name)) between 2 and 80),
  category_id    text not null references public.chalega_skill_categories (id),
  ward_id        integer references public.kmc_wards (ward_id) on delete set null,
  area           text check (area is null or char_length(area) <= 80),
  bio            text check (bio is null or char_length(bio) <= 600),
  price_from     integer check (price_from is null or price_from between 0 and 1000000),
  price_unit     text check (price_unit is null or char_length(price_unit) <= 30),
  availability   text check (availability is null or char_length(availability) <= 120),
  phone          text not null check (phone ~ '^[0-9+ ]{10,15}$'),
  status         text not null default 'pending'
                 check (status in ('pending', 'approved', 'rejected', 'suspended')),
  admin_note     text check (admin_note is null or char_length(admin_note) <= 300),
  rating_avg     numeric(3, 2) not null default 0,
  rating_count   integer not null default 0,
  jobs_done      integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists chalega_skill_providers_listing_idx
  on public.chalega_skill_providers (category_id, ward_id)
  where status = 'approved';
create index if not exists chalega_skill_providers_category_idx
  on public.chalega_skill_providers (category_id);
create index if not exists chalega_skill_providers_ward_idx
  on public.chalega_skill_providers (ward_id);

create table if not exists public.chalega_skill_requests (
  id              uuid primary key default gen_random_uuid(),
  provider_id     uuid not null references public.chalega_skill_providers (id) on delete cascade,
  customer_id     uuid not null references auth.users (id) on delete cascade,
  description     text not null check (char_length(btrim(description)) between 5 and 1000),
  preferred_at    timestamptz,
  area            text not null check (char_length(btrim(area)) between 2 and 120),
  customer_phone  text not null check (customer_phone ~ '^[0-9+ ]{10,15}$'),
  status          text not null default 'requested'
                  check (status in ('requested', 'quoted', 'accepted', 'declined', 'cancelled', 'done')),
  quote_amount    integer check (quote_amount is null or quote_amount between 0 and 1000000),
  quote_note      text check (quote_note is null or char_length(quote_note) <= 300),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  accepted_at     timestamptz,
  completed_at    timestamptz
);

create index if not exists chalega_skill_requests_provider_idx
  on public.chalega_skill_requests (provider_id, status);
create index if not exists chalega_skill_requests_customer_idx
  on public.chalega_skill_requests (customer_id, status);

create table if not exists public.chalega_skill_reviews (
  request_id   uuid primary key references public.chalega_skill_requests (id) on delete cascade,
  provider_id  uuid not null references public.chalega_skill_providers (id) on delete cascade,
  customer_id  uuid not null references auth.users (id) on delete cascade,
  rating       smallint not null check (rating between 1 and 5),
  comment      text check (comment is null or char_length(comment) <= 500),
  created_at   timestamptz not null default now()
);

create index if not exists chalega_skill_reviews_provider_idx
  on public.chalega_skill_reviews (provider_id);
create index if not exists chalega_skill_reviews_customer_idx
  on public.chalega_skill_reviews (customer_id);

create table if not exists public.chalega_skill_reports (
  id           uuid primary key default gen_random_uuid(),
  reporter_id  uuid not null references auth.users (id) on delete cascade,
  provider_id  uuid not null references public.chalega_skill_providers (id) on delete cascade,
  request_id   uuid references public.chalega_skill_requests (id) on delete set null,
  reason       text not null check (char_length(btrim(reason)) between 5 and 1000),
  status       text not null default 'open' check (status in ('open', 'resolved')),
  created_at   timestamptz not null default now(),
  resolved_at  timestamptz
);

create index if not exists chalega_skill_reports_provider_idx
  on public.chalega_skill_reports (provider_id);
create index if not exists chalega_skill_reports_reporter_idx
  on public.chalega_skill_reports (reporter_id);
create index if not exists chalega_skill_reports_request_idx
  on public.chalega_skill_reports (request_id);
create index if not exists chalega_skill_reports_open_idx
  on public.chalega_skill_reports (created_at) where status = 'open';

-- ---------------------------------------------------------------------------
-- Row level security and grants
-- ---------------------------------------------------------------------------

alter table public.chalega_skill_categories enable row level security;
alter table public.chalega_skill_providers  enable row level security;
alter table public.chalega_skill_requests   enable row level security;
alter table public.chalega_skill_reviews    enable row level security;
alter table public.chalega_skill_reports    enable row level security;

revoke all on table public.chalega_skill_categories from anon, authenticated;
revoke all on table public.chalega_skill_providers  from anon, authenticated;
revoke all on table public.chalega_skill_requests   from anon, authenticated;
revoke all on table public.chalega_skill_reviews    from anon, authenticated;
revoke all on table public.chalega_skill_reports    from anon, authenticated;

-- Categories are public reference data.
grant select on table public.chalega_skill_categories to anon, authenticated;
drop policy if exists "Anyone can read active skill categories" on public.chalega_skill_categories;
create policy "Anyone can read active skill categories"
  on public.chalega_skill_categories
  for select to anon, authenticated
  using (active);

-- ---------------------------------------------------------------------------
-- Seed categories
-- ---------------------------------------------------------------------------

insert into public.chalega_skill_categories (id, name_en, name_bn, icon, needs_home_visit, sort_order) values
  ('cook',        'Cook and chef',      'রাঁধুনি',          'restaurant',     false, 10),
  ('painter',     'Painter',            'রং মিস্ত্রি',       'color-palette',  true,  20),
  ('decorator',   'Decorator',          'ডেকোরেটর',         'sparkles',       true,  30),
  ('cobbler',     'Cobbler and shoes',  'মুচি',             'footsteps',      false, 40),
  ('ac_repair',   'AC repair',          'এসি মিস্ত্রি',        'snow',           true,  50),
  ('electrician', 'Electrician',        'ইলেকট্রিশিয়ান',     'flash',          true,  60),
  ('plumber',     'Plumber',            'প্লাম্বার',          'water',          true,  70),
  ('tailor',      'Tailor',             'দর্জি',             'cut',            false, 80),
  ('tutor',       'Tutor',              'গৃহশিক্ষক',          'school',         true,  90),
  ('beauty',      'Beauty and mehndi',  'বিউটি ও মেহেন্দি',    'flower',         true, 100)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Provider functions
-- ---------------------------------------------------------------------------

-- Create or update the caller's own provider profile. A new or rejected /
-- suspended profile goes (back) to 'pending' for admin review; an approved
-- profile stays approved when edited, unless its category changes.
create or replace function public.save_my_skill_provider(
  p_display_name text,
  p_category_id  text,
  p_ward_id      integer,
  p_area         text,
  p_bio          text,
  p_price_from   integer,
  p_price_unit   text,
  p_availability text,
  p_phone        text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_existing public.chalega_skill_providers%rowtype;
  v_id uuid;
begin
  if v_user is null then
    raise exception 'Please sign in first.';
  end if;

  if exists (select 1 from auth.users u where u.id = v_user and u.is_anonymous) then
    raise exception 'Please create an account before offering your skills. Guests cannot be listed.';
  end if;

  if not exists (select 1 from public.chalega_skill_categories c where c.id = p_category_id and c.active) then
    raise exception 'Please choose a valid skill category.';
  end if;

  select * into v_existing from public.chalega_skill_providers where user_id = v_user for update;

  if found then
    if v_existing.status = 'suspended' then
      raise exception 'Your profile is suspended. Please contact Chalega support.';
    end if;

    update public.chalega_skill_providers
       set display_name = btrim(p_display_name),
           category_id  = p_category_id,
           ward_id      = p_ward_id,
           area         = nullif(btrim(p_area), ''),
           bio          = nullif(btrim(p_bio), ''),
           price_from   = p_price_from,
           price_unit   = nullif(btrim(p_price_unit), ''),
           availability = nullif(btrim(p_availability), ''),
           phone        = btrim(p_phone),
           status       = case
                            when v_existing.status = 'approved' and v_existing.category_id = p_category_id
                              then 'approved'
                            else 'pending'
                          end,
           updated_at   = now()
     where id = v_existing.id
     returning id into v_id;
  else
    insert into public.chalega_skill_providers
      (user_id, display_name, category_id, ward_id, area, bio, price_from, price_unit, availability, phone)
    values
      (v_user, btrim(p_display_name), p_category_id, p_ward_id, nullif(btrim(p_area), ''),
       nullif(btrim(p_bio), ''), p_price_from, nullif(btrim(p_price_unit), ''),
       nullif(btrim(p_availability), ''), btrim(p_phone))
    returning id into v_id;
  end if;

  return v_id;
end;
$$;

-- The caller's own provider profile, including phone and admin note.
create or replace function public.get_my_skill_provider()
returns table (
  id uuid, display_name text, category_id text, ward_id integer, area text, bio text,
  price_from integer, price_unit text, availability text, phone text, status text,
  admin_note text, rating_avg numeric, rating_count integer, jobs_done integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.display_name, p.category_id, p.ward_id, p.area, p.bio, p.price_from,
         p.price_unit, p.availability, p.phone, p.status, p.admin_note,
         p.rating_avg, p.rating_count, p.jobs_done
    from public.chalega_skill_providers p
   where p.user_id = auth.uid();
$$;

-- Approved providers for browsing. No phone numbers. The caller's ward first.
create or replace function public.list_skill_providers(
  p_category_id text default null,
  p_ward_id     integer default null
)
returns table (
  id uuid, display_name text, category_id text, ward_id integer, area text, bio text,
  price_from integer, price_unit text, availability text,
  rating_avg numeric, rating_count integer, jobs_done integer, same_ward boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.display_name, p.category_id, p.ward_id, p.area, p.bio, p.price_from,
         p.price_unit, p.availability, p.rating_avg, p.rating_count, p.jobs_done,
         (p_ward_id is not null and p.ward_id = p_ward_id) as same_ward
    from public.chalega_skill_providers p
   where p.status = 'approved'
     and (p_category_id is null or p.category_id = p_category_id)
     and auth.uid() is not null
   order by (p_ward_id is not null and p.ward_id = p_ward_id) desc,
            p.rating_avg desc, p.jobs_done desc, p.created_at
   limit 100;
$$;

-- One approved provider's public profile (no phone), plus recent reviews count.
create or replace function public.get_skill_provider(p_provider_id uuid)
returns table (
  id uuid, display_name text, category_id text, ward_id integer, area text, bio text,
  price_from integer, price_unit text, availability text,
  rating_avg numeric, rating_count integer, jobs_done integer, is_mine boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.display_name, p.category_id, p.ward_id, p.area, p.bio, p.price_from,
         p.price_unit, p.availability, p.rating_avg, p.rating_count, p.jobs_done,
         p.user_id = auth.uid() as is_mine
    from public.chalega_skill_providers p
   where p.id = p_provider_id
     and auth.uid() is not null
     and (p.status = 'approved' or p.user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- Booking request functions
-- ---------------------------------------------------------------------------

create or replace function public.create_skill_request(
  p_provider_id    uuid,
  p_description    text,
  p_preferred_at   timestamptz,
  p_area           text,
  p_customer_phone text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_provider public.chalega_skill_providers%rowtype;
  v_id uuid;
begin
  if v_user is null then
    raise exception 'Please sign in first.';
  end if;

  if exists (select 1 from auth.users u where u.id = v_user and u.is_anonymous) then
    raise exception 'Please create an account before booking. Guests cannot send requests.';
  end if;

  select * into v_provider from public.chalega_skill_providers where id = p_provider_id;
  if not found or v_provider.status <> 'approved' then
    raise exception 'This provider is not available.';
  end if;

  if v_provider.user_id = v_user then
    raise exception 'You cannot book yourself.';
  end if;

  if exists (
    select 1 from public.chalega_skill_requests r
     where r.provider_id = p_provider_id and r.customer_id = v_user
       and r.status in ('requested', 'quoted', 'accepted')
  ) then
    raise exception 'You already have an open request with this provider.';
  end if;

  if (select count(*) from public.chalega_skill_requests r
       where r.customer_id = v_user and r.status in ('requested', 'quoted')) >= 5 then
    raise exception 'You have 5 requests waiting for a reply. Please wait or cancel one first.';
  end if;

  if p_preferred_at is not null and p_preferred_at < now() - interval '1 hour' then
    raise exception 'Please choose a date and time in the future.';
  end if;

  insert into public.chalega_skill_requests
    (provider_id, customer_id, description, preferred_at, area, customer_phone)
  values
    (p_provider_id, v_user, btrim(p_description), p_preferred_at, btrim(p_area), btrim(p_customer_phone))
  returning id into v_id;

  return v_id;
end;
$$;

-- All requests the caller is part of, as customer or as provider.
-- Contact details appear only once the request has been accepted.
create or replace function public.get_my_skill_requests()
returns table (
  id uuid, role text, status text, description text, preferred_at timestamptz,
  quote_amount integer, quote_note text, created_at timestamptz, updated_at timestamptz,
  provider_id uuid, provider_name text, category_id text,
  customer_name text, area text, customer_phone text, provider_phone text,
  has_review boolean, my_rating smallint
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id,
         case when r.customer_id = auth.uid() then 'customer' else 'provider' end as role,
         r.status, r.description, r.preferred_at, r.quote_amount, r.quote_note,
         r.created_at, r.updated_at,
         p.id, p.display_name, p.category_id,
         coalesce(nullif(btrim(pr.full_name), ''), 'Chalega member') as customer_name,
         case when r.status in ('accepted', 'done') or r.customer_id = auth.uid() then r.area end,
         case when r.status in ('accepted', 'done') and p.user_id = auth.uid() then r.customer_phone end,
         case when r.status in ('accepted', 'done') and r.customer_id = auth.uid() then p.phone end,
         rv.request_id is not null,
         rv.rating
    from public.chalega_skill_requests r
    join public.chalega_skill_providers p on p.id = r.provider_id
    left join public.profiles pr on pr.id = r.customer_id
    left join public.chalega_skill_reviews rv on rv.request_id = r.id
   where r.customer_id = auth.uid() or p.user_id = auth.uid()
   order by r.updated_at desc
   limit 200;
$$;

-- Provider: accept, decline or send a quote.
create or replace function public.respond_skill_request(
  p_request_id   uuid,
  p_action       text,
  p_quote_amount integer default null,
  p_quote_note   text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.chalega_skill_requests%rowtype;
  v_owner uuid;
begin
  select r.* into v_request from public.chalega_skill_requests r where r.id = p_request_id for update;
  if not found then
    raise exception 'Request not found.';
  end if;

  select p.user_id into v_owner from public.chalega_skill_providers p where p.id = v_request.provider_id;
  if v_owner is distinct from auth.uid() then
    raise exception 'Only the provider can respond to this request.';
  end if;

  if v_request.status not in ('requested', 'quoted') then
    raise exception 'This request can no longer be changed.';
  end if;

  if p_action = 'accept' then
    update public.chalega_skill_requests
       set status = 'accepted', accepted_at = now(), updated_at = now()
     where id = p_request_id;
    return 'accepted';
  elsif p_action = 'decline' then
    update public.chalega_skill_requests
       set status = 'declined', updated_at = now()
     where id = p_request_id;
    return 'declined';
  elsif p_action = 'quote' then
    if p_quote_amount is null or p_quote_amount < 0 then
      raise exception 'Please enter a valid quote amount.';
    end if;
    update public.chalega_skill_requests
       set status = 'quoted', quote_amount = p_quote_amount,
           quote_note = nullif(btrim(p_quote_note), ''), updated_at = now()
     where id = p_request_id;
    return 'quoted';
  end if;

  raise exception 'Unknown action.';
end;
$$;

-- Customer: accept a quote, or cancel before the job is done.
create or replace function public.customer_update_skill_request(
  p_request_id uuid,
  p_action     text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.chalega_skill_requests%rowtype;
begin
  select r.* into v_request from public.chalega_skill_requests r where r.id = p_request_id for update;
  if not found or v_request.customer_id is distinct from auth.uid() then
    raise exception 'Request not found.';
  end if;

  if p_action = 'accept_quote' then
    if v_request.status <> 'quoted' then
      raise exception 'There is no quote to accept.';
    end if;
    update public.chalega_skill_requests
       set status = 'accepted', accepted_at = now(), updated_at = now()
     where id = p_request_id;
    return 'accepted';
  elsif p_action = 'cancel' then
    if v_request.status not in ('requested', 'quoted', 'accepted') then
      raise exception 'This request can no longer be cancelled.';
    end if;
    update public.chalega_skill_requests
       set status = 'cancelled', updated_at = now()
     where id = p_request_id;
    return 'cancelled';
  end if;

  raise exception 'Unknown action.';
end;
$$;

-- Either side marks an accepted job as done.
create or replace function public.complete_skill_request(p_request_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.chalega_skill_requests%rowtype;
  v_owner uuid;
begin
  select r.* into v_request from public.chalega_skill_requests r where r.id = p_request_id for update;
  if not found then
    raise exception 'Request not found.';
  end if;

  select p.user_id into v_owner from public.chalega_skill_providers p where p.id = v_request.provider_id;
  if auth.uid() is distinct from v_request.customer_id and auth.uid() is distinct from v_owner then
    raise exception 'Request not found.';
  end if;

  if v_request.status <> 'accepted' then
    raise exception 'Only an accepted job can be marked as done.';
  end if;

  update public.chalega_skill_requests
     set status = 'done', completed_at = now(), updated_at = now()
   where id = p_request_id;

  update public.chalega_skill_providers
     set jobs_done = jobs_done + 1, updated_at = now()
   where id = v_request.provider_id;

  return 'done';
end;
$$;

-- Customer rates a completed job (once).
create or replace function public.review_skill_request(
  p_request_id uuid,
  p_rating     integer,
  p_comment    text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.chalega_skill_requests%rowtype;
begin
  select r.* into v_request from public.chalega_skill_requests r where r.id = p_request_id;
  if not found or v_request.customer_id is distinct from auth.uid() then
    raise exception 'Request not found.';
  end if;

  if v_request.status <> 'done' then
    raise exception 'You can rate a job once it is marked as done.';
  end if;

  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'Please choose a rating from 1 to 5.';
  end if;

  insert into public.chalega_skill_reviews (request_id, provider_id, customer_id, rating, comment)
  values (p_request_id, v_request.provider_id, v_request.customer_id, p_rating, nullif(btrim(p_comment), ''));

  update public.chalega_skill_providers p
     set rating_count = s.cnt,
         rating_avg   = s.avg_rating,
         updated_at   = now()
    from (
      select count(*)::integer as cnt, round(avg(rv.rating)::numeric, 2) as avg_rating
        from public.chalega_skill_reviews rv
       where rv.provider_id = v_request.provider_id
    ) s
   where p.id = v_request.provider_id;
exception
  when unique_violation then
    raise exception 'You have already rated this job.';
end;
$$;

-- Anyone signed in can report a provider; reports go to admins.
create or replace function public.report_skill_provider(
  p_provider_id uuid,
  p_request_id  uuid,
  p_reason      text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Please sign in first.';
  end if;

  if not exists (select 1 from public.chalega_skill_providers p where p.id = p_provider_id) then
    raise exception 'Provider not found.';
  end if;

  -- A report may name a booking only if it is with this provider and the
  -- reporter took part in it (as customer or as the provider).
  if p_request_id is not null and not exists (
    select 1
      from public.chalega_skill_requests r
      join public.chalega_skill_providers p on p.id = r.provider_id
     where r.id = p_request_id
       and r.provider_id = p_provider_id
       and (r.customer_id = auth.uid() or p.user_id = auth.uid())
  ) then
    raise exception 'Request not found.';
  end if;

  if (select count(*) from public.chalega_skill_reports r
       where r.reporter_id = auth.uid() and r.created_at > now() - interval '1 day') >= 5 then
    raise exception 'You have sent several reports today. Our team will review them.';
  end if;

  insert into public.chalega_skill_reports (reporter_id, provider_id, request_id, reason)
  values (auth.uid(), p_provider_id, p_request_id, btrim(p_reason));
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin functions
-- ---------------------------------------------------------------------------

create or replace function public.admin_list_skill_providers(p_status text default null)
returns table (
  id uuid, user_id uuid, display_name text, category_id text, ward_id integer, area text,
  bio text, price_from integer, price_unit text, availability text, phone text, status text,
  admin_note text, rating_avg numeric, rating_count integer, jobs_done integer,
  open_reports integer, created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required.';
  end if;

  return query
  select p.id, p.user_id, p.display_name, p.category_id, p.ward_id, p.area, p.bio,
         p.price_from, p.price_unit, p.availability, p.phone, p.status, p.admin_note,
         p.rating_avg, p.rating_count, p.jobs_done,
         (select count(*)::integer from public.chalega_skill_reports r
           where r.provider_id = p.id and r.status = 'open'),
         p.created_at
    from public.chalega_skill_providers p
   where p_status is null or p.status = p_status
   order by (p.status = 'pending') desc, p.created_at desc
   limit 300;
end;
$$;

create or replace function public.admin_set_skill_provider_status(
  p_provider_id uuid,
  p_status      text,
  p_note        text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required.';
  end if;

  if p_status not in ('pending', 'approved', 'rejected', 'suspended') then
    raise exception 'Invalid status.';
  end if;

  update public.chalega_skill_providers
     set status = p_status, admin_note = nullif(btrim(p_note), ''), updated_at = now()
   where id = p_provider_id;

  if not found then
    raise exception 'Provider not found.';
  end if;
end;
$$;

create or replace function public.admin_list_skill_reports(p_include_resolved boolean default false)
returns table (
  id uuid, provider_id uuid, provider_name text, request_id uuid, reason text,
  status text, created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required.';
  end if;

  return query
  select r.id, r.provider_id, p.display_name, r.request_id, r.reason, r.status, r.created_at
    from public.chalega_skill_reports r
    join public.chalega_skill_providers p on p.id = r.provider_id
   where p_include_resolved or r.status = 'open'
   order by r.created_at desc
   limit 300;
end;
$$;

create or replace function public.admin_resolve_skill_report(p_report_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required.';
  end if;

  update public.chalega_skill_reports
     set status = 'resolved', resolved_at = now()
   where id = p_report_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function permissions: signed-in users only
-- ---------------------------------------------------------------------------

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.save_my_skill_provider(text, text, integer, text, text, integer, text, text, text)',
    'public.get_my_skill_provider()',
    'public.list_skill_providers(text, integer)',
    'public.get_skill_provider(uuid)',
    'public.create_skill_request(uuid, text, timestamptz, text, text)',
    'public.get_my_skill_requests()',
    'public.respond_skill_request(uuid, text, integer, text)',
    'public.customer_update_skill_request(uuid, text)',
    'public.complete_skill_request(uuid)',
    'public.review_skill_request(uuid, integer, text)',
    'public.report_skill_provider(uuid, uuid, text)',
    'public.admin_list_skill_providers(text)',
    'public.admin_set_skill_provider_status(uuid, text, text)',
    'public.admin_list_skill_reports(boolean)',
    'public.admin_resolve_skill_report(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$$;

commit;
