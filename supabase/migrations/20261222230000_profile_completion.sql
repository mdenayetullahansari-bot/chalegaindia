-- Finish your profile: ward, age, gender and notifications. The four unlock
-- ward features, fair age groups, SOS and reminders. 50 points, once.
create or replace function public.get_my_profile_completion()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'ward', p.ward_id is not null,
    'ward_number', (select k.ward_number from public.kmc_wards k where k.ward_id = p.ward_id),
    'age', p.age,
    'gender', p.gender,
    'notifications', exists (select 1 from public.push_tokens t where t.user_id = p.id),
    'claimed', exists (select 1 from public.chalega_points_transactions x where x.transaction_key = 'profile_complete:' || p.id::text)
  )
  from public.profiles p
  where p.id = auth.uid();
$$;

create or replace function public.claim_profile_complete_bonus()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_p public.profiles%rowtype;
  v_result jsonb;
begin
  if v_me is null then
    raise exception 'Authentication required.';
  end if;
  select * into v_p from public.profiles where id = v_me;
  if not found or v_p.ward_id is null or v_p.age is null or v_p.gender is null
     or not exists (select 1 from public.push_tokens t where t.user_id = v_me) then
    raise exception 'Finish all four steps first.';
  end if;
  v_result := public.issue_internal_chalega_coins(
    v_me, 50, 'profile_complete', 'profile_complete:' || v_me::text,
    'Finished your profile', 'profile_complete');
  return coalesce((v_result ->> 'coins_awarded')::integer, 0);
end;
$$;

revoke execute on function public.get_my_profile_completion() from public, anon;
grant execute on function public.get_my_profile_completion() to authenticated;
revoke execute on function public.claim_profile_complete_bonus() from public, anon;
grant execute on function public.claim_profile_complete_bonus() to authenticated;
