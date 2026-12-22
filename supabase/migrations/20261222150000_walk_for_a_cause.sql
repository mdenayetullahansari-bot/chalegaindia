-- Walk for a cause: a company sponsors a Kolkata cause, for example Rs 10 for
-- every kilometre walked, up to a budget, usually from its CSR funds.
--
-- Walkers join a campaign; from the day they join, their daily steps count
-- (kilometres = steps x 0.00072, the app's usual estimate). The amount raised
-- is total kilometres x the rate, capped at the budget. Chalega never holds the
-- money: the sponsor pays the cause directly and Chalega reports the
-- kilometres. Admins add campaigns in Admin > Walk for a cause.

create table if not exists public.cause_campaigns (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  emoji text not null default '💚',
  cause_partner text not null,
  sponsor_name text not null,
  rupees_per_km numeric(8, 2) not null check (rupees_per_km > 0 and rupees_per_km <= 1000),
  budget_rupees integer not null check (budget_rupees > 0),
  starts_on date not null,
  ends_on date not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

alter table public.cause_campaigns enable row level security;
drop policy if exists "Anyone signed in sees active causes" on public.cause_campaigns;
create policy "Anyone signed in sees active causes"
  on public.cause_campaigns for select to authenticated using (active = true);
revoke insert, update, delete on public.cause_campaigns from anon, authenticated;
grant select on public.cause_campaigns to authenticated;

create table if not exists public.cause_supporters (
  campaign_id uuid not null references public.cause_campaigns (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_on date not null default ((now() at time zone 'Asia/Kolkata')::date),
  joined_at timestamptz not null default now(),
  primary key (campaign_id, user_id)
);

alter table public.cause_supporters enable row level security;
drop policy if exists "Walkers see their own causes" on public.cause_supporters;
create policy "Walkers see their own causes"
  on public.cause_supporters for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.cause_supporters from anon, authenticated;
grant select on public.cause_supporters to authenticated;

-- Campaigns with their totals. With p_all (admins only) paused and ended ones too.
create or replace function public.list_cause_campaigns(p_all boolean default false)
returns table (
  id uuid,
  title text,
  description text,
  emoji text,
  cause_partner text,
  sponsor_name text,
  rupees_per_km numeric,
  budget_rupees integer,
  starts_on date,
  ends_on date,
  active boolean,
  supporters integer,
  total_km numeric,
  raised_rupees integer,
  joined boolean,
  my_km numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if p_all and not public.is_chalega_admin() then
    raise exception 'Admins only.';
  end if;
  return query
  with km as (
    select s.campaign_id, s.user_id,
           coalesce(sum(ds.steps), 0)::numeric * 0.00072 as km
    from public.cause_supporters s
    join public.cause_campaigns c on c.id = s.campaign_id
    left join public.daily_steps ds
      on ds.user_id = s.user_id
     and ds.step_date between greatest(c.starts_on, s.joined_on) and least(c.ends_on, v_today)
    group by s.campaign_id, s.user_id
  )
  select c.id, c.title, c.description, c.emoji, c.cause_partner, c.sponsor_name, c.rupees_per_km,
         c.budget_rupees, c.starts_on, c.ends_on, c.active,
         (select count(*)::integer from km where km.campaign_id = c.id),
         round(coalesce((select sum(km.km) from km where km.campaign_id = c.id), 0), 1),
         least(c.budget_rupees,
               floor(coalesce((select sum(km.km) from km where km.campaign_id = c.id), 0) * c.rupees_per_km))::integer,
         exists (select 1 from public.cause_supporters s where s.campaign_id = c.id and s.user_id = auth.uid()),
         round(coalesce((select km.km from km where km.campaign_id = c.id and km.user_id = auth.uid()), 0), 1)
  from public.cause_campaigns c
  where p_all or (c.active and c.ends_on >= v_today)
  order by c.active desc, c.starts_on, c.created_at;
end;
$$;

create or replace function public.join_cause_campaign(p_campaign_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;
  if not exists (
    select 1 from public.cause_campaigns
    where id = p_campaign_id and active and ends_on >= (now() at time zone 'Asia/Kolkata')::date
  ) then
    raise exception 'This cause is not open.';
  end if;
  insert into public.cause_supporters (campaign_id, user_id)
  values (p_campaign_id, auth.uid())
  on conflict do nothing;
end;
$$;

create or replace function public.admin_save_cause_campaign(
  p_id uuid,
  p_title text,
  p_description text,
  p_emoji text,
  p_cause_partner text,
  p_sponsor_name text,
  p_rupees_per_km numeric,
  p_budget_rupees integer,
  p_starts_on date,
  p_ends_on date,
  p_active boolean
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
    raise exception 'Admins only.';
  end if;
  if coalesce(trim(p_title), '') = '' or coalesce(trim(p_cause_partner), '') = '' or coalesce(trim(p_sponsor_name), '') = '' then
    raise exception 'Title, cause partner and sponsor are required.';
  end if;
  if p_id is null then
    insert into public.cause_campaigns
      (title, description, emoji, cause_partner, sponsor_name, rupees_per_km, budget_rupees, starts_on, ends_on, active)
    values
      (trim(p_title), coalesce(trim(p_description), ''), coalesce(nullif(trim(p_emoji), ''), '💚'),
       trim(p_cause_partner), trim(p_sponsor_name), p_rupees_per_km, p_budget_rupees, p_starts_on, p_ends_on,
       coalesce(p_active, true))
    returning id into v_id;
  else
    update public.cause_campaigns
    set title = trim(p_title), description = coalesce(trim(p_description), ''),
        emoji = coalesce(nullif(trim(p_emoji), ''), emoji), cause_partner = trim(p_cause_partner),
        sponsor_name = trim(p_sponsor_name), rupees_per_km = p_rupees_per_km, budget_rupees = p_budget_rupees,
        starts_on = p_starts_on, ends_on = p_ends_on, active = coalesce(p_active, active), updated_at = now()
    where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'Campaign not found.';
    end if;
  end if;
  return v_id;
end;
$$;

revoke execute on function public.list_cause_campaigns(boolean) from public, anon;
revoke execute on function public.join_cause_campaign(uuid) from public, anon;
revoke execute on function public.admin_save_cause_campaign(uuid, text, text, text, text, text, numeric, integer, date, date, boolean) from public, anon;
grant execute on function public.list_cause_campaigns(boolean) to authenticated;
grant execute on function public.join_cause_campaign(uuid) to authenticated;
grant execute on function public.admin_save_cause_campaign(uuid, text, text, text, text, text, numeric, integer, date, date, boolean) to authenticated;
