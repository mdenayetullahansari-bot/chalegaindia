-- Community health events (Milestone 7).
--
-- Free local events that admins publish: health camps, group walks, yoga,
-- blood donation drives and health talks. People tap "I'm going" so
-- organisers know roughly how many to expect. NOT YET APPLIED: the app keeps
-- it hidden until FEATURES.communityEvents is switched on
-- (src/lib/features.ts).
--
-- What people can see: the event details and how many are going. Never who
-- is going, not even admins (they see the count only).
--
-- Rules
-- - Only free events: there is no price and no payment.
-- - People can say they're going until the event starts, and not past its
--   capacity (checked under a row lock, so two people can't both take the
--   last place).
-- - The list shows events that haven't ended, up to 90 days ahead. A
--   cancelled event stays in the list only for people who said they were
--   going, so they find out.
-- - Guests (anonymous users) can look but cannot say they're going.
--
-- Security model (same as 20261204100000 and 20261204120000)
-- - RLS on, all table privileges revoked from anon and authenticated, no
--   policies: clients cannot read or write these tables directly.
-- - Every action is a SECURITY DEFINER function with search_path = ''.
--   SECURITY DEFINER is needed to count other people's "going" rows
--   without exposing them. Admin functions check public.is_chalega_admin().

begin;

-- ===========================================================================
-- Tables
-- ===========================================================================

create table if not exists public.chalega_events (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(btrim(title)) between 3 and 80),
  description  text not null default '' check (char_length(description) <= 600),
  category     text not null check (category in ('health_camp', 'group_walk', 'yoga', 'blood_donation', 'talk', 'other')),
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  venue        text not null check (char_length(btrim(venue)) between 3 and 120),
  address      text not null default '' check (char_length(address) <= 200),
  ward_id      integer check (ward_id is null or ward_id between 1 and 200),
  organiser    text not null check (char_length(btrim(organiser)) between 2 and 80),
  capacity     integer check (capacity is null or capacity between 1 and 10000),
  status       text not null default 'published' check (status in ('published', 'cancelled')),
  cancel_note  text check (cancel_note is null or char_length(cancel_note) <= 200),
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint chalega_events_times check (ends_at > starts_at and ends_at <= starts_at + interval '24 hours')
);

create index if not exists chalega_events_starts_idx on public.chalega_events (starts_at);

create table if not exists public.chalega_event_rsvps (
  event_id    uuid not null references public.chalega_events (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index if not exists chalega_event_rsvps_user_idx on public.chalega_event_rsvps (user_id);

alter table public.chalega_events       enable row level security;
alter table public.chalega_event_rsvps  enable row level security;

revoke all on table public.chalega_events      from public, anon, authenticated;
revoke all on table public.chalega_event_rsvps from public, anon, authenticated;

-- ===========================================================================
-- Client functions
-- ===========================================================================

-- Upcoming events (not ended, starting within 90 days), soonest first.
create or replace function public.events_list()
returns table (
  event_id uuid, title text, description text, category text,
  starts_at timestamptz, ends_at timestamptz, venue text, address text,
  ward_id integer, organiser text, capacity integer, status text, cancel_note text,
  going integer, i_am_going boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.title, e.description, e.category,
         e.starts_at, e.ends_at, e.venue, e.address,
         e.ward_id, e.organiser, e.capacity, e.status, e.cancel_note,
         (select count(*)::integer from public.chalega_event_rsvps r where r.event_id = e.id),
         exists (select 1 from public.chalega_event_rsvps r where r.event_id = e.id and r.user_id = auth.uid())
    from public.chalega_events e
   where auth.uid() is not null
     and e.ends_at > now()
     and e.starts_at < now() + interval '90 days'
     and (e.status = 'published'
          or exists (select 1 from public.chalega_event_rsvps r where r.event_id = e.id and r.user_id = auth.uid()))
   order by e.starts_at, e.title;
$$;

-- Say you're going. Returns {"ok": true} or {"ok": false, "message": ...}.
create or replace function public.event_rsvp(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.chalega_events%rowtype;
begin
  if not public.chalega_is_registered_user() then
    raise exception 'Please create an account to say you’re going.';
  end if;

  -- Lock the event so two people can't both take the last place.
  select * into v_event from public.chalega_events e where e.id = p_event_id for update;
  if v_event.id is null or v_event.status <> 'published' then
    return jsonb_build_object('ok', false, 'message', 'This event is not happening.');
  end if;
  if exists (select 1 from public.chalega_event_rsvps r where r.event_id = p_event_id and r.user_id = auth.uid()) then
    return jsonb_build_object('ok', true);
  end if;
  if v_event.starts_at <= now() then
    return jsonb_build_object('ok', false, 'message', 'This event has already started.');
  end if;
  if v_event.capacity is not null
     and (select count(*) from public.chalega_event_rsvps r where r.event_id = p_event_id) >= v_event.capacity then
    return jsonb_build_object('ok', false, 'message', 'This event is full.');
  end if;

  insert into public.chalega_event_rsvps (event_id, user_id) values (p_event_id, auth.uid());
  return jsonb_build_object('ok', true);
end;
$$;

-- Not going any more. Fine to call when not going.
create or replace function public.event_cancel_rsvp(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Please sign in.';
  end if;
  delete from public.chalega_event_rsvps r where r.event_id = p_event_id and r.user_id = auth.uid();
end;
$$;

-- ===========================================================================
-- Admin functions
-- ===========================================================================

-- Every event from the last 30 days onwards, with the number going.
create or replace function public.admin_list_events()
returns table (
  event_id uuid, title text, description text, category text,
  starts_at timestamptz, ends_at timestamptz, venue text, address text,
  ward_id integer, organiser text, capacity integer, status text, cancel_note text,
  going integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required';
  end if;
  return query
  select e.id, e.title, e.description, e.category,
         e.starts_at, e.ends_at, e.venue, e.address,
         e.ward_id, e.organiser, e.capacity, e.status, e.cancel_note,
         (select count(*)::integer from public.chalega_event_rsvps r where r.event_id = e.id)
    from public.chalega_events e
   where e.ends_at > now() - interval '30 days'
   order by e.starts_at desc;
end;
$$;

-- Create (p_event_id null) or edit an event. Returns its id.
create or replace function public.admin_save_event(
  p_event_id uuid,
  p_title text, p_description text, p_category text,
  p_starts_at timestamptz, p_ends_at timestamptz,
  p_venue text, p_address text, p_ward_id integer,
  p_organiser text, p_capacity integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_going integer;
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 3 and 80 then
    raise exception 'Give the event a title of 3 to 80 characters.';
  end if;
  if p_category is null or p_category not in ('health_camp', 'group_walk', 'yoga', 'blood_donation', 'talk', 'other') then
    raise exception 'Choose a type of event.';
  end if;
  if p_capacity is not null and p_capacity not between 1 and 10000 then
    raise exception 'Capacity must be between 1 and 10,000, or empty for no limit.';
  end if;
  if p_ward_id is not null and p_ward_id not between 1 and 200 then
    raise exception 'Enter a ward number from 1 to 200, or leave it empty.';
  end if;
  if char_length(btrim(coalesce(p_venue, ''))) not between 3 and 120 then
    raise exception 'Enter where it happens (3 to 120 characters).';
  end if;
  if char_length(btrim(coalesce(p_organiser, ''))) not between 2 and 80 then
    raise exception 'Enter who is organising it.';
  end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'The end time must be after the start time.';
  end if;
  if p_ends_at > p_starts_at + interval '24 hours' then
    raise exception 'An event can last at most 24 hours.';
  end if;

  if p_event_id is null then
    if p_starts_at <= now() then
      raise exception 'The start time must be in the future.';
    end if;
    insert into public.chalega_events
      (title, description, category, starts_at, ends_at, venue, address, ward_id, organiser, capacity, created_by)
    values
      (btrim(p_title), btrim(coalesce(p_description, '')), p_category, p_starts_at, p_ends_at,
       btrim(p_venue), btrim(coalesce(p_address, '')), p_ward_id, btrim(p_organiser), p_capacity, auth.uid())
    returning id into v_id;
    return v_id;
  end if;

  select count(*)::integer into v_going from public.chalega_event_rsvps r where r.event_id = p_event_id;
  if p_capacity is not null and p_capacity < v_going then
    raise exception '% people are already going, so the capacity can’t be lower than that.', v_going;
  end if;

  update public.chalega_events
     set title = btrim(p_title), description = btrim(coalesce(p_description, '')), category = p_category,
         starts_at = p_starts_at, ends_at = p_ends_at, venue = btrim(p_venue),
         address = btrim(coalesce(p_address, '')), ward_id = p_ward_id,
         organiser = btrim(p_organiser), capacity = p_capacity, updated_at = now()
   where id = p_event_id
  returning id into v_id;
  if v_id is null then
    raise exception 'Event not found';
  end if;
  return v_id;
end;
$$;

-- Cancel an event. People who said they're going still see it, marked
-- cancelled, with the note.
create or replace function public.admin_cancel_event(p_event_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required';
  end if;
  update public.chalega_events
     set status = 'cancelled',
         cancel_note = nullif(left(btrim(coalesce(p_note, '')), 200), ''),
         updated_at = now()
   where id = p_event_id;
  if not found then
    raise exception 'Event not found';
  end if;
end;
$$;

-- ===========================================================================
-- Function permissions: signed-in users only (admin functions check admin)
-- ===========================================================================

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.events_list()',
    'public.event_rsvp(uuid)',
    'public.event_cancel_rsvp(uuid)',
    'public.admin_list_events()',
    'public.admin_save_event(uuid, text, text, text, timestamptz, timestamptz, text, text, integer, text, integer)',
    'public.admin_cancel_event(uuid, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$$;

commit;

-- Make the new functions visible to the app's API straight away.
notify pgrst, 'reload schema';
