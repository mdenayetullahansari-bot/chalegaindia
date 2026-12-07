-- Walking streak with one rest day a week (app: src/lib/stepStreak.ts).
--
-- Same rule as the app:
--   * today counts once it has steps; until then it doesn't break the streak;
--   * one day without steps is a rest day (not counted, streak continues) if
--     no other rest day was used in the 7 days before it;
--   * two missed days in a row end the streak.
--
-- Replaces public.chalega_step_streak from
-- 20261204100000_family_health_circle.sql. Same signature, so existing grants
-- (revoked from public, anon, authenticated) and callers are unchanged.
-- SECURITY DEFINER stays as before: family_list_members calls it for other
-- circle members, whose daily_steps rows RLS would otherwise hide. It only
-- returns a number, and EXECUTE is not granted to any client role.
-- Reads one user's steps once (at most 366 rows).

create or replace function public.chalega_step_streak(p_user_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_walked date[];
  v_days integer := 0;
  v_pending boolean := false;
  v_last_rest integer := null;
  n integer;
begin
  select coalesce(array_agg(s.step_date), '{}')
    into v_walked
    from public.daily_steps s
   where s.user_id = p_user_id
     and s.steps > 0
     and s.step_date > v_today - 366
     and s.step_date <= v_today;

  for n in 0..365 loop
    if (v_today - n) = any (v_walked) then
      v_days := v_days + 1;
      v_pending := false;
    elsif n = 0 then
      continue;
    elsif not v_pending and (v_last_rest is null or n - v_last_rest >= 7) then
      v_pending := true;
      v_last_rest := n;
    else
      exit;
    end if;
  end loop;

  return v_days;
end;
$$;

revoke all on function public.chalega_step_streak(uuid) from public, anon, authenticated;
