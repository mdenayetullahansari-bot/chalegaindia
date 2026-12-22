-- Elder SOS: one press alerts the rest of the person's family circle.
--
-- send_sos_alert saves the alert (with location if the phone had it) and
-- pushes "SOS from <name>" to every other circle member's phones through
-- Expo's push service, the same way order updates are sent. Tapping it opens
-- /sos-alerts, which shows the alert and a map link. One alert a minute at
-- most. The app also offers to call 112, India's emergency number: Chalega
-- is not an emergency service.

create table if not exists public.sos_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  circle_id uuid references public.chalega_family_circles (id) on delete set null,
  latitude double precision,
  longitude double precision,
  accuracy_m double precision,
  created_at timestamptz not null default now()
);

create index if not exists sos_alerts_circle_idx on public.sos_alerts (circle_id, created_at desc);

alter table public.sos_alerts enable row level security;
revoke all on public.sos_alerts from anon, authenticated;

create or replace function public.send_sos_alert(
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_m double precision
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_circle uuid;
  v_name text;
  v_messages jsonb;
  v_family integer := 0;
  v_phones integer := 0;
begin
  if v_user is null then
    raise exception 'Authentication required.';
  end if;

  if exists (select 1 from public.sos_alerts where user_id = v_user and created_at > now() - interval '1 minute') then
    raise exception 'An SOS was sent less than a minute ago.';
  end if;

  select m.circle_id into v_circle from public.chalega_family_circle_members m where m.user_id = v_user;
  select coalesce(nullif(trim(p.full_name), ''), 'A family member') into v_name from public.profiles p where p.id = v_user;

  insert into public.sos_alerts (user_id, circle_id, latitude, longitude, accuracy_m)
  values (
    v_user, v_circle,
    case when p_latitude between -90 and 90 then p_latitude end,
    case when p_longitude between -180 and 180 then p_longitude end,
    p_accuracy_m
  );

  if v_circle is null then
    return jsonb_build_object('family', 0, 'phones', 0);
  end if;

  select count(*)::integer into v_family
  from public.chalega_family_circle_members m
  where m.circle_id = v_circle and m.user_id <> v_user;

  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', 'SOS from ' || coalesce(v_name, 'a family member'),
           'body', 'They pressed SOS in Chalega. Call them now. Tap to see where they are.',
           'sound', 'default',
           'priority', 'high',
           'channelId', 'orders',
           'data', jsonb_build_object('url', '/sos-alerts'))),
         count(*)::integer
    into v_messages, v_phones
    from public.push_tokens t
    join public.chalega_family_circle_members m on m.user_id = t.user_id
   where m.circle_id = v_circle and m.user_id <> v_user;

  if v_messages is not null then
    begin
      perform net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        body := v_messages,
        params := '{}'::jsonb,
        headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb,
        timeout_milliseconds := 5000
      );
    exception when others then
      raise warning 'SOS push failed: %', sqlerrm;
      v_phones := 0;
    end;
  end if;

  return jsonb_build_object('family', v_family, 'phones', coalesce(v_phones, 0));
end;
$$;

-- SOS alerts from the caller's family circle in the last 24 hours, newest first.
create or replace function public.get_family_sos_alerts()
returns table (
  id uuid,
  name text,
  is_me boolean,
  latitude double precision,
  longitude double precision,
  accuracy_m double precision,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, coalesce(nullif(trim(p.full_name), ''), 'Family member'), a.user_id = auth.uid(),
         a.latitude, a.longitude, a.accuracy_m, a.created_at
  from public.sos_alerts a
  left join public.profiles p on p.id = a.user_id
  where a.created_at > now() - interval '24 hours'
    and (
      a.user_id = auth.uid()
      or a.circle_id = (select m.circle_id from public.chalega_family_circle_members m where m.user_id = auth.uid())
    )
  order by a.created_at desc
  limit 20;
$$;

revoke execute on function public.send_sos_alert(double precision, double precision, double precision) from public, anon;
revoke execute on function public.get_family_sos_alerts() from public, anon;
grant execute on function public.send_sos_alert(double precision, double precision, double precision) to authenticated;
grant execute on function public.get_family_sos_alerts() to authenticated;
