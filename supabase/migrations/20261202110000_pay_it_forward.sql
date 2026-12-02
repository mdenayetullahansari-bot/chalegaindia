-- Pay It Forward v1: donations fund essentials baskets for verified
-- neighbours in need (BPL card holders, people with disabilities, widows,
-- orphanages), with a public ledger of money in and baskets delivered.
--
-- Applied to the live project on 2 Dec 2026 (SQL editor, recorded in
-- migration history). The app keeps this hidden until
-- FEATURES.payItForward is switched on (src/lib/features.ts).
--
-- Design
-- - Baskets, not cash: donations fund essentials baskets delivered by
--   Chalega's delivery partners. No cash goes to individuals.
-- - Dignity: beneficiaries are never exposed. Public functions return only
--   totals and anonymous delivery rows (ward, category, basket, value, date).
-- - Verified, not self-declared: only admins register beneficiaries, after
--   checking a document. Only the document type and last 4 characters are
--   stored; the full ration card number is kept only as a one-way SHA-256
--   fingerprint (to stop the same household being registered twice).
-- - "Given out" counts only deliveries confirmed with the beneficiary's
--   4-digit code. Money still committed to planned deliveries is shown
--   separately and is not available for new deliveries.
-- - In v1, donations are recorded by admins when the partner NGO receives
--   them (UPI / bank / cash). In-app payment (round-up, gift a basket) needs
--   a registered NGO, Razorpay approval and a checkout change, so it is not
--   here. Donations only count once confirmed.
-- - No direct table access for clients; everything goes through
--   SECURITY DEFINER functions with set search_path = ''.

begin;

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.chalega_pif_baskets (
  id          text primary key,
  name        text not null,
  name_bn     text not null,
  contents    text not null,
  value       numeric(10, 2) not null check (value > 0 and value <= 10000),
  emoji       text not null default '🧺',
  sort_order  integer not null default 100,
  active      boolean not null default true
);

create table if not exists public.chalega_pif_donations (
  id            uuid primary key default gen_random_uuid(),
  donor_id      uuid references auth.users (id) on delete set null,
  amount        numeric(10, 2) not null check (amount > 0 and amount <= 1000000),
  source        text not null check (source in ('offline', 'direct', 'roundup', 'basket', 'pledge')),
  basket_id     text references public.chalega_pif_baskets (id),
  reference     text check (reference is null or char_length(reference) <= 120),
  note          text check (note is null or char_length(note) <= 300),
  status        text not null default 'pending' check (status in ('pending', 'confirmed', 'failed', 'refunded')),
  recorded_by   uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  confirmed_at  timestamptz
);

create index if not exists chalega_pif_donations_status_idx on public.chalega_pif_donations (status, confirmed_at);
create index if not exists chalega_pif_donations_donor_idx on public.chalega_pif_donations (donor_id);
create index if not exists chalega_pif_donations_basket_idx on public.chalega_pif_donations (basket_id);
create index if not exists chalega_pif_donations_recorded_by_idx on public.chalega_pif_donations (recorded_by);

create table if not exists public.chalega_pif_beneficiaries (
  id                  uuid primary key default gen_random_uuid(),
  label               text not null check (char_length(btrim(label)) between 2 and 60),
  category            text not null check (category in ('bpl', 'disability', 'widow', 'orphanage')),
  ward_id             integer references public.kmc_wards (ward_id) on delete set null,
  area                text check (area is null or char_length(area) <= 120),
  contact_phone       text check (contact_phone is null or contact_phone ~ '^[0-9+ ]{10,15}$'),
  members             smallint not null default 1 check (members between 1 and 200),
  doc_type            text not null check (doc_type in (
                        'ration_aay', 'ration_phh', 'udid', 'widow_pension', 'orphanage_registration', 'other')),
  doc_last4           text check (doc_last4 is null or doc_last4 ~ '^[A-Za-z0-9]{2,4}$'),
  household_hash      text,
  status              text not null default 'active' check (status in ('active', 'paused', 'removed')),
  notes               text check (notes is null or char_length(notes) <= 500),
  verified_by         uuid references auth.users (id) on delete set null,
  verified_at         timestamptz not null default now(),
  next_review_at      date not null default ((now() at time zone 'Asia/Kolkata')::date + 182),
  created_at          timestamptz not null default now()
);

-- One active registration per household document.
create unique index if not exists chalega_pif_beneficiaries_household_idx
  on public.chalega_pif_beneficiaries (household_hash)
  where household_hash is not null and status <> 'removed';
create index if not exists chalega_pif_beneficiaries_ward_idx on public.chalega_pif_beneficiaries (ward_id);
create index if not exists chalega_pif_beneficiaries_verified_by_idx on public.chalega_pif_beneficiaries (verified_by);

create table if not exists public.chalega_pif_distributions (
  id              uuid primary key default gen_random_uuid(),
  beneficiary_id  uuid not null references public.chalega_pif_beneficiaries (id),
  basket_id       text not null references public.chalega_pif_baskets (id),
  value           numeric(10, 2) not null check (value > 0),
  status          text not null default 'planned' check (status in ('planned', 'delivered', 'cancelled')),
  delivery_code   text not null check (delivery_code ~ '^[0-9]{4}$'),
  failed_attempts smallint not null default 0,
  planned_for     date not null,
  created_by      uuid references auth.users (id) on delete set null,
  delivered_by    uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  delivered_at    timestamptz,
  cancelled_at    timestamptz
);

create index if not exists chalega_pif_distributions_status_idx on public.chalega_pif_distributions (status, delivered_at);
create index if not exists chalega_pif_distributions_beneficiary_idx on public.chalega_pif_distributions (beneficiary_id, created_at);
create index if not exists chalega_pif_distributions_basket_idx on public.chalega_pif_distributions (basket_id);
create index if not exists chalega_pif_distributions_created_by_idx on public.chalega_pif_distributions (created_by);
create index if not exists chalega_pif_distributions_delivered_by_idx on public.chalega_pif_distributions (delivered_by);

-- ---------------------------------------------------------------------------
-- Row level security and grants: no direct client access at all.
-- ---------------------------------------------------------------------------

alter table public.chalega_pif_baskets        enable row level security;
alter table public.chalega_pif_donations      enable row level security;
alter table public.chalega_pif_beneficiaries  enable row level security;
alter table public.chalega_pif_distributions  enable row level security;

revoke all on table public.chalega_pif_baskets        from anon, authenticated;
revoke all on table public.chalega_pif_donations      from anon, authenticated;
revoke all on table public.chalega_pif_beneficiaries  from anon, authenticated;
revoke all on table public.chalega_pif_distributions  from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Seed baskets (values are examples; adjust before launch)
-- ---------------------------------------------------------------------------

insert into public.chalega_pif_baskets (id, name, name_bn, contents, value, emoji, sort_order) values
  ('dal-chawal', 'Dal-chawal kit', 'ডাল-ভাত কিট', 'Rice 2 kg, masoor dal 1 kg, mustard oil 500 ml, salt', 149, '🍚', 10),
  ('weekly-sabzi', 'Weekly sabzi', 'সপ্তাহের সবজি', 'Potato, onion, tomato, seasonal greens, eggs (6)', 249, '🥬', 20),
  ('family', 'Family basket', 'পরিবারের ঝুড়ি', 'Rice 5 kg, dal 1 kg, oil 1 L, vegetables, eggs (12)', 499, '🧺', 30)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Internal helper: available balance (confirmed in, minus delivered and planned)
-- ---------------------------------------------------------------------------

create or replace function public.pif_available_balance()
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select sum(d.amount) from public.chalega_pif_donations d where d.status = 'confirmed'), 0)
       - coalesce((select sum(x.value) from public.chalega_pif_distributions x where x.status in ('planned', 'delivered')), 0);
$$;

-- ---------------------------------------------------------------------------
-- Public functions (signed-in users, including guests)
-- ---------------------------------------------------------------------------

create or replace function public.get_pif_summary()
returns table (
  total_donated numeric, total_given numeric, committed numeric, balance numeric,
  baskets_delivered integer, donors integer,
  bpl integer, disability integer, widow integer, orphanage integer,
  households_supported integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with given as (
    select x.value, b.category, x.beneficiary_id
      from public.chalega_pif_distributions x
      join public.chalega_pif_beneficiaries b on b.id = x.beneficiary_id
     where x.status = 'delivered'
  )
  select
    coalesce((select sum(d.amount) from public.chalega_pif_donations d where d.status = 'confirmed'), 0),
    coalesce((select sum(g.value) from given g), 0),
    coalesce((select sum(x.value) from public.chalega_pif_distributions x where x.status = 'planned'), 0),
    public.pif_available_balance(),
    (select count(*)::integer from given),
    (select count(distinct coalesce(d.donor_id::text, d.id::text))::integer
       from public.chalega_pif_donations d where d.status = 'confirmed'),
    (select count(*)::integer from given g where g.category = 'bpl'),
    (select count(*)::integer from given g where g.category = 'disability'),
    (select count(*)::integer from given g where g.category = 'widow'),
    (select count(*)::integer from given g where g.category = 'orphanage'),
    (select count(distinct g.beneficiary_id)::integer from given g)
  where auth.uid() is not null;
$$;

-- Last 6 months: money in vs value delivered, by Kolkata calendar month.
create or replace function public.get_pif_monthly()
returns table (month date, donated numeric, given numeric)
language sql
stable
security definer
set search_path = ''
as $$
  with months as (
    select (date_trunc('month', (now() at time zone 'Asia/Kolkata')) - make_interval(months => g))::date as month
      from generate_series(0, 5) g
  )
  select m.month,
         coalesce((select sum(d.amount) from public.chalega_pif_donations d
                    where d.status = 'confirmed'
                      and date_trunc('month', d.confirmed_at at time zone 'Asia/Kolkata')::date = m.month), 0),
         coalesce((select sum(x.value) from public.chalega_pif_distributions x
                    where x.status = 'delivered'
                      and date_trunc('month', x.delivered_at at time zone 'Asia/Kolkata')::date = m.month), 0)
    from months m
   where auth.uid() is not null
   order by m.month;
$$;

-- Recent confirmed deliveries, anonymous: no names, phones or exact areas.
create or replace function public.list_pif_recent_deliveries(p_limit integer default 20)
returns table (delivered_at timestamptz, ward_id integer, category text, basket_name text, value numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select x.delivered_at, b.ward_id, b.category, k.name, x.value
    from public.chalega_pif_distributions x
    join public.chalega_pif_beneficiaries b on b.id = x.beneficiary_id
    join public.chalega_pif_baskets k on k.id = x.basket_id
   where x.status = 'delivered' and auth.uid() is not null
   order by x.delivered_at desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

create or replace function public.list_pif_baskets()
returns table (id text, name text, name_bn text, contents text, value numeric, emoji text)
language sql
stable
security definer
set search_path = ''
as $$
  select k.id, k.name, k.name_bn, k.contents, k.value, k.emoji
    from public.chalega_pif_baskets k
   where k.active and auth.uid() is not null
   order by k.sort_order;
$$;

-- The caller's own confirmed giving.
create or replace function public.get_my_pif_impact()
returns table (total numeric, donations integer)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(d.amount), 0), count(*)::integer
    from public.chalega_pif_donations d
   where d.donor_id = auth.uid() and d.status = 'confirmed';
$$;

-- ---------------------------------------------------------------------------
-- Admin: donations
-- ---------------------------------------------------------------------------

-- Record money the partner NGO has actually received (UPI, bank, cash).
create or replace function public.admin_record_pif_donation(
  p_amount    numeric,
  p_reference text,
  p_note      text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required.';
  end if;

  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then
    raise exception 'Please enter an amount above zero.';
  end if;

  if p_reference is null or char_length(btrim(p_reference)) < 3 then
    raise exception 'Please add the payment reference (UPI ID, bank ref or receipt number).';
  end if;

  insert into public.chalega_pif_donations (amount, source, reference, note, status, recorded_by, confirmed_at)
  values (round(p_amount, 2), 'offline', btrim(p_reference), nullif(btrim(p_note), ''), 'confirmed', auth.uid(), now())
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.admin_list_pif_donations(p_limit integer default 100)
returns table (id uuid, amount numeric, source text, reference text, note text, status text, created_at timestamptz)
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
  select d.id, d.amount, d.source, d.reference, d.note, d.status, d.created_at
    from public.chalega_pif_donations d
   order by d.created_at desc
   limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: beneficiaries
-- ---------------------------------------------------------------------------

create or replace function public.admin_save_pif_beneficiary(
  p_id           uuid,
  p_label        text,
  p_category     text,
  p_ward_id      integer,
  p_area         text,
  p_contact      text,
  p_members      integer,
  p_doc_type     text,
  p_doc_number   text,
  p_notes        text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_clean text := upper(regexp_replace(coalesce(p_doc_number, ''), '[^A-Za-z0-9]', '', 'g'));
  v_hash text;
  v_last4 text;
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required.';
  end if;

  if char_length(v_clean) >= 4 then
    v_last4 := right(v_clean, 4);
    -- Ration cards identify a household; fingerprint them to stop duplicates.
    if p_doc_type in ('ration_aay', 'ration_phh') then
      v_hash := encode(extensions.digest('chalega-pif:' || v_clean, 'sha256'), 'hex');
    end if;
  elsif p_id is null then
    raise exception 'Please enter the document number you checked (only its last 4 characters are stored).';
  end if;

  if p_id is null then
    insert into public.chalega_pif_beneficiaries
      (label, category, ward_id, area, contact_phone, members, doc_type, doc_last4, household_hash, notes, verified_by)
    values
      (btrim(p_label), p_category, p_ward_id, nullif(btrim(p_area), ''), nullif(btrim(p_contact), ''),
       coalesce(p_members, 1), p_doc_type, v_last4, v_hash, nullif(btrim(p_notes), ''), auth.uid())
    returning id into v_id;
  else
    update public.chalega_pif_beneficiaries
       set label          = btrim(p_label),
           category       = p_category,
           ward_id        = p_ward_id,
           area           = nullif(btrim(p_area), ''),
           contact_phone  = nullif(btrim(p_contact), ''),
           members        = coalesce(p_members, members),
           doc_type       = p_doc_type,
           doc_last4      = coalesce(v_last4, doc_last4),
           household_hash = coalesce(v_hash, household_hash),
           notes          = nullif(btrim(p_notes), ''),
           verified_by    = auth.uid(),
           verified_at    = now(),
           next_review_at = (now() at time zone 'Asia/Kolkata')::date + 182
     where id = p_id
     returning id into v_id;
    if v_id is null then
      raise exception 'Beneficiary not found.';
    end if;
  end if;

  return v_id;
exception
  when unique_violation then
    raise exception 'This ration card is already registered for another household.';
end;
$$;

create or replace function public.admin_list_pif_beneficiaries(p_include_removed boolean default false)
returns table (
  id uuid, label text, category text, ward_id integer, area text, contact_phone text, members smallint,
  doc_type text, doc_last4 text, status text, notes text, verified_at timestamptz, next_review_at date,
  delivered_this_month integer, last_delivered_at timestamptz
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
  select b.id, b.label, b.category, b.ward_id, b.area, b.contact_phone, b.members, b.doc_type, b.doc_last4,
         b.status, b.notes, b.verified_at, b.next_review_at,
         (select count(*)::integer from public.chalega_pif_distributions x
           where x.beneficiary_id = b.id and x.status in ('planned', 'delivered')
             and date_trunc('month', x.created_at at time zone 'Asia/Kolkata')
               = date_trunc('month', now() at time zone 'Asia/Kolkata')),
         (select max(x.delivered_at) from public.chalega_pif_distributions x
           where x.beneficiary_id = b.id and x.status = 'delivered')
    from public.chalega_pif_beneficiaries b
   where p_include_removed or b.status <> 'removed'
   order by (b.status = 'active') desc, b.next_review_at, b.created_at desc
   limit 500;
end;
$$;

create or replace function public.admin_set_pif_beneficiary_status(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required.';
  end if;

  if p_status not in ('active', 'paused', 'removed') then
    raise exception 'Invalid status.';
  end if;

  update public.chalega_pif_beneficiaries set status = p_status where id = p_id;
  if not found then
    raise exception 'Beneficiary not found.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: deliveries
-- ---------------------------------------------------------------------------

-- Plan a basket for a beneficiary. Checks the balance, the beneficiary's
-- status and review date, and a limit of 2 baskets per household per month.
-- Returns the 4-digit code the beneficiary gives the delivery partner.
create or replace function public.admin_create_pif_distribution(
  p_beneficiary_id uuid,
  p_basket_id      text,
  p_planned_for    date
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_b public.chalega_pif_beneficiaries%rowtype;
  v_basket public.chalega_pif_baskets%rowtype;
  v_code text;
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required.';
  end if;

  -- Serialise planning so two admins can't spend the same balance.
  perform pg_advisory_xact_lock(hashtext('chalega_pif_balance'));

  select * into v_b from public.chalega_pif_beneficiaries where id = p_beneficiary_id;
  if not found or v_b.status <> 'active' then
    raise exception 'This beneficiary is not active.';
  end if;

  if v_b.next_review_at < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'This beneficiary is due for re-verification. Please re-check their document first.';
  end if;

  select * into v_basket from public.chalega_pif_baskets where id = p_basket_id and active;
  if not found then
    raise exception 'Unknown basket.';
  end if;

  if (select count(*) from public.chalega_pif_distributions x
       where x.beneficiary_id = p_beneficiary_id and x.status in ('planned', 'delivered')
         and date_trunc('month', x.created_at at time zone 'Asia/Kolkata')
           = date_trunc('month', now() at time zone 'Asia/Kolkata')) >= 2 then
    raise exception 'This household has already received 2 baskets this month.';
  end if;

  if public.pif_available_balance() < v_basket.value then
    raise exception 'Not enough donations available (₹% left). Record more donations first.', public.pif_available_balance();
  end if;

  if p_planned_for is null or p_planned_for < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Please choose today or a future date.';
  end if;

  -- Secure random source (random() is predictable).
  v_code := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 10000))::text, 4, '0');

  insert into public.chalega_pif_distributions
    (beneficiary_id, basket_id, value, delivery_code, planned_for, created_by)
  values
    (p_beneficiary_id, p_basket_id, v_basket.value, v_code, p_planned_for, auth.uid());

  return v_code;
end;
$$;

create or replace function public.admin_list_pif_distributions(p_status text default null)
returns table (
  id uuid, beneficiary_label text, category text, ward_id integer, area text, contact_phone text,
  basket_name text, value numeric, status text, delivery_code text, planned_for date,
  delivered_at timestamptz, created_at timestamptz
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
  select x.id, b.label, b.category, b.ward_id, b.area, b.contact_phone, k.name, x.value, x.status,
         x.delivery_code, x.planned_for, x.delivered_at, x.created_at
    from public.chalega_pif_distributions x
    join public.chalega_pif_beneficiaries b on b.id = x.beneficiary_id
    join public.chalega_pif_baskets k on k.id = x.basket_id
   where p_status is null or x.status = p_status
   order by (x.status = 'planned') desc, x.planned_for, x.created_at desc
   limit 300;
end;
$$;

-- Confirm a delivery with the beneficiary's code. Admins and approved
-- delivery partners can confirm. Only now does it count as "given out".
--
-- Returns {"ok": true} or {"ok": false, "message": ...}. A wrong code returns
-- ok = false instead of raising an error, because an error would roll back
-- the failed-attempt count. After 5 wrong codes the delivery is locked: an
-- admin cancels it and plans a new one (which gets a new code).
create or replace function public.confirm_pif_delivery(p_distribution_id uuid, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_x public.chalega_pif_distributions%rowtype;
begin
  if not (
    public.is_chalega_admin()
    or exists (select 1 from public.chalega_delivery_partners p
                where p.user_id = auth.uid() and p.status = 'approved')
  ) then
    raise exception 'Only Chalega admins and approved delivery partners can confirm deliveries.';
  end if;

  select * into v_x from public.chalega_pif_distributions where id = p_distribution_id for update;
  if not found then
    raise exception 'Delivery not found.';
  end if;

  if v_x.status <> 'planned' then
    raise exception 'This delivery is already %.', v_x.status;
  end if;

  if v_x.failed_attempts >= 5 then
    return jsonb_build_object('ok', false,
      'message', 'Too many wrong codes for this delivery. Please ask a Chalega admin to cancel it and plan a new one.');
  end if;

  if btrim(coalesce(p_code, '')) <> v_x.delivery_code then
    update public.chalega_pif_distributions
       set failed_attempts = failed_attempts + 1
     where id = p_distribution_id;
    return jsonb_build_object('ok', false,
      'message', case when v_x.failed_attempts + 1 >= 5
                      then 'That code does not match, and this delivery is now locked. Please ask a Chalega admin to cancel it and plan a new one.'
                      else format('That code does not match. Please ask the recipient again (%s tries left).', 4 - v_x.failed_attempts)
                 end);
  end if;

  update public.chalega_pif_distributions
     set status = 'delivered', delivered_at = now(), delivered_by = auth.uid()
   where id = p_distribution_id;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_cancel_pif_distribution(p_distribution_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admin access required.';
  end if;

  update public.chalega_pif_distributions
     set status = 'cancelled', cancelled_at = now()
   where id = p_distribution_id and status = 'planned';

  if not found then
    raise exception 'Only a planned delivery can be cancelled.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function permissions: signed-in users only; the balance helper is internal.
-- ---------------------------------------------------------------------------

revoke all on function public.pif_available_balance() from public, anon, authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.get_pif_summary()',
    'public.get_pif_monthly()',
    'public.list_pif_recent_deliveries(integer)',
    'public.list_pif_baskets()',
    'public.get_my_pif_impact()',
    'public.admin_record_pif_donation(numeric, text, text)',
    'public.admin_list_pif_donations(integer)',
    'public.admin_save_pif_beneficiary(uuid, text, text, integer, text, text, integer, text, text, text)',
    'public.admin_list_pif_beneficiaries(boolean)',
    'public.admin_set_pif_beneficiary_status(uuid, text)',
    'public.admin_create_pif_distribution(uuid, text, date)',
    'public.admin_list_pif_distributions(text)',
    'public.confirm_pif_delivery(uuid, text)',
    'public.admin_cancel_pif_distribution(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$$;

commit;
