-- Auto-enrolled competitions: everyone eligible takes part without tapping
-- Join; their phone-counted daily steps become results automatically.
-- Ward competitions are visible only to residents of that ward.
-- A minimum total keeps a lone entrant in a group from winning by default.

alter table public.competitions
  add column if not exists auto_enrol boolean not null default false,
  add column if not exists min_total_steps integer not null default 0 check (min_total_steps >= 0);

-- Ward-scoped competitions: only that ward (and admins) can see them.
drop policy if exists "Authenticated users can view competitions" on public.competitions;
create policy "Authenticated users can view competitions"
  on public.competitions for select to authenticated
  using (
    scope = 'global'
    or ward_id = (select p.ward_id from public.profiles p where p.id = (select auth.uid()))
    or (select public.is_chalega_admin())
  );

-- Copy eligible users' daily steps into auto-enrol competitions.
create or replace function public.sync_auto_competitions()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  v_rows integer := 0;
  v_n integer;
begin
  for c in
    select co.id, co.scope, co.ward_id, co.starts_at, co.ends_at,
           cat.gender as cat_gender, cat.age_min, cat.age_max, co.category_id
    from public.competitions co
    left join public.competition_categories cat on cat.id = co.category_id
    where co.auto_enrol
      and co.status in ('active', 'closed')
      and co.starts_at <= now()
  loop
    with eligible as (
      select p.id as user_id
      from public.profiles p
      where (c.scope <> 'ward' or p.ward_id = c.ward_id)
        and (c.category_id is null or (
              p.age is not null and p.gender is not null
              and lower(p.gender) = lower(c.cat_gender)
              and p.age >= c.age_min
              and (c.age_max is null or p.age <= c.age_max)))
    ),
    days as (
      select ds.user_id, ds.step_date, ds.steps
      from public.daily_steps ds
      join eligible e on e.user_id = ds.user_id
      where ds.step_date >= (c.starts_at at time zone 'Asia/Kolkata')::date
        and ds.step_date <  (c.ends_at   at time zone 'Asia/Kolkata')::date
        and ds.steps > 0 and ds.steps <= 200000
    ),
    joined as (
      insert into public.competition_participants (competition_id, user_id, status)
      select distinct c.id, d.user_id, 'active' from days d
      on conflict (competition_id, user_id) do nothing
      returning 1
    )
    insert into public.competition_results (competition_id, user_id, result_date, verified_steps, status, verification_source, verified_at)
    select c.id, d.user_id, d.step_date, d.steps, 'qualified', 'daily_steps', now()
    from days d
    where not exists (
      select 1 from public.competition_participants cp
      where cp.competition_id = c.id and cp.user_id = d.user_id and cp.status <> 'active')
    on conflict (competition_id, user_id, result_date) do update
      set verified_steps = excluded.verified_steps,
          status = 'qualified',
          verification_source = 'daily_steps',
          verified_at = now(),
          updated_at = now()
      where public.competition_results.status in ('pending', 'qualified')
        and public.competition_results.verified_steps is distinct from excluded.verified_steps
           or public.competition_results.status = 'pending';
    get diagnostics v_n = row_count;
    v_rows := v_rows + v_n;
  end loop;
  return v_rows;
end;
$$;

revoke execute on function public.sync_auto_competitions() from public, anon, authenticated;

-- Podium respects the minimum total (monthly) or minimum day (daily).
create or replace function public.confirm_competition_winners(p_competition_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_winner_id uuid;
  v_rules_version text;
  v_competition_type text;
  v_ranked_count integer;
  v_min integer;
begin
  if not exists (select 1 from public.competitions where id=p_competition_id and status='under_review') then
    raise exception 'Competition must be under_review before confirmation.';
  end if;
  select rules_version,competition_type,min_total_steps into v_rules_version,v_competition_type,v_min
  from public.competitions where id=p_competition_id;

  if v_rules_version='ward-championship-v1' then
    perform public.calculate_ward_competition_results(p_competition_id);
    select count(*) into v_ranked_count
    from public.ward_competition_results
    where competition_id=p_competition_id and status='qualified' and rank is not null;
    if v_ranked_count=0 then raise exception 'Ward championship has no qualified ward results to confirm.'; end if;

    insert into public.ward_competition_prizes(competition_id,rank,reward_type,points_amount,status)
    select c.id,v.rank,'chalega_points',
      case v.rank when 1 then c.first_place_points when 2 then c.second_place_points when 3 then c.third_place_points end,
      'available'
    from public.competitions c cross join (values(1),(2),(3)) v(rank)
    where c.id=p_competition_id on conflict(competition_id,rank) do nothing;

    insert into public.ward_competition_winners(
      competition_id,ward_id,prize_id,rank,verified_steps,active_participants,status
    )
    select wr.competition_id,wr.ward_id,wp.id,wr.rank,wr.verified_steps::bigint,wr.active_participants,'reward_pending'
    from public.ward_competition_results wr
    join public.ward_competition_prizes wp on wp.competition_id=wr.competition_id and wp.rank=wr.rank
    where wr.competition_id=p_competition_id and wr.status='qualified' and wr.rank in(1,2,3)
    on conflict(competition_id,rank) do nothing;

    if not exists(select 1 from public.ward_competition_winners where competition_id=p_competition_id and status='reward_pending') then
      raise exception 'No ward championship podium could be created.';
    end if;

    update public.ward_competition_prizes set status='awarded'
    where competition_id=p_competition_id
      and rank in(select rank from public.ward_competition_winners where competition_id=p_competition_id);

    update public.competitions set status='confirmed',updated_at=now()
    where id=p_competition_id and status='under_review';
    return;
  end if;

  insert into public.competition_prizes(competition_id,rank,reward_type,points_amount,status)
  select c.id,v.rank,'chalega_points',
    case v.rank when 1 then c.first_place_points when 2 then c.second_place_points when 3 then c.third_place_points end,
    'available'
  from public.competitions c cross join (values(1),(2),(3)) v(rank)
  where c.id=p_competition_id on conflict(competition_id,rank) do nothing;

  if v_competition_type='monthly' then
    insert into public.competition_winners(competition_id,user_id,prize_id,rank,verified_steps,status)
    with user_totals as(
      select r.user_id,sum(r.verified_steps)::bigint total_verified_steps,min(r.created_at) first_result_at
      from public.competition_results r where r.competition_id=p_competition_id and r.status='qualified' group by r.user_id
      having sum(r.verified_steps) >= coalesce(v_min,0)
    ), podium as(
      select user_id,row_number() over(order by total_verified_steps desc,first_result_at asc,user_id asc)::integer calculated_rank,total_verified_steps from user_totals
    )
    select p_competition_id,p.user_id,cp.id,p.calculated_rank,p.total_verified_steps::integer,'reward_pending'
    from podium p join public.competition_prizes cp on cp.competition_id=p_competition_id and cp.rank=p.calculated_rank
    where p.calculated_rank in(1,2,3) on conflict(competition_id,rank) do nothing;
  else
    insert into public.competition_winners(competition_id,user_id,prize_id,rank,verified_steps,status)
    select r.competition_id,r.user_id,cp.id,r.rank,r.verified_steps,'reward_pending'
    from public.competition_results r join public.competition_prizes cp on cp.competition_id=r.competition_id and cp.rank=r.rank
    where r.competition_id=p_competition_id and r.status='qualified' and r.rank in(1,2,3)
      and r.verified_steps >= coalesce(v_min,0)
    on conflict(competition_id,rank) do nothing;
  end if;

  for v_winner_id in select id from public.competition_winners where competition_id=p_competition_id and status='reward_pending' order by rank loop
    perform public.issue_competition_reward(v_winner_id);
  end loop;
  update public.competitions set status='confirmed',updated_at=now() where id=p_competition_id and status='under_review';
end;
$function$;

-- Run every 15 minutes.
select cron.unschedule('chalega-sync-auto-competitions')
where exists (select 1 from cron.job where jobname = 'chalega-sync-auto-competitions');
select cron.schedule('chalega-sync-auto-competitions', '*/15 * * * *', 'select public.sync_auto_competitions();');
