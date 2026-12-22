-- Chalega fitness check: a 6-minute walk. Steps per minute (cadence) give a
-- level; 100 steps a minute is moderate intensity (Tudor-Locke et al. 2018).
create table if not exists public.fitness_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  steps integer not null check (steps between 0 and 1500),
  duration_s integer not null check (duration_s between 60 and 900),
  cadence integer not null check (cadence between 0 and 250),
  level text not null check (level in ('gentle', 'steady', 'active', 'brisk', 'strong')),
  goal_set integer check (goal_set between 1000 and 50000),
  created_at timestamptz not null default now()
);

create index if not exists fitness_checks_user_idx on public.fitness_checks (user_id, created_at desc);
alter table public.fitness_checks enable row level security;
revoke all on public.fitness_checks from anon, authenticated;

create or replace function public.save_fitness_check(p_steps integer, p_duration_s integer, p_goal_set integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_cadence integer;
  v_level text;
  v_id uuid;
begin
  if v_me is null then
    raise exception 'Authentication required.';
  end if;
  if (select count(*) from public.fitness_checks where user_id = v_me and created_at > now() - interval '1 day') >= 3 then
    raise exception 'You can do the check up to 3 times a day.';
  end if;
  v_cadence := round(p_steps * 60.0 / greatest(p_duration_s, 1));
  v_level := case when v_cadence >= 120 then 'strong' when v_cadence >= 100 then 'brisk'
                  when v_cadence >= 90 then 'active' when v_cadence >= 70 then 'steady' else 'gentle' end;
  insert into public.fitness_checks (user_id, steps, duration_s, cadence, level, goal_set)
  values (v_me, p_steps, p_duration_s, v_cadence, v_level, p_goal_set)
  returning id into v_id;
  if p_goal_set is not null then
    update public.profiles set daily_step_goal = p_goal_set where id = v_me;
  end if;
  return jsonb_build_object('id', v_id, 'cadence', v_cadence, 'level', v_level);
end;
$$;

create or replace function public.get_my_fitness_checks()
returns table (id uuid, steps integer, duration_s integer, cadence integer, level text, goal_set integer, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select f.id, f.steps, f.duration_s, f.cadence, f.level, f.goal_set, f.created_at
  from public.fitness_checks f
  where f.user_id = auth.uid()
  order by f.created_at desc
  limit 12;
$$;

revoke execute on function public.save_fitness_check(integer, integer, integer) from public, anon;
grant execute on function public.save_fitness_check(integer, integer, integer) to authenticated;
revoke execute on function public.get_my_fitness_checks() from public, anon;
grant execute on function public.get_my_fitness_checks() to authenticated;
