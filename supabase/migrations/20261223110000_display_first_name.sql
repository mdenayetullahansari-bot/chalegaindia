-- "Md Javed" showed as "Md". First name for display, skipping common prefixes
-- (Md, Mohd, Sk, Dr, Smt and the like). Used where ambassadors are listed.
create or replace function public.display_first_name(p_full text, p_fallback text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    (select w from unnest(regexp_split_to_array(btrim(coalesce(p_full, '')), '\s+')) with ordinality as t(w, i)
      where w <> '' and lower(regexp_replace(w, '\.$', '')) not in
            ('md', 'mohd', 'mohammad', 'mohammed', 'muhammad', 'sk', 'sheikh', 'shaikh', 'dr', 'mr', 'mrs', 'ms', 'smt', 'sri', 'shri')
      order by i limit 1),
    nullif(split_part(btrim(coalesce(p_full, '')), ' ', 1), ''),
    p_fallback);
$$;
grant execute on function public.display_first_name(text, text) to authenticated;

-- Use it in every function that showed the first word of a name.
do $$
declare
  r record;
  v_def text;
  v_new text;
begin
  for r in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and p.proname <> 'display_first_name'
  loop
    v_def := pg_get_functiondef(r.oid);
    v_new := regexp_replace(v_def,
      'split_part\(coalesce\(nullif\(btrim\((\w+)\.full_name\), ''''\), (''[^'']*'')\), '' '', 1\)',
      'public.display_first_name(\1.full_name, \2)', 'g');
    v_new := regexp_replace(v_new,
      'coalesce\(nullif\(split_part\(btrim\((\w+)\.full_name\), '' '', 1\), ''''\), (''[^'']*'')\)',
      'public.display_first_name(\1.full_name, \2)', 'g');
    if v_new <> v_def then
      execute v_new;
      raise notice 'updated %', r.oid::regprocedure;
    end if;
  end loop;
end;
$$;
