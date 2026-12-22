-- Para Bodol (পাড়া বদল): neighbours give away or swap things, no money.
--
-- An item is posted with a photo, a category and a condition, as "free" or
-- "swap" (with what the owner would like in return). Neighbours tap "I want
-- this" with a short message and their phone number. The owner picks one
-- person; only then do the two see each other's numbers. When it is handed
-- over, the owner marks it given and earns 20 Chalega Points (up to 3 a day).
--
-- Safety: no medicines, food, alcohol, tobacco, weapons or live animals
-- (the app asks posters to agree). Anyone can report an item; three reports
-- hide it until an admin looks. A person can post 5 items a day and have 30
-- available at once. Photos are public images in the bodol-photos bucket,
-- each person writing only to their own folder.
--
-- All access is through the functions below; the tables are closed.

-- Photos ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bodol-photos', 'bodol-photos', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Bodol photos: upload to own folder" on storage.objects;
create policy "Bodol photos: upload to own folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'bodol-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Bodol photos: delete own" on storage.objects;
create policy "Bodol photos: delete own"
  on storage.objects for delete to authenticated
  using (bucket_id = 'bodol-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- Tables ---------------------------------------------------------------------

create table if not exists public.bodol_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  ward_id integer,
  title text not null check (char_length(btrim(title)) between 3 and 80),
  description text not null default '' check (char_length(description) <= 500),
  category text not null check (category in ('books', 'clothes', 'kids', 'kitchen', 'furniture', 'plants', 'electronics', 'sports', 'other')),
  condition text not null check (condition in ('new', 'good', 'used')),
  mode text not null check (mode in ('free', 'swap')),
  wants text not null default '' check (char_length(wants) <= 200),
  photo_path text,
  owner_phone text not null check (owner_phone ~ '^[6-9][0-9]{9}$'),
  status text not null default 'available' check (status in ('available', 'promised', 'given', 'removed')),
  chosen_id uuid references auth.users (id) on delete set null,
  given_at timestamptz,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists bodol_items_browse_idx on public.bodol_items (status, hidden, ward_id, created_at desc);
create index if not exists bodol_items_owner_idx on public.bodol_items (owner_id, created_at desc);

create table if not exists public.bodol_requests (
  item_id uuid not null references public.bodol_items (id) on delete cascade,
  requester_id uuid not null references auth.users (id) on delete cascade,
  message text not null default '' check (char_length(message) <= 300),
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  created_at timestamptz not null default now(),
  primary key (item_id, requester_id)
);

create table if not exists public.bodol_reports (
  item_id uuid not null references public.bodol_items (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason text not null default '' check (char_length(reason) <= 300),
  created_at timestamptz not null default now(),
  primary key (item_id, reporter_id)
);

alter table public.bodol_items enable row level security;
alter table public.bodol_requests enable row level security;
alter table public.bodol_reports enable row level security;
revoke all on public.bodol_items, public.bodol_requests, public.bodol_reports from anon, authenticated;

-- Helpers --------------------------------------------------------------------

create or replace function public.bodol_short_name(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    nullif(trim(split_part(trim(p.full_name), ' ', 1) || ' ' ||
                left(nullif(split_part(trim(p.full_name), ' ', 2), ''), 1)), ''),
    'Neighbour')
  from public.profiles p where p.id = p_user_id;
$$;

create or replace function public.bodol_push(p_user_id uuid, p_title text, p_body text, p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_messages jsonb;
begin
  select jsonb_agg(jsonb_build_object(
           'to', t.token, 'title', p_title, 'body', p_body, 'sound', 'default',
           'channelId', 'orders', 'data', jsonb_build_object('url', p_url)))
    into v_messages
    from public.push_tokens t where t.user_id = p_user_id;
  if v_messages is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := v_messages,
      params := '{}'::jsonb,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb,
      timeout_milliseconds := 5000
    );
  end if;
exception when others then
  raise warning 'Bodol push skipped: %', sqlerrm;
end;
$$;

revoke execute on function public.bodol_push(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.bodol_short_name(uuid) from public, anon, authenticated;

-- Posting --------------------------------------------------------------------

create or replace function public.bodol_post_item(
  p_title text,
  p_description text,
  p_category text,
  p_condition text,
  p_mode text,
  p_wants text,
  p_photo_path text,
  p_phone text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
  v_phone text := right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 10);
begin
  if v_me is null then
    raise exception 'Authentication required.';
  end if;
  if (select count(*) from public.bodol_items where owner_id = v_me and created_at > now() - interval '1 day') >= 5 then
    raise exception 'You can post up to 5 items a day.';
  end if;
  if (select count(*) from public.bodol_items where owner_id = v_me and status in ('available', 'promised')) >= 30 then
    raise exception 'You can have up to 30 items up at once.';
  end if;
  if p_photo_path is not null and p_photo_path !~ ('^' || v_me::text || '/[A-Za-z0-9._-]+$') then
    raise exception 'Photo not valid.';
  end if;
  insert into public.bodol_items
    (owner_id, ward_id, title, description, category, condition, mode, wants, photo_path, owner_phone)
  values
    (v_me, (select ward_id from public.profiles where id = v_me), btrim(p_title), btrim(coalesce(p_description, '')),
     p_category, p_condition, p_mode, case when p_mode = 'swap' then btrim(coalesce(p_wants, '')) else '' end,
     p_photo_path, v_phone)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.bodol_remove_item(p_item_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.bodol_items set status = 'removed', updated_at = now()
  where id = p_item_id and owner_id = auth.uid() and status in ('available', 'promised');
$$;

-- Browsing -------------------------------------------------------------------

-- p_scope 'ward' (the caller's ward; all of Kolkata if no ward is set) or 'all'.
create or replace function public.bodol_list_items(p_scope text, p_category text, p_search text, p_limit integer, p_offset integer)
returns table (
  id uuid,
  title text,
  category text,
  condition text,
  mode text,
  wants text,
  photo_path text,
  ward_id integer,
  owner_name text,
  is_mine boolean,
  requested boolean,
  request_count integer,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select p.ward_id from public.profiles p where p.id = auth.uid()) as ward_id)
  select i.id, i.title, i.category, i.condition, i.mode, i.wants, i.photo_path, i.ward_id,
         public.bodol_short_name(i.owner_id), i.owner_id = auth.uid(),
         exists (select 1 from public.bodol_requests r where r.item_id = i.id and r.requester_id = auth.uid()),
         (select count(*)::integer from public.bodol_requests r where r.item_id = i.id),
         i.created_at
  from public.bodol_items i, me
  where i.status = 'available' and not i.hidden
    and (p_scope = 'all' or me.ward_id is null or i.ward_id = me.ward_id)
    and (p_category is null or i.category = p_category)
    and (coalesce(btrim(p_search), '') = '' or i.title ilike '%' || btrim(p_search) || '%'
         or i.description ilike '%' || btrim(p_search) || '%')
  order by i.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 60) offset greatest(coalesce(p_offset, 0), 0);
$$;

-- One item. Owners also get the people who asked; the chosen person and the
-- owner see each other's phone.
create or replace function public.bodol_get_item(p_item_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_item public.bodol_items%rowtype;
  v_mine boolean;
  v_result jsonb;
begin
  select * into v_item from public.bodol_items where id = p_item_id;
  if not found then
    raise exception 'Item not found.';
  end if;
  v_mine := v_item.owner_id = v_me;
  if (v_item.hidden or v_item.status = 'removed') and not v_mine then
    raise exception 'Item not found.';
  end if;

  v_result := jsonb_build_object(
    'id', v_item.id, 'title', v_item.title, 'description', v_item.description, 'category', v_item.category,
    'condition', v_item.condition, 'mode', v_item.mode, 'wants', v_item.wants, 'photo_path', v_item.photo_path,
    'ward_id', v_item.ward_id, 'status', v_item.status, 'hidden', v_item.hidden,
    'owner_name', public.bodol_short_name(v_item.owner_id), 'is_mine', v_mine,
    'created_at', v_item.created_at,
    'my_request', (select jsonb_build_object('message', r.message, 'created_at', r.created_at)
                   from public.bodol_requests r where r.item_id = v_item.id and r.requester_id = v_me),
    'chosen_is_me', v_item.chosen_id = v_me,
    'owner_phone', case when v_item.chosen_id = v_me and v_item.status in ('promised', 'given') then v_item.owner_phone end,
    'request_count', (select count(*) from public.bodol_requests r where r.item_id = v_item.id)
  );

  if v_mine then
    v_result := v_result || jsonb_build_object('requests', coalesce((
      select jsonb_agg(jsonb_build_object(
               'requester_id', r.requester_id,
               'name', public.bodol_short_name(r.requester_id),
               'message', r.message,
               'created_at', r.created_at,
               'chosen', r.requester_id = v_item.chosen_id,
               'phone', case when r.requester_id = v_item.chosen_id then r.phone end)
             order by r.created_at)
      from public.bodol_requests r where r.item_id = v_item.id), '[]'::jsonb));
  end if;
  return v_result;
end;
$$;

-- Requests -------------------------------------------------------------------

create or replace function public.bodol_request_item(p_item_id uuid, p_message text, p_phone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_item public.bodol_items%rowtype;
  v_phone text := right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 10);
  v_new boolean;
begin
  if v_me is null then
    raise exception 'Authentication required.';
  end if;
  select * into v_item from public.bodol_items where id = p_item_id;
  if not found or v_item.hidden or v_item.status <> 'available' then
    raise exception 'This item is no longer available.';
  end if;
  if v_item.owner_id = v_me then
    raise exception 'This is your own item.';
  end if;
  if (select count(*) from public.bodol_requests where requester_id = v_me and created_at > now() - interval '1 day') >= 15 then
    raise exception 'You can ask for up to 15 items a day.';
  end if;
  v_new := not exists (select 1 from public.bodol_requests where item_id = p_item_id and requester_id = v_me);
  insert into public.bodol_requests (item_id, requester_id, message, phone)
  values (p_item_id, v_me, btrim(coalesce(p_message, '')), v_phone)
  on conflict (item_id, requester_id) do update set message = excluded.message, phone = excluded.phone;
  if v_new then
    perform public.bodol_push(v_item.owner_id, 'Someone wants your ' || v_item.title,
      public.bodol_short_name(v_me) || ' asked for it on Para Bodol. Tap to choose who gets it.',
      '/bodol-item?id=' || v_item.id);
  end if;
end;
$$;

create or replace function public.bodol_cancel_request(p_item_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.bodol_requests where item_id = p_item_id and requester_id = auth.uid();
  update public.bodol_items set chosen_id = null, status = 'available', updated_at = now()
  where id = p_item_id and chosen_id = auth.uid() and status = 'promised';
end;
$$;

-- Owner picks who gets it (or null to undo the choice).
create or replace function public.bodol_choose(p_item_id uuid, p_requester_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.bodol_items%rowtype;
begin
  select * into v_item from public.bodol_items where id = p_item_id and owner_id = auth.uid() for update;
  if not found or v_item.status not in ('available', 'promised') then
    raise exception 'Item not found.';
  end if;
  if p_requester_id is null then
    update public.bodol_items set chosen_id = null, status = 'available', updated_at = now() where id = p_item_id;
    return;
  end if;
  if not exists (select 1 from public.bodol_requests where item_id = p_item_id and requester_id = p_requester_id) then
    raise exception 'That person has not asked for this item.';
  end if;
  update public.bodol_items set chosen_id = p_requester_id, status = 'promised', updated_at = now() where id = p_item_id;
  perform public.bodol_push(p_requester_id, 'It’s yours: ' || v_item.title,
    public.bodol_short_name(v_item.owner_id) || ' chose you on Para Bodol. Tap to see their number and meet.',
    '/bodol-item?id=' || v_item.id);
end;
$$;

create or replace function public.bodol_mark_given(p_item_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_item public.bodol_items%rowtype;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_points integer := 0;
begin
  select * into v_item from public.bodol_items where id = p_item_id and owner_id = v_me for update;
  if not found or v_item.status <> 'promised' or v_item.chosen_id is null then
    raise exception 'Choose who gets it first.';
  end if;
  update public.bodol_items set status = 'given', given_at = now(), updated_at = now() where id = p_item_id;

  if (select count(*) from public.bodol_items
      where owner_id = v_me and status = 'given' and (given_at at time zone 'Asia/Kolkata')::date = v_today) <= 3 then
    perform public.issue_internal_chalega_coins(
      v_me, 20, 'bodol_gift', 'bodol_gift:' || p_item_id::text,
      'Gave away on Para Bodol: ' || v_item.title, 'bodol_gift');
    v_points := 20;
  end if;
  return jsonb_build_object('points', v_points);
end;
$$;

-- My posts and my requests.
create or replace function public.bodol_my_activity()
returns table (
  id uuid,
  title text,
  photo_path text,
  status text,
  role text,
  request_count integer,
  chosen_is_me boolean,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.title, i.photo_path, i.status, 'owner'::text,
         (select count(*)::integer from public.bodol_requests r where r.item_id = i.id), false, i.created_at
  from public.bodol_items i
  where i.owner_id = auth.uid() and i.status <> 'removed'
  union all
  select i.id, i.title, i.photo_path, i.status, 'requester'::text, 0, i.chosen_id = auth.uid(), r.created_at
  from public.bodol_requests r join public.bodol_items i on i.id = r.item_id
  where r.requester_id = auth.uid() and i.status <> 'removed' and not i.hidden
  order by 8 desc
  limit 100;
$$;

-- Reports and admin ----------------------------------------------------------

create or replace function public.bodol_report_item(p_item_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;
  insert into public.bodol_reports (item_id, reporter_id, reason)
  values (p_item_id, auth.uid(), left(btrim(coalesce(p_reason, '')), 300))
  on conflict do nothing;
  update public.bodol_items set hidden = true, updated_at = now()
  where id = p_item_id and (select count(*) from public.bodol_reports where item_id = p_item_id) >= 3;
end;
$$;

create or replace function public.bodol_admin_reported()
returns table (
  id uuid,
  title text,
  description text,
  photo_path text,
  owner_name text,
  hidden boolean,
  status text,
  reports integer,
  reasons text[],
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admins only.';
  end if;
  return query
  select i.id, i.title, i.description, i.photo_path, public.bodol_short_name(i.owner_id), i.hidden, i.status,
         (select count(*)::integer from public.bodol_reports r where r.item_id = i.id),
         (select array_agg(r.reason) from public.bodol_reports r where r.item_id = i.id and r.reason <> ''),
         i.created_at
  from public.bodol_items i
  where i.hidden or exists (select 1 from public.bodol_reports r where r.item_id = i.id)
  order by i.hidden desc, i.updated_at desc
  limit 100;
end;
$$;

-- Admin: keep it hidden and removed, or clear the reports and show it again.
create or replace function public.bodol_admin_decide(p_item_id uuid, p_remove boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then
    raise exception 'Admins only.';
  end if;
  if p_remove then
    update public.bodol_items set hidden = true, status = 'removed', updated_at = now() where id = p_item_id;
  else
    delete from public.bodol_reports where item_id = p_item_id;
    update public.bodol_items set hidden = false, updated_at = now() where id = p_item_id;
  end if;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'bodol_post_item(text, text, text, text, text, text, text, text)',
    'bodol_remove_item(uuid)',
    'bodol_list_items(text, text, text, integer, integer)',
    'bodol_get_item(uuid)',
    'bodol_request_item(uuid, text, text)',
    'bodol_cancel_request(uuid)',
    'bodol_choose(uuid, uuid)',
    'bodol_mark_given(uuid)',
    'bodol_my_activity()',
    'bodol_report_item(uuid, text)',
    'bodol_admin_reported()',
    'bodol_admin_decide(uuid, boolean)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
