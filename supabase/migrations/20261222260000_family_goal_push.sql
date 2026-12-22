-- When someone crosses their daily step goal, tell their family circle once:
-- "Enayet reached 8,000 steps today". Only when that person's family sharing
-- is on. Runs after the step row is saved and never blocks the save.
create or replace function public.notify_family_goal_reached()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_goal integer;
  v_name text;
  v_messages jsonb;
begin
  if new.step_date <> (now() at time zone 'Asia/Kolkata')::date then
    return new;
  end if;
  select coalesce(nullif(p.daily_step_goal, 0), 4000),
         coalesce(nullif(split_part(btrim(p.full_name), ' ', 1), ''), 'Your family member')
    into v_goal, v_name
    from public.profiles p where p.id = new.user_id;
  if v_goal is null or new.steps < v_goal
     or (tg_op = 'UPDATE' and coalesce(old.steps, 0) >= v_goal) then
    return new;
  end if;

  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', v_name || ' reached the step goal 🎉',
           'body', v_name || ' walked ' || to_char(new.steps, 'FM999,999') || ' steps today. Send a Shabash!',
           'sound', 'default', 'channelId', 'orders',
           'data', jsonb_build_object('url', '/family-circle')))
    into v_messages
    from public.chalega_family_circle_members me
    join public.chalega_family_circle_members other
      on other.circle_id = me.circle_id and other.user_id <> me.user_id
    join public.push_tokens t on t.user_id = other.user_id
   where me.user_id = new.user_id and me.sharing;

  if v_messages is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := v_messages,
      params := '{}'::jsonb,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb,
      timeout_milliseconds := 5000
    );
  end if;
  return new;
exception when others then
  raise warning 'Family goal push skipped: %', sqlerrm;
  return new;
end;
$$;

revoke execute on function public.notify_family_goal_reached() from public, anon, authenticated;

drop trigger if exists daily_steps_family_goal on public.daily_steps;
create trigger daily_steps_family_goal
  after insert or update of steps on public.daily_steps
  for each row execute function public.notify_family_goal_reached();
