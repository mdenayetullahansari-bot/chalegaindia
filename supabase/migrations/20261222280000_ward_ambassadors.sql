-- Ward Ambassadors (plan: "Chalega Ward Ambassadors: plan").
-- One ambassador per ward. They earn a share of money they bring in
-- (partner listings, sponsors, paid challenges, events) plus a monthly
-- active-ward bonus. Nothing is ever paid for recruiting, and nobody pays to
-- join. Admin records money received; the share is worked out from the rates.
-- TDS (section 194H): 2% once one person's commission passes Rs 20,000 in a
-- financial year (April to March), 20% when no PAN is on file.

create table if not exists public.ambassador_rates (
  id boolean primary key default true check (id),
  partner_pct numeric not null default 20 check (partner_pct between 0 and 50),
  sponsor_pct numeric not null default 10 check (sponsor_pct between 0 and 50),
  challenge_pct numeric not null default 15 check (challenge_pct between 0 and 50),
  event_pct numeric not null default 15 check (event_pct between 0 and 50),
  -- Shop orders an ambassador helps their own customers place (when the shop opens).
  order_pct numeric not null default 2 check (order_pct between 0 and 30),
  active_days integer not null default 10 check (active_days between 1 and 31),
  tier1_walkers integer not null default 50 check (tier1_walkers > 0),
  tier1_bonus integer not null default 1000 check (tier1_bonus >= 0),
  tier2_walkers integer not null default 150 check (tier2_walkers > 0),
  tier2_bonus integer not null default 2000 check (tier2_bonus >= 0),
  updated_at timestamptz not null default now()
);
insert into public.ambassador_rates (id) values (true) on conflict do nothing;

create table if not exists public.ambassador_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  ward_id integer not null references public.kmc_wards (ward_id),
  why text not null check (char_length(btrim(why)) between 20 and 600),
  community text not null default '' check (char_length(community) <= 300),
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists ambassador_applications_one_pending on public.ambassador_applications (user_id) where status = 'pending';

create table if not exists public.ward_ambassadors (
  user_id uuid primary key references auth.users (id) on delete cascade,
  ward_id integer not null references public.kmc_wards (ward_id),
  status text not null default 'active' check (status in ('active', 'paused', 'ended')),
  pan_on_file boolean not null default false,
  phone text not null default '',
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create unique index if not exists ward_ambassadors_one_per_ward on public.ward_ambassadors (ward_id) where status <> 'ended';

create table if not exists public.ambassador_earnings (
  id uuid primary key default gen_random_uuid(),
  ambassador_id uuid not null references auth.users (id) on delete cascade,
  month date not null,
  kind text not null check (kind in ('partner', 'sponsor', 'challenge', 'event', 'order', 'bonus')),
  description text not null check (char_length(btrim(description)) between 3 and 200),
  money_in integer not null default 0 check (money_in >= 0),
  rate_pct numeric,
  amount integer not null check (amount >= 0),
  status text not null default 'pending' check (status in ('pending', 'paid', 'cancelled')),
  tds integer not null default 0 check (tds >= 0),
  paid_at timestamptz,
  payment_ref text not null default '' check (char_length(payment_ref) <= 80),
  created_at timestamptz not null default now()
);
create index if not exists ambassador_earnings_amb_idx on public.ambassador_earnings (ambassador_id, month desc);
create unique index if not exists ambassador_earnings_one_bonus on public.ambassador_earnings (ambassador_id, month) where kind = 'bonus' and status <> 'cancelled';

alter table public.ambassador_rates enable row level security;
alter table public.ambassador_applications enable row level security;
alter table public.ward_ambassadors enable row level security;
alter table public.ambassador_earnings enable row level security;
revoke all on public.ambassador_rates, public.ambassador_applications, public.ward_ambassadors, public.ambassador_earnings from anon, authenticated;

-- Walkers in a ward who walked on at least p_days days of the month (phone-counted steps).
create or replace function public.ambassador_active_walkers(p_ward integer, p_month date, p_days integer)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from (
    select d.user_id
    from public.daily_steps d join public.profiles p on p.id = d.user_id
    where p.ward_id = p_ward and d.steps > 0
      and d.step_date >= date_trunc('month', p_month)::date
      and d.step_date < (date_trunc('month', p_month) + interval '1 month')::date
    group by d.user_id
    having count(*) >= p_days
  ) x;
$$;
revoke execute on function public.ambassador_active_walkers(integer, date, integer) from public, anon, authenticated;

-- ---------- Walker side ----------

create or replace function public.apply_to_be_ambassador(p_why text, p_community text, p_phone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_ward integer;
  v_phone text := right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 10);
begin
  if v_me is null then
    raise exception 'Authentication required.';
  end if;
  select ward_id into v_ward from public.profiles where id = v_me and nullif(btrim(full_name), '') is not null;
  if v_ward is null then
    raise exception 'Set your name and ward first.';
  end if;
  if exists (select 1 from public.ward_ambassadors where user_id = v_me and status <> 'ended') then
    raise exception 'You are already an ambassador.';
  end if;
  insert into public.ambassador_applications (user_id, ward_id, why, community, phone)
  values (v_me, v_ward, btrim(p_why), btrim(coalesce(p_community, '')), v_phone);
exception when unique_violation then
  raise exception 'Your application is already being reviewed.';
end;
$$;

create or replace function public.withdraw_my_ambassador_application()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.ambassador_applications set status = 'withdrawn', decided_at = now()
  where user_id = auth.uid() and status = 'pending';
$$;

create or replace function public.get_my_ambassador()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_amb public.ward_ambassadors%rowtype;
  v_rates public.ambassador_rates%rowtype;
  v_month date := date_trunc('month', (now() at time zone 'Asia/Kolkata')::date)::date;
  v_fy_start date;
  v_profile record;
begin
  if v_me is null then
    raise exception 'Authentication required.';
  end if;
  select * into v_rates from public.ambassador_rates where id;
  select p.ward_id, nullif(btrim(p.full_name), '') as name,
         (select count(distinct d.step_date) from public.daily_steps d where d.user_id = p.id and d.steps > 0
           and d.step_date > (now() at time zone 'Asia/Kolkata')::date - 30) as days_walked
    into v_profile from public.profiles p where p.id = v_me;
  select * into v_amb from public.ward_ambassadors where user_id = v_me and status <> 'ended';

  if not found then
    return jsonb_build_object(
      'role', 'walker',
      'ward', v_profile.ward_id,
      'has_name', v_profile.name is not null,
      'days_walked_30', coalesce(v_profile.days_walked, 0),
      'ward_taken', exists (select 1 from public.ward_ambassadors w where w.ward_id = v_profile.ward_id and w.status <> 'ended'),
      'application', (select jsonb_build_object('status', a.status, 'created_at', a.created_at)
                      from public.ambassador_applications a where a.user_id = v_me order by a.created_at desc limit 1),
      'rates', to_jsonb(v_rates) - 'id' - 'updated_at');
  end if;

  v_fy_start := make_date(extract(year from v_month)::int - case when extract(month from v_month) < 4 then 1 else 0 end, 4, 1);
  return jsonb_build_object(
    'role', 'ambassador',
    'status', v_amb.status,
    'ward', v_amb.ward_id,
    'since', v_amb.started_at,
    'rates', to_jsonb(v_rates) - 'id' - 'updated_at',
    'active_walkers', public.ambassador_active_walkers(v_amb.ward_id, v_month, v_rates.active_days),
    'walkers_this_month', (select count(distinct d.user_id) from public.daily_steps d join public.profiles p on p.id = d.user_id
                            where p.ward_id = v_amb.ward_id and d.steps > 0 and d.step_date >= v_month),
    'walkers_today', (select count(*) from public.daily_steps d join public.profiles p on p.id = d.user_id
                       where p.ward_id = v_amb.ward_id and d.steps > 0 and d.step_date = (now() at time zone 'Asia/Kolkata')::date),
    'members', (select count(*) from public.profiles p where p.ward_id = v_amb.ward_id),
    'new_this_month', (select count(*) from public.profiles p where p.ward_id = v_amb.ward_id and p.ward_assigned_at >= v_month),
    'top_walkers', coalesce((
      select jsonb_agg(jsonb_build_object('name', x.name, 'days', x.days) order by x.days desc, x.name)
      from (select coalesce(nullif(split_part(btrim(p.full_name), ' ', 1), ''), 'Walker') as name, count(*) as days
            from public.daily_steps d join public.profiles p on p.id = d.user_id
            where p.ward_id = v_amb.ward_id and d.steps > 0 and d.step_date >= v_month
            group by p.id, p.full_name order by count(*) desc limit 5) x), '[]'::jsonb),
    'pending_total', (select coalesce(sum(amount), 0) from public.ambassador_earnings where ambassador_id = v_me and status = 'pending'),
    'paid_fy', (select coalesce(sum(amount - tds), 0) from public.ambassador_earnings where ambassador_id = v_me and status = 'paid' and month >= v_fy_start),
    'earnings', coalesce((
      select jsonb_agg(jsonb_build_object('month', e.month, 'kind', e.kind, 'description', e.description, 'money_in', e.money_in,
                                          'rate_pct', e.rate_pct, 'amount', e.amount, 'tds', e.tds, 'status', e.status,
                                          'paid_at', e.paid_at, 'payment_ref', e.payment_ref) order by e.month desc, e.created_at desc)
      from (select * from public.ambassador_earnings where ambassador_id = v_me and status <> 'cancelled' order by month desc, created_at desc limit 60) e), '[]'::jsonb)
  );
end;
$$;

-- ---------- Admin side ----------

create or replace function public.admin_list_ambassador_applications()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', a.id, 'name', p.full_name, 'ward', a.ward_id, 'why', a.why, 'community', a.community, 'phone', a.phone,
             'created_at', a.created_at,
             'days_walked_30', (select count(distinct d.step_date) from public.daily_steps d where d.user_id = a.user_id and d.steps > 0
                                 and d.step_date > (now() at time zone 'Asia/Kolkata')::date - 30),
             'ward_taken', exists (select 1 from public.ward_ambassadors w where w.ward_id = a.ward_id and w.status <> 'ended'))
           order by a.created_at)
    from public.ambassador_applications a join public.profiles p on p.id = a.user_id
    where a.status = 'pending'), '[]'::jsonb);
end;
$$;

create or replace function public.admin_decide_ambassador_application(p_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app public.ambassador_applications%rowtype;
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  select * into v_app from public.ambassador_applications where id = p_id and status = 'pending' for update;
  if not found then raise exception 'Application not found.'; end if;
  if p_approve then
    if exists (select 1 from public.ward_ambassadors where ward_id = v_app.ward_id and status <> 'ended') then
      raise exception 'This ward already has an ambassador.';
    end if;
    insert into public.ward_ambassadors (user_id, ward_id, phone)
    values (v_app.user_id, v_app.ward_id, v_app.phone)
    on conflict (user_id) do update set ward_id = excluded.ward_id, status = 'active', phone = excluded.phone,
                                        started_at = now(), ended_at = null;
  end if;
  update public.ambassador_applications set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now()
  where id = p_id;
end;
$$;

create or replace function public.admin_list_ambassadors()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rates public.ambassador_rates%rowtype;
  v_month date := date_trunc('month', (now() at time zone 'Asia/Kolkata')::date)::date;
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  select * into v_rates from public.ambassador_rates where id;
  return jsonb_build_object(
    'rates', to_jsonb(v_rates) - 'id' - 'updated_at',
    'ambassadors', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', w.user_id, 'name', p.full_name, 'ward', w.ward_id, 'status', w.status, 'pan_on_file', w.pan_on_file,
               'phone', w.phone, 'since', w.started_at,
               'active_walkers', public.ambassador_active_walkers(w.ward_id, v_month, v_rates.active_days),
               'pending_total', (select coalesce(sum(e.amount), 0) from public.ambassador_earnings e where e.ambassador_id = w.user_id and e.status = 'pending'),
               'pending', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'month', e.month, 'kind', e.kind, 'description', e.description,
                                                                        'money_in', e.money_in, 'amount', e.amount) order by e.month, e.created_at)
                                    from public.ambassador_earnings e where e.ambassador_id = w.user_id and e.status = 'pending'), '[]'::jsonb))
             order by w.status, w.ward_id)
      from public.ward_ambassadors w join public.profiles p on p.id = w.user_id
      where w.status <> 'ended'), '[]'::jsonb));
end;
$$;

create or replace function public.admin_set_ambassador(p_user uuid, p_status text, p_pan_on_file boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  if p_status not in ('active', 'paused', 'ended') then raise exception 'Unknown status.'; end if;
  update public.ward_ambassadors
     set status = p_status, pan_on_file = coalesce(p_pan_on_file, pan_on_file),
         ended_at = case when p_status = 'ended' then now() else null end
   where user_id = p_user;
end;
$$;

-- Money received that the ambassador brought in; their share comes from the rates.
create or replace function public.admin_record_ambassador_income(p_user uuid, p_kind text, p_money_in integer, p_description text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rates public.ambassador_rates%rowtype;
  v_pct numeric;
  v_amount integer;
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  if not exists (select 1 from public.ward_ambassadors where user_id = p_user and status <> 'ended') then
    raise exception 'Not an ambassador.';
  end if;
  if p_money_in is null or p_money_in <= 0 then raise exception 'Enter the money received.'; end if;
  select * into v_rates from public.ambassador_rates where id;
  v_pct := case p_kind when 'partner' then v_rates.partner_pct when 'sponsor' then v_rates.sponsor_pct
                       when 'challenge' then v_rates.challenge_pct when 'event' then v_rates.event_pct
                       when 'order' then v_rates.order_pct end;
  if v_pct is null then raise exception 'Unknown kind.'; end if;
  v_amount := round(p_money_in * v_pct / 100);
  insert into public.ambassador_earnings (ambassador_id, month, kind, description, money_in, rate_pct, amount)
  values (p_user, date_trunc('month', (now() at time zone 'Asia/Kolkata')::date)::date, p_kind, btrim(p_description), p_money_in, v_pct, v_amount);
  return jsonb_build_object('amount', v_amount, 'rate_pct', v_pct);
end;
$$;

-- Adds each active ambassador's bonus for a finished month (once per month).
create or replace function public.admin_compute_ambassador_bonuses(p_month date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rates public.ambassador_rates%rowtype;
  v_month date := date_trunc('month', p_month)::date;
  v_added integer := 0;
  v_total integer := 0;
  r record;
  v_walkers integer;
  v_bonus integer;
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  if v_month >= date_trunc('month', (now() at time zone 'Asia/Kolkata')::date)::date then
    raise exception 'Bonuses are for a finished month.';
  end if;
  select * into v_rates from public.ambassador_rates where id;
  for r in select user_id, ward_id from public.ward_ambassadors where status = 'active' and started_at < (v_month + interval '1 month') loop
    v_walkers := public.ambassador_active_walkers(r.ward_id, v_month, v_rates.active_days);
    v_bonus := case when v_walkers >= v_rates.tier2_walkers then v_rates.tier2_bonus
                    when v_walkers >= v_rates.tier1_walkers then v_rates.tier1_bonus else 0 end;
    if v_bonus > 0 and not exists (select 1 from public.ambassador_earnings e where e.ambassador_id = r.user_id
                                   and e.month = v_month and e.kind = 'bonus' and e.status <> 'cancelled') then
      insert into public.ambassador_earnings (ambassador_id, month, kind, description, amount)
      values (r.user_id, v_month, 'bonus', 'Active-ward bonus: ' || v_walkers || ' active walkers', v_bonus);
      v_added := v_added + 1;
      v_total := v_total + v_bonus;
    end if;
  end loop;
  return jsonb_build_object('added', v_added, 'total', v_total);
end;
$$;

-- Marks an earning paid and works out TDS for the financial year so far.
create or replace function public.admin_mark_ambassador_paid(p_id uuid, p_payment_ref text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e public.ambassador_earnings%rowtype;
  v_pan boolean;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_fy_start date;
  v_paid_fy integer;
  v_tds_fy integer;
  v_tds integer;
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  if nullif(btrim(p_payment_ref), '') is null then raise exception 'Enter the UPI or bank reference.'; end if;
  select * into v_e from public.ambassador_earnings where id = p_id and status = 'pending' for update;
  if not found then raise exception 'Earning not found.'; end if;
  select pan_on_file into v_pan from public.ward_ambassadors where user_id = v_e.ambassador_id;
  v_fy_start := make_date(extract(year from v_today)::int - case when extract(month from v_today) < 4 then 1 else 0 end, 4, 1);
  select coalesce(sum(amount), 0), coalesce(sum(tds), 0) into v_paid_fy, v_tds_fy
    from public.ambassador_earnings
   where ambassador_id = v_e.ambassador_id and status = 'paid' and paid_at >= (v_fy_start::timestamp at time zone 'Asia/Kolkata');
  if not coalesce(v_pan, false) then
    v_tds := round(v_e.amount * 0.20);
  elsif v_paid_fy + v_e.amount > 20000 then
    v_tds := greatest(round((v_paid_fy + v_e.amount) * 0.02) - v_tds_fy, 0);
  else
    v_tds := 0;
  end if;
  v_tds := least(v_tds, v_e.amount);
  update public.ambassador_earnings
     set status = 'paid', paid_at = now(), payment_ref = btrim(p_payment_ref), tds = v_tds
   where id = p_id;
  return jsonb_build_object('amount', v_e.amount, 'tds', v_tds, 'net', v_e.amount - v_tds);
end;
$$;

create or replace function public.admin_cancel_ambassador_earning(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  update public.ambassador_earnings set status = 'cancelled' where id = p_id and status = 'pending';
end;
$$;

create or replace function public.admin_save_ambassador_rates(
  p_partner numeric, p_sponsor numeric, p_challenge numeric, p_event numeric, p_order numeric,
  p_active_days integer, p_tier1_walkers integer, p_tier1_bonus integer, p_tier2_walkers integer, p_tier2_bonus integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  if p_tier2_walkers <= p_tier1_walkers then raise exception 'The second tier needs more walkers than the first.'; end if;
  update public.ambassador_rates
     set partner_pct = p_partner, sponsor_pct = p_sponsor, challenge_pct = p_challenge, event_pct = p_event, order_pct = p_order,
         active_days = p_active_days, tier1_walkers = p_tier1_walkers, tier1_bonus = p_tier1_bonus,
         tier2_walkers = p_tier2_walkers, tier2_bonus = p_tier2_bonus, updated_at = now()
   where id;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'apply_to_be_ambassador(text, text, text)',
    'withdraw_my_ambassador_application()',
    'get_my_ambassador()',
    'admin_list_ambassador_applications()',
    'admin_decide_ambassador_application(uuid, boolean)',
    'admin_list_ambassadors()',
    'admin_set_ambassador(uuid, text, boolean)',
    'admin_record_ambassador_income(uuid, text, integer, text)',
    'admin_compute_ambassador_bonuses(date)',
    'admin_mark_ambassador_paid(uuid, text)',
    'admin_cancel_ambassador_earning(uuid)',
    'admin_save_ambassador_rates(numeric, numeric, numeric, numeric, numeric, integer, integer, integer, integer, integer)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
