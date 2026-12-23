-- Ward ambassadors review Para Bodol reports in their own ward.
-- They can hide a reported item at once, or note that it looks fine.
-- Only an admin removes an item for good or shows a hidden one again, and
-- the admin sees each ambassador's note in Admin, Para Bodol.

create table if not exists public.bodol_ambassador_reviews (
  item_id uuid primary key references public.bodol_items (id) on delete cascade,
  ambassador_id uuid not null references auth.users (id) on delete cascade,
  verdict text not null check (verdict in ('hide', 'ok')),
  note text not null default '' check (char_length(note) <= 200),
  updated_at timestamptz not null default now()
);
alter table public.bodol_ambassador_reviews enable row level security;
revoke all on public.bodol_ambassador_reviews from anon, authenticated;

create or replace function public.ambassador_bodol_reported()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ward integer;
begin
  if auth.uid() is null then raise exception 'Authentication required.'; end if;
  select ward_id into v_ward from public.ward_ambassadors where user_id = auth.uid() and status = 'active';
  if v_ward is null then raise exception 'Only an active ward ambassador can review reports.'; end if;
  return coalesce((
    select jsonb_agg(x order by x.hidden desc, x.created_at desc) from (
      select i.id, i.title, i.description, i.photo_path, public.bodol_short_name(i.owner_id) as owner_name,
             i.hidden, i.created_at,
             (select count(*) from public.bodol_reports r where r.item_id = i.id) as reports,
             coalesce((select array_agg(r.reason) from public.bodol_reports r where r.item_id = i.id and r.reason <> ''), '{}') as reasons,
             v.verdict, v.note
        from public.bodol_items i
        left join public.bodol_ambassador_reviews v on v.item_id = i.id
       where i.ward_id = v_ward and i.status <> 'removed'
         and (i.hidden or exists (select 1 from public.bodol_reports r where r.item_id = i.id))
       limit 50
    ) x), '[]'::jsonb);
end;
$$;

create or replace function public.ambassador_bodol_review(p_item_id uuid, p_verdict text, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ward integer;
begin
  if auth.uid() is null then raise exception 'Authentication required.'; end if;
  if p_verdict not in ('hide', 'ok') then raise exception 'Choose hide or looks fine.'; end if;
  select ward_id into v_ward from public.ward_ambassadors where user_id = auth.uid() and status = 'active';
  if v_ward is null then raise exception 'Only an active ward ambassador can review reports.'; end if;
  if not exists (select 1 from public.bodol_items where id = p_item_id and ward_id = v_ward and status <> 'removed') then
    raise exception 'That item is not in your ward.';
  end if;
  insert into public.bodol_ambassador_reviews (item_id, ambassador_id, verdict, note)
  values (p_item_id, auth.uid(), p_verdict, left(btrim(coalesce(p_note, '')), 200))
  on conflict (item_id) do update
    set ambassador_id = excluded.ambassador_id, verdict = excluded.verdict, note = excluded.note, updated_at = now();
  if p_verdict = 'hide' then
    update public.bodol_items set hidden = true, updated_at = now() where id = p_item_id;
  end if;
end;
$$;

create or replace function public.bodol_admin_ambassador_notes()
returns table (item_id uuid, verdict text, note text, ambassador_name text, updated_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_chalega_admin() then raise exception 'Admins only.'; end if;
  return query
  select v.item_id, v.verdict, v.note, public.bodol_short_name(v.ambassador_id), v.updated_at
    from public.bodol_ambassador_reviews v;
end;
$$;

-- Admin decision now also clears the ambassador's note.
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
  delete from public.bodol_ambassador_reviews where item_id = p_item_id;
end;
$$;

revoke execute on function public.ambassador_bodol_reported() from public, anon;
revoke execute on function public.ambassador_bodol_review(uuid, text, text) from public, anon;
revoke execute on function public.bodol_admin_ambassador_notes() from public, anon;
grant execute on function public.ambassador_bodol_reported() to authenticated;
grant execute on function public.ambassador_bodol_review(uuid, text, text) to authenticated;
grant execute on function public.bodol_admin_ambassador_notes() to authenticated;
