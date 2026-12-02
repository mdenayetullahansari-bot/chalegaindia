-- Community features v1: bazaar price board, elder check-in, walk groups.
--
-- Applied to the live project on 2 Dec 2026 (SQL editor, recorded in
-- migration history). The app keeps these features hidden until
-- bazaarPrices, elderCheckIn and walkGroups are switched on
-- (src/lib/features.ts).
--
-- Security model (same as Ward Skills)
-- - RLS on every table; clients may only read seeded reference lists
--   (markets, items). Everything else goes through SECURITY DEFINER
--   functions that check auth.uid().
-- - Guests (anonymous users) can read prices and groups but cannot submit
--   prices, create groups, or set up elder check-ins.
-- - "Today" means today in Kolkata (Asia/Kolkata), not UTC.

begin;

-- ===========================================================================
-- 1. Bazaar price board
-- ===========================================================================

create table if not exists public.chalega_bazaar_markets (
  id         text primary key,
  name       text not null,
  area       text,
  sort_order integer not null default 100,
  active     boolean not null default true
);

create table if not exists public.chalega_bazaar_items (
  id         text primary key,
  name_en    text not null,
  name_bn    text not null,
  unit       text not null,
  emoji      text not null default '🛒',
  min_price  numeric(8, 2) not null check (min_price > 0),
  max_price  numeric(8, 2) not null check (max_price > min_price),
  sort_order integer not null default 100,
  active     boolean not null default true
);

create table if not exists public.chalega_bazaar_price_reports (
  id          uuid primary key default gen_random_uuid(),
  market_id   text not null references public.chalega_bazaar_markets (id),
  item_id     text not null references public.chalega_bazaar_items (id),
  user_id     uuid not null references auth.users (id) on delete cascade,
  price       numeric(8, 2) not null check (price > 0),
  report_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  created_at  timestamptz not null default now(),
  unique (market_id, item_id, user_id, report_date)
);

create index if not exists chalega_bazaar_price_reports_lookup_idx
  on public.chalega_bazaar_price_reports (market_id, report_date, item_id);
create index if not exists chalega_bazaar_price_reports_item_idx
  on public.chalega_bazaar_price_reports (item_id);
create index if not exists chalega_bazaar_price_reports_user_idx
  on public.chalega_bazaar_price_reports (user_id, report_date);

insert into public.chalega_bazaar_markets (id, name, area, sort_order) values
  ('gariahat',    'Gariahat Market',    'Gariahat',     10),
  ('lake',        'Lake Market',        'Kalighat',     20),
  ('maniktala',   'Maniktala Bazar',    'Maniktala',    30),
  ('koley',       'Koley Market',       'Sealdah',      40),
  ('jadubabu',    'Jadubabu Bazar',     'Bhowanipore',  50),
  ('new_market',  'New Market',         'Esplanade',    60),
  ('entally',     'Entally Market',     'Entally',      70)
on conflict (id) do nothing;

-- Sanity bounds stop obvious typos (₹5,000 for a kilo of potatoes).
insert into public.chalega_bazaar_items (id, name_en, name_bn, unit, emoji, min_price, max_price, sort_order) values
  ('rui',      'Rui',          'রুই',        'per kg',    '🐟', 80,  800,  10),
  ('katla',    'Katla',        'কাতলা',      'per kg',    '🐟', 100, 900,  20),
  ('ilish',    'Ilish',        'ইলিশ',       'per kg',    '🐟', 300, 4000, 30),
  ('prawn',    'Prawn',        'চিংড়ি',      'per kg',    '🦐', 200, 2500, 40),
  ('chicken',  'Chicken',      'মুরগি',       'per kg',    '🍗', 100, 600,  50),
  ('eggs',     'Eggs',         'ডিম',        'per dozen', '🥚', 40,  250,  60),
  ('potato',   'Potato',       'আলু',        'per kg',    '🥔', 8,   120,  70),
  ('onion',    'Onion',        'পেঁয়াজ',     'per kg',    '🧅', 10,  200,  80),
  ('tomato',   'Tomato',       'টমেটো',      'per kg',    '🍅', 8,   200,  90),
  ('brinjal',  'Brinjal',      'বেগুন',       'per kg',    '🍆', 10,  200,  100),
  ('potol',    'Potol',        'পটল',        'per kg',    '🥒', 10,  250,  110),
  ('spinach',  'Spinach',      'পালং শাক',   'per bunch', '🥬', 5,   100,  120),
  ('rice',     'Rice (common)','চাল',        'per kg',    '🍚', 25,  200,  130),
  ('mustard_oil', 'Mustard oil', 'সর্ষের তেল', 'per litre', '🫙', 80,  400,  140)
on conflict (id) do nothing;

-- ===========================================================================
-- 2. Elder check-in ("Bhalo Achhen?")
-- ===========================================================================

create table if not exists public.chalega_elder_settings (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  invite_code    text not null unique,
  check_by_hour  smallint not null default 11 check (check_by_hour between 6 and 20),
  enabled        boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.chalega_elder_checkins (
  user_id       uuid not null references auth.users (id) on delete cascade,
  checkin_date  date not null,
  checked_in_at timestamptz not null default now(),
  primary key (user_id, checkin_date)
);

create table if not exists public.chalega_elder_contacts (
  elder_id    uuid not null references auth.users (id) on delete cascade,
  contact_id  uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (elder_id, contact_id),
  check (elder_id <> contact_id)
);

create index if not exists chalega_elder_contacts_contact_idx
  on public.chalega_elder_contacts (contact_id);

-- Every attempt to follow someone with a code, so wrong guesses can be
-- limited. Without this, anyone could try codes until one matched and then
-- see a stranger's name and daily check-in times.
create table if not exists public.chalega_elder_link_attempts (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references auth.users (id) on delete cascade,
  succeeded     boolean not null,
  attempted_at  timestamptz not null default now()
);

create index if not exists chalega_elder_link_attempts_user_idx
  on public.chalega_elder_link_attempts (user_id, attempted_at);

-- ===========================================================================
-- 3. Walk groups
-- ===========================================================================

create table if not exists public.chalega_walk_groups (
  id              uuid primary key default gen_random_uuid(),
  created_by      uuid not null references auth.users (id) on delete cascade,
  name            text not null check (char_length(btrim(name)) between 3 and 60),
  meeting_point   text not null check (char_length(btrim(meeting_point)) between 3 and 120),
  ward_id         integer references public.kmc_wards (ward_id) on delete set null,
  days            text not null check (char_length(days) between 3 and 60),
  start_time      time not null,
  women_only      boolean not null default false,
  description     text check (description is null or char_length(description) <= 400),
  status          text not null default 'pending'
                  check (status in ('pending', 'approved', 'rejected', 'archived')),
  admin_note      text check (admin_note is null or char_length(admin_note) <= 300),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists chalega_walk_groups_listing_idx
  on public.chalega_walk_groups (ward_id) where status = 'approved';
create index if not exists chalega_walk_groups_creator_idx
  on public.chalega_walk_groups (created_by);

create table if not exists public.chalega_walk_group_members (
  group_id   uuid not null references public.chalega_walk_groups (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  joined_at  timestamptz not null default now(),
  primary key (group_id, user_id)
);

create index if not exists chalega_walk_group_members_user_idx
  on public.chalega_walk_group_members (user_id);

-- ===========================================================================
-- Row level security and grants
-- ===========================================================================

alter table public.chalega_bazaar_markets        enable row level security;
alter table public.chalega_bazaar_items          enable row level security;
alter table public.chalega_bazaar_price_reports  enable row level security;
alter table public.chalega_elder_settings        enable row level security;
alter table public.chalega_elder_checkins        enable row level security;
alter table public.chalega_elder_contacts        enable row level security;
alter table public.chalega_elder_link_attempts   enable row level security;
alter table public.chalega_walk_groups          enable row level security;
alter table public.chalega_walk_group_members    enable row level security;

revoke all on table public.chalega_bazaar_markets       from anon, authenticated;
revoke all on table public.chalega_bazaar_items         from anon, authenticated;
revoke all on table public.chalega_bazaar_price_reports from anon, authenticated;
revoke all on table public.chalega_elder_settings       from anon, authenticated;
revoke all on table public.chalega_elder_checkins       from anon, authenticated;
revoke all on table public.chalega_elder_contacts       from anon, authenticated;
revoke all on table public.chalega_elder_link_attempts  from anon, authenticated;
revoke all on table public.chalega_walk_groups          from anon, authenticated;
revoke all on table public.chalega_walk_group_members   from anon, authenticated;

grant select on table public.chalega_bazaar_markets to authenticated;
grant select on table public.chalega_bazaar_items   to authenticated;

drop policy if exists "Signed-in users read active markets" on public.chalega_bazaar_markets;
create policy "Signed-in users read active markets"
  on public.chalega_bazaar_markets for select to authenticated using (active);

drop policy if exists "Signed-in users read active bazaar items" on public.chalega_bazaar_items;
create policy "Signed-in users read active bazaar items"
  on public.chalega_bazaar_items for select to authenticated using (active);

-- ===========================================================================
-- Helper: is the caller a real (non-guest) account?
-- ===========================================================================

create or replace function public.chalega_is_registered_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.users u
     where u.id = auth.uid() and coalesce(u.is_anonymous, false) = false
  );
$$;

-- ===========================================================================
-- Bazaar functions
-- ===========================================================================

create or replace function public.submit_bazaar_price(
  p_market_id text,
  p_item_id   text,
  p_price     numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.chalega_bazaar_items%rowtype;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not public.chalega_is_registered_user() then
    raise exception 'Please create an account to share prices.';
  end if;

  if not exists (select 1 from public.chalega_bazaar_markets m where m.id = p_market_id and m.active) then
    raise exception 'Unknown market.';
  end if;

  select * into v_item from public.chalega_bazaar_items i where i.id = p_item_id and i.active;
  if not found then
    raise exception 'Unknown item.';
  end if;

  if p_price is null or p_price < v_item.min_price or p_price > v_item.max_price then
    raise exception 'That price looks unusual for % (expected ₹% to ₹%). Please check it.',
      v_item.name_en, v_item.min_price, v_item.max_price;
  end if;

  if (select count(*) from public.chalega_bazaar_price_reports r
       where r.user_id = auth.uid() and r.report_date = v_today) >= 40 then
    raise exception 'Thank you! You have shared the maximum number of prices for today.';
  end if;

  insert into public.chalega_bazaar_price_reports (market_id, item_id, user_id, price, report_date)
  values (p_market_id, p_item_id, auth.uid(), round(p_price, 2), v_today)
  on conflict (market_id, item_id, user_id, report_date)
  do update set price = excluded.price, created_at = now();
end;
$$;

-- Today's typical (median) price per item at a market, with yesterday's for
-- comparison. Individual reporters are never exposed.
create or replace function public.get_bazaar_prices(p_market_id text)
returns table (
  item_id text, name_en text, name_bn text, unit text, emoji text,
  today_price numeric, today_reports integer, yesterday_price numeric, my_price numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with days as (
    select (now() at time zone 'Asia/Kolkata')::date as today,
           ((now() at time zone 'Asia/Kolkata')::date - 1) as yesterday
  )
  select i.id, i.name_en, i.name_bn, i.unit, i.emoji,
         (select round(percentile_cont(0.5) within group (order by r.price)::numeric, 0)
            from public.chalega_bazaar_price_reports r, days d
           where r.market_id = p_market_id and r.item_id = i.id and r.report_date = d.today),
         (select count(*)::integer
            from public.chalega_bazaar_price_reports r, days d
           where r.market_id = p_market_id and r.item_id = i.id and r.report_date = d.today),
         (select round(percentile_cont(0.5) within group (order by r.price)::numeric, 0)
            from public.chalega_bazaar_price_reports r, days d
           where r.market_id = p_market_id and r.item_id = i.id and r.report_date = d.yesterday),
         (select r.price
            from public.chalega_bazaar_price_reports r, days d
           where r.market_id = p_market_id and r.item_id = i.id and r.report_date = d.today
             and r.user_id = auth.uid())
    from public.chalega_bazaar_items i
   where i.active and auth.uid() is not null
   order by i.sort_order;
$$;

-- ===========================================================================
-- Elder check-in functions
-- ===========================================================================

-- Internal: a new, unused family code. 8 characters from 32 easy-to-read
-- symbols (no 0/O or 1/I), about a trillion possible codes, from a secure
-- random source.
create or replace function public.chalega_new_elder_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  loop
    select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', get_byte(b.bytes, i) % 32 + 1, 1), '' order by i)
      into v_code
      from (select extensions.gen_random_bytes(8) as bytes) b, generate_series(0, 7) i;
    exit when not exists (select 1 from public.chalega_elder_settings s where s.invite_code = v_code);
  end loop;
  return v_code;
end;
$$;

revoke all on function public.chalega_new_elder_code() from public, anon, authenticated;

-- Turn on daily check-ins for the caller; returns the code to share with family.
create or replace function public.elder_enable(p_check_by_hour integer default 11)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  if not public.chalega_is_registered_user() then
    raise exception 'Please create an account to use daily check-ins.';
  end if;

  if p_check_by_hour is null or p_check_by_hour < 6 or p_check_by_hour > 20 then
    raise exception 'Choose a check-in time between 6 am and 8 pm.';
  end if;

  select s.invite_code into v_code from public.chalega_elder_settings s where s.user_id = auth.uid();

  if v_code is null then
    v_code := public.chalega_new_elder_code();

    insert into public.chalega_elder_settings (user_id, invite_code, check_by_hour)
    values (auth.uid(), v_code, p_check_by_hour);
  else
    update public.chalega_elder_settings
       set enabled = true, check_by_hour = p_check_by_hour, updated_at = now()
     where user_id = auth.uid();
  end if;

  return v_code;
end;
$$;

create or replace function public.elder_disable()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.chalega_elder_settings
     set enabled = false, updated_at = now()
   where user_id = auth.uid();
$$;

create or replace function public.elder_check_in()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_at timestamptz;
begin
  if not exists (select 1 from public.chalega_elder_settings s where s.user_id = auth.uid() and s.enabled) then
    raise exception 'Turn on daily check-ins first.';
  end if;

  insert into public.chalega_elder_checkins (user_id, checkin_date)
  values (auth.uid(), (now() at time zone 'Asia/Kolkata')::date)
  on conflict (user_id, checkin_date) do update set checked_in_at = now()
  returning checked_in_at into v_at;

  return v_at;
end;
$$;

-- The caller's own check-in settings, today's status and who can see it.
create or replace function public.elder_get_my_status()
returns table (
  enabled boolean, invite_code text, check_by_hour smallint,
  checked_in_today boolean, last_checkin_at timestamptz, contact_names text[],
  contacts jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.enabled, s.invite_code, s.check_by_hour,
         exists (select 1 from public.chalega_elder_checkins c
                  where c.user_id = s.user_id
                    and c.checkin_date = (now() at time zone 'Asia/Kolkata')::date),
         (select max(c.checked_in_at) from public.chalega_elder_checkins c where c.user_id = s.user_id),
         coalesce((select array_agg(coalesce(nullif(btrim(p.full_name), ''), 'Family member') order by k.created_at)
                     from public.chalega_elder_contacts k
                     left join public.profiles p on p.id = k.contact_id
                    where k.elder_id = s.user_id), array[]::text[]),
         -- Each follower with their id, so the elder can remove one person.
         coalesce((select jsonb_agg(jsonb_build_object(
                             'id', k.contact_id,
                             'name', coalesce(nullif(btrim(p.full_name), ''), 'Family member'),
                             'since', k.created_at) order by k.created_at)
                     from public.chalega_elder_contacts k
                     left join public.profiles p on p.id = k.contact_id
                    where k.elder_id = s.user_id), '[]'::jsonb)
    from public.chalega_elder_settings s
   where s.user_id = auth.uid();
$$;

-- A family member links to an elder using the elder's code.
--
-- Returns {"ok": true, "name": ...} or {"ok": false, "message": ...}. A wrong
-- code returns ok = false instead of raising an error, because an error
-- would roll back the attempt record and the limit below would never apply.
-- At most 5 wrong codes per account in 24 hours.
create or replace function public.elder_link_with_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_elder uuid;
  v_name text;
begin
  if not public.chalega_is_registered_user() then
    raise exception 'Please create an account to follow a family member.';
  end if;

  -- Serialise attempts per account so parallel requests can't skip the limit.
  perform pg_advisory_xact_lock(hashtext('chalega_elder_link:' || auth.uid()::text));

  if (select count(*) from public.chalega_elder_link_attempts a
       where a.user_id = auth.uid() and not a.succeeded
         and a.attempted_at > now() - interval '24 hours') >= 5 then
    return jsonb_build_object('ok', false,
      'message', 'Too many wrong codes. Please check the code with your family member and try again tomorrow.');
  end if;

  select s.user_id into v_elder
    from public.chalega_elder_settings s
   where s.invite_code = upper(btrim(coalesce(p_code, ''))) and s.enabled;

  if v_elder is null then
    insert into public.chalega_elder_link_attempts (user_id, succeeded) values (auth.uid(), false);
    return jsonb_build_object('ok', false,
      'message', 'That code was not found. Please check it with your family member.');
  end if;

  if v_elder = auth.uid() then
    raise exception 'That is your own code.';
  end if;

  if (select count(*) from public.chalega_elder_contacts k where k.elder_id = v_elder) >= 10 then
    raise exception 'This person already has the maximum number of family contacts.';
  end if;

  insert into public.chalega_elder_link_attempts (user_id, succeeded) values (auth.uid(), true);

  insert into public.chalega_elder_contacts (elder_id, contact_id)
  values (v_elder, auth.uid())
  on conflict do nothing;

  select coalesce(nullif(btrim(p.full_name), ''), 'your family member') into v_name
    from public.profiles p where p.id = v_elder;

  return jsonb_build_object('ok', true, 'name', coalesce(v_name, 'your family member'));
end;
$$;

-- People the caller follows, with today's status. "overdue" is true when
-- they have not checked in today and their check-by hour has passed.
create or replace function public.elder_list_followed()
returns table (
  elder_id uuid, name text, checked_in_today boolean, last_checkin_at timestamptz,
  check_by_hour smallint, overdue boolean, enabled boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select k.elder_id,
         coalesce(nullif(btrim(p.full_name), ''), 'Family member'),
         exists (select 1 from public.chalega_elder_checkins c
                  where c.user_id = k.elder_id
                    and c.checkin_date = (now() at time zone 'Asia/Kolkata')::date),
         (select max(c.checked_in_at) from public.chalega_elder_checkins c where c.user_id = k.elder_id),
         s.check_by_hour,
         s.enabled
           and not exists (select 1 from public.chalega_elder_checkins c
                            where c.user_id = k.elder_id
                              and c.checkin_date = (now() at time zone 'Asia/Kolkata')::date)
           and extract(hour from (now() at time zone 'Asia/Kolkata')) >= s.check_by_hour,
         s.enabled
    from public.chalega_elder_contacts k
    join public.chalega_elder_settings s on s.user_id = k.elder_id
    left join public.profiles p on p.id = k.elder_id
   where k.contact_id = auth.uid()
   order by 2;
$$;

-- Either side can end the link: a contact unfollows, or the elder removes everyone.
create or replace function public.elder_unfollow(p_elder_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.chalega_elder_contacts
   where elder_id = p_elder_id and contact_id = auth.uid();
$$;

-- Removes every follower and issues a new code, so the old code (which may
-- have been shared too widely) stops working.
create or replace function public.elder_remove_all_contacts()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.chalega_elder_contacts where elder_id = auth.uid();
  update public.chalega_elder_settings
     set invite_code = public.chalega_new_elder_code(), updated_at = now()
   where user_id = auth.uid();
$$;

-- The elder removes one follower (for example, someone they don't know).
create or replace function public.elder_remove_contact(p_contact_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.chalega_elder_contacts
   where elder_id = auth.uid() and contact_id = p_contact_id;
$$;

-- ===========================================================================
-- Walk group functions
-- ===========================================================================

create or replace function public.list_walk_groups(p_ward_id integer default null)
returns table (
  id uuid, name text, meeting_point text, ward_id integer, days text, start_time time,
  women_only boolean, description text, member_count integer, is_member boolean,
  same_ward boolean, status text, is_mine boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.name, g.meeting_point, g.ward_id, g.days, g.start_time, g.women_only, g.description,
         (select count(*)::integer from public.chalega_walk_group_members m where m.group_id = g.id),
         exists (select 1 from public.chalega_walk_group_members m where m.group_id = g.id and m.user_id = auth.uid()),
         (p_ward_id is not null and g.ward_id = p_ward_id),
         g.status,
         g.created_by = auth.uid()
    from public.chalega_walk_groups g
   where auth.uid() is not null
     and (g.status = 'approved' or g.created_by = auth.uid())
   order by (g.created_by = auth.uid() and g.status <> 'approved') desc,
            (p_ward_id is not null and g.ward_id = p_ward_id) desc,
            g.start_time
   limit 100;
$$;

create or replace function public.create_walk_group(
  p_name          text,
  p_meeting_point text,
  p_ward_id       integer,
  p_days          text,
  p_start_time    time,
  p_women_only    boolean,
  p_description   text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_gender text;
begin
  if not public.chalega_is_registered_user() then
    raise exception 'Please create an account to start a walk group.';
  end if;

  if (select count(*) from public.chalega_walk_groups g
       where g.created_by = auth.uid() and g.status in ('pending', 'approved')) >= 3 then
    raise exception 'You can run up to 3 walk groups.';
  end if;

  if p_women_only then
    select p.gender into v_gender from public.profiles p where p.id = auth.uid();
    if v_gender is distinct from 'women' then
      raise exception 'Only women can start a women-only group. Set your gender in Profile settings.';
    end if;
  end if;

  insert into public.chalega_walk_groups
    (created_by, name, meeting_point, ward_id, days, start_time, women_only, description)
  values
    (auth.uid(), btrim(p_name), btrim(p_meeting_point), p_ward_id, btrim(p_days), p_start_time,
     coalesce(p_women_only, false), nullif(btrim(p_description), ''))
  returning id into v_id;

  -- The creator is the first member.
  insert into public.chalega_walk_group_members (group_id, user_id) values (v_id, auth.uid());

  return v_id;
end;
$$;

create or replace function public.join_walk_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.chalega_walk_groups%rowtype;
  v_gender text;
begin
  if not public.chalega_is_registered_user() then
    raise exception 'Please create an account to join a walk group.';
  end if;

  select * into v_group from public.chalega_walk_groups g where g.id = p_group_id;
  if not found or v_group.status <> 'approved' then
    raise exception 'This group is not open.';
  end if;

  if v_group.women_only then
    select p.gender into v_gender from public.profiles p where p.id = auth.uid();
    if v_gender is distinct from 'women' then
      raise exception 'This is a women-only group. If you are a woman, set your gender in Profile settings first.';
    end if;
  end if;

  if (select count(*) from public.chalega_walk_group_members m where m.group_id = p_group_id) >= 50 then
    raise exception 'This group is full.';
  end if;

  insert into public.chalega_walk_group_members (group_id, user_id)
  values (p_group_id, auth.uid())
  on conflict do nothing;
end;
$$;

create or replace function public.leave_walk_group(p_group_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.chalega_walk_group_members
   where group_id = p_group_id and user_id = auth.uid();
$$;

create or replace function public.admin_list_walk_groups(p_status text default 'pending')
returns table (
  id uuid, name text, meeting_point text, ward_id integer, days text, start_time time,
  women_only boolean, description text, status text, admin_note text,
  creator_name text, member_count integer, created_at timestamptz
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
  select g.id, g.name, g.meeting_point, g.ward_id, g.days, g.start_time, g.women_only,
         g.description, g.status, g.admin_note,
         coalesce(nullif(btrim(p.full_name), ''), 'Chalega member'),
         (select count(*)::integer from public.chalega_walk_group_members m where m.group_id = g.id),
         g.created_at
    from public.chalega_walk_groups g
    left join public.profiles p on p.id = g.created_by
   where p_status is null or g.status = p_status
   order by g.created_at desc
   limit 300;
end;
$$;

create or replace function public.admin_set_walk_group_status(
  p_group_id uuid,
  p_status   text,
  p_note     text default null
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

  if p_status not in ('pending', 'approved', 'rejected', 'archived') then
    raise exception 'Invalid status.';
  end if;

  update public.chalega_walk_groups
     set status = p_status, admin_note = nullif(btrim(p_note), ''), updated_at = now()
   where id = p_group_id;

  if not found then
    raise exception 'Group not found.';
  end if;
end;
$$;

-- ===========================================================================
-- Function permissions: signed-in users only
-- ===========================================================================

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.chalega_is_registered_user()',
    'public.submit_bazaar_price(text, text, numeric)',
    'public.get_bazaar_prices(text)',
    'public.elder_enable(integer)',
    'public.elder_disable()',
    'public.elder_check_in()',
    'public.elder_get_my_status()',
    'public.elder_link_with_code(text)',
    'public.elder_list_followed()',
    'public.elder_unfollow(uuid)',
    'public.elder_remove_all_contacts()',
    'public.elder_remove_contact(uuid)',
    'public.list_walk_groups(integer)',
    'public.create_walk_group(text, text, integer, text, time, boolean, text)',
    'public.join_walk_group(uuid)',
    'public.leave_walk_group(uuid)',
    'public.admin_list_walk_groups(text)',
    'public.admin_set_walk_group_status(uuid, text, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$$;

commit;
