-- Ward vs ward: every ward against every other, every month, with no joining.
-- Ranked by average daily steps per walker (fair to small wards); a ward needs
-- 3 walkers to be ranked. A walker is anyone with steps in that ward that month.
create or replace function public.get_ward_vs_ward(p_month date default null)
returns table (
  ward_id integer,
  ward_number integer,
  ward_name text,
  walkers integer,
  total_steps bigint,
  avg_daily_steps integer,
  rank integer,
  is_mine boolean,
  month_start date
)
language sql
stable
security definer
set search_path = ''
as $$
  with bounds as (
    select date_trunc('month', coalesce(p_month, (now() at time zone 'Asia/Kolkata')::date))::date as m0
  ),
  span as (
    select m0, least((m0 + interval '1 month - 1 day')::date, (now() at time zone 'Asia/Kolkata')::date) as m1 from bounds
  ),
  per_walker as (
    select p.ward_id as wid, d.user_id, sum(d.steps)::bigint as steps
    from public.daily_steps d
    join public.profiles p on p.id = d.user_id
    cross join span s
    where p.ward_id is not null and d.step_date between s.m0 and s.m1 and d.steps > 0
    group by p.ward_id, d.user_id
  ),
  per_ward as (
    select w.wid, count(*)::integer as n, sum(w.steps)::bigint as total,
           round(avg(w.steps) / greatest((select s.m1 - s.m0 + 1 from span s), 1))::integer as avg_day
    from per_walker w group by w.wid
  ),
  ranked as (
    select pw.*, case when pw.n >= 3 then rank() over (partition by (pw.n >= 3) order by pw.avg_day desc)::integer end as rk
    from per_ward pw
  ),
  me as (select pr.ward_id as wid from public.profiles pr where pr.id = auth.uid())
  select r.wid, k.ward_number, k.name, r.n, r.total, r.avg_day, r.rk,
         r.wid = (select me.wid from me), (select s.m0 from span s)
  from ranked r
  left join public.kmc_wards k on k.ward_id = r.wid
  where r.rk <= 50 or r.wid = (select me.wid from me)
  order by r.rk nulls last, r.avg_day desc;
$$;

revoke execute on function public.get_ward_vs_ward(date) from public, anon;
grant execute on function public.get_ward_vs_ward(date) to authenticated;
