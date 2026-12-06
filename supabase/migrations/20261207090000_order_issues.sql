-- Order problems ("Report a problem", launch item 5).
--
-- A customer reports a problem with one of their own orders (shop or home
-- kitchen). Staff (admins and active order managers) see the queue, mark it
-- in progress or resolved, and leave a note the customer can read.
--
-- public.chalega_order_issues
-- - RLS on. Customers read only their own rows; staff read all.
-- - No direct insert/update/delete for app users: writes go through the
--   functions below.
-- - At most one unresolved problem per order, and 5 reports per person per
--   24 hours.
--
-- report_order_issue, admin_list_order_issues and admin_update_order_issue
-- are SECURITY DEFINER with search_path = '' because the table has no direct
-- write access for app users (so the ownership check and the limits cannot be
-- skipped by inserting directly), and staff need the customer's contact
-- details from the order to follow up. Each checks auth.uid() and, for the
-- admin functions, is_chalega_admin() or is_order_manager().
--
-- Needs (checked in supabase/checks/order_issues_precheck.sql):
-- public.is_chalega_admin(), public.is_order_manager(), public.orders and
-- public.chalega_home_kitchen_orders with unique order_id.

begin;

create table if not exists public.chalega_order_issues (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  order_source text not null check (order_source in ('shop', 'home_kitchen')),
  order_id text not null check (char_length(order_id) between 1 and 64),
  reason text not null check (reason in (
    'not_delivered', 'wrong_item', 'damaged', 'missing_item', 'payment_refund', 'other')),
  details text check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  staff_note text check (char_length(staff_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);

create unique index if not exists chalega_order_issues_one_open_idx
  on public.chalega_order_issues (order_source, order_id)
  where status <> 'resolved';
create index if not exists chalega_order_issues_user_idx
  on public.chalega_order_issues (user_id, created_at desc);
create index if not exists chalega_order_issues_status_idx
  on public.chalega_order_issues (status, created_at desc);

alter table public.chalega_order_issues enable row level security;
revoke all on public.chalega_order_issues from anon, authenticated;
grant select on public.chalega_order_issues to authenticated;
grant all on public.chalega_order_issues to service_role;

drop policy if exists "order issues own or staff read" on public.chalega_order_issues;
create policy "order issues own or staff read"
  on public.chalega_order_issues
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select public.is_chalega_admin())
    or (select public.is_order_manager())
  );

create or replace function public.report_order_issue(
  p_order_source text,
  p_order_id text,
  p_reason text,
  p_details text default null
)
returns public.chalega_order_issues
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_order_id text := trim(p_order_id);
  v_details text := nullif(trim(coalesce(p_details, '')), '');
  v_owns boolean;
  v_row public.chalega_order_issues;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if p_order_source not in ('shop', 'home_kitchen') then
    raise exception 'Unknown order type.' using errcode = '22023';
  end if;

  if p_reason not in ('not_delivered', 'wrong_item', 'damaged', 'missing_item', 'payment_refund', 'other') then
    raise exception 'Please choose what went wrong.' using errcode = '22023';
  end if;

  if v_details is not null and char_length(v_details) > 1000 then
    raise exception 'Please keep the description under 1000 characters.' using errcode = '22023';
  end if;

  if p_reason = 'other' and v_details is null then
    raise exception 'Please describe the problem.' using errcode = '22023';
  end if;

  if p_order_source = 'shop' then
    select exists (select 1 from public.orders o
                    where o.order_id = v_order_id and o.user_id = v_user_id)
      into v_owns;
  else
    select exists (select 1 from public.chalega_home_kitchen_orders o
                    where o.order_id = v_order_id and o.customer_id = v_user_id)
      into v_owns;
  end if;

  if not v_owns then
    raise exception 'Order not found.' using errcode = '42501';
  end if;

  if exists (select 1 from public.chalega_order_issues i
              where i.order_source = p_order_source
                and i.order_id = v_order_id
                and i.status <> 'resolved') then
    raise exception 'You have already reported a problem with this order. We will update you here.'
      using errcode = '23505';
  end if;

  if (select count(*) from public.chalega_order_issues i
       where i.user_id = v_user_id
         and i.created_at > now() - interval '24 hours') >= 5 then
    raise exception 'You have reported 5 problems today. Please email us if you need more help.'
      using errcode = '54000';
  end if;

  insert into public.chalega_order_issues (user_id, order_source, order_id, reason, details)
  values (v_user_id, p_order_source, v_order_id, p_reason, v_details)
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.admin_list_order_issues(p_status text default null)
returns table (
  id uuid,
  order_source text,
  order_id text,
  reason text,
  details text,
  status text,
  staff_note text,
  created_at timestamptz,
  updated_at timestamptz,
  resolved_at timestamptz,
  customer_name text,
  customer_phone text,
  order_status text,
  order_total numeric,
  payment_method text,
  payment_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.is_chalega_admin() or public.is_order_manager()) then
    raise exception 'Staff access required.' using errcode = '42501';
  end if;

  return query
  select i.id, i.order_source, i.order_id, i.reason, i.details, i.status, i.staff_note,
         i.created_at, i.updated_at, i.resolved_at,
         coalesce(o.customer_name, k.customer_name),
         coalesce(o.customer_phone, k.customer_phone),
         coalesce(o.status, k.status),
         coalesce(o.total, k.total),
         coalesce(o.payment_method, k.payment_method),
         coalesce(o.payment_status, k.payment_status)
    from public.chalega_order_issues i
    left join public.orders o
      on i.order_source = 'shop' and o.order_id = i.order_id
    left join public.chalega_home_kitchen_orders k
      on i.order_source = 'home_kitchen' and k.order_id = i.order_id
   where p_status is null or i.status = p_status
   order by (i.status = 'resolved'), i.created_at desc
   limit 200;
end;
$$;

create or replace function public.admin_update_order_issue(
  p_issue_id uuid,
  p_status text,
  p_note text default null
)
returns public.chalega_order_issues
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_row public.chalega_order_issues;
begin
  if not (public.is_chalega_admin() or public.is_order_manager()) then
    raise exception 'Staff access required.' using errcode = '42501';
  end if;

  if p_status not in ('open', 'in_progress', 'resolved') then
    raise exception 'Unknown status.' using errcode = '22023';
  end if;

  if v_note is not null and char_length(v_note) > 1000 then
    raise exception 'Please keep the note under 1000 characters.' using errcode = '22023';
  end if;

  update public.chalega_order_issues
     set status = p_status,
         staff_note = coalesce(v_note, staff_note),
         updated_at = now(),
         resolved_at = case when p_status = 'resolved' then coalesce(resolved_at, now()) else null end
   where id = p_issue_id
  returning * into v_row;

  if not found then
    raise exception 'Problem report not found.' using errcode = 'P0002';
  end if;

  return v_row;
end;
$$;

revoke execute on function public.report_order_issue(text, text, text, text) from public, anon;
revoke execute on function public.admin_list_order_issues(text) from public, anon;
revoke execute on function public.admin_update_order_issue(uuid, text, text) from public, anon;
grant execute on function public.report_order_issue(text, text, text, text) to authenticated;
grant execute on function public.admin_list_order_issues(text) to authenticated;
grant execute on function public.admin_update_order_issue(uuid, text, text) to authenticated;

commit;
