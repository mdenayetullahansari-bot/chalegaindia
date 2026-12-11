\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
create table if not exists public._results (n serial, test text, ok boolean, detail text);
grant all on public._results to authenticated; grant usage on sequence public._results_n_seq to authenticated;
create or replace function public._check(t text, cond boolean, d text default null) returns void language sql as $$ insert into public._results(test, ok, detail) values (t, coalesce(cond,false), d) $$;
grant execute on function public._check(text, boolean, text) to authenticated;
create or replace function public._expect_error(t text, q text, phrase text) returns void language plpgsql as $$
begin
  execute q;
  perform public._check(t, false, 'no error raised');
exception when others then
  perform public._check(t, position(lower(phrase) in lower(sqlerrm)) > 0, sqlerrm);
end $$;
grant execute on function public._expect_error(text, text, text) to authenticated;

\set A   '00000000-0000-0000-0000-00000000000a'
\set B   '00000000-0000-0000-0000-00000000000b'
\set C   '00000000-0000-0000-0000-00000000000c'
\set G   '00000000-0000-0000-0000-00000000000d'
\set ADM '00000000-0000-0000-0000-00000000000e'
\set KID '00000000-0000-0000-0000-00000000000f'
\set NOWARD '00000000-0000-0000-0000-000000000010'

set role authenticated;

-- 1. Locked down
select pg_temp.as_user(:'A');
select public._expect_error('no direct read of check-ins', 'select * from public.chalega_parikrama_checkins', 'permission denied');
select public._expect_error('no direct write of pandals', $q$insert into public.chalega_parikrama_pandals(year,name_en,name_bn,ward_id,lat,lng) values (2027,'x1','x1',54,22.51,88.35)$q$, 'permission denied');
select public._expect_error('code helper not callable', 'select public.chalega_parikrama_new_code()', 'permission denied');

-- 2. 2027 dates as seeded: joining not open yet (today is Dec 2026)
select public._expect_error('joining not open before Mahalaya', 'select public.parikrama_join(2027)', 'Joining opens on 29 Sep 2027');

-- 3. Admin sets dry-run dates (today) and adds pandals; non-admin cannot
select public._expect_error('non-admin cannot set dates', $q$select public.admin_parikrama_set_dates(2027, current_date, current_date, current_date)$q$, 'admin access');
select pg_temp.as_user(:'ADM');
select public.admin_parikrama_set_dates(2027, (now() at time zone 'Asia/Kolkata')::date, (now() at time zone 'Asia/Kolkata')::date, (now() at time zone 'Asia/Kolkata')::date + 1);
create temp table pd (k text, id uuid);
insert into pd select 'p1', public.admin_parikrama_save_pandal(null, 2027, 'Pandal One', 'প্যান্ডেল এক', 22.5150, 88.3500);
insert into pd select 'p2', public.admin_parikrama_save_pandal(null, 2027, 'Pandal Two', 'প্যান্ডেল দুই', 22.5240, 88.3500);  -- 1 km north
insert into pd select 'p3', public.admin_parikrama_save_pandal(null, 2027, 'Pandal Three', 'প্যান্ডেল তিন', 22.5160, 88.3500); -- 111 m from p1
select public._expect_error('pandal pin outside KMC refused', $q$select public.admin_parikrama_save_pandal(null, 2027, 'Far', 'Far', 22.70, 88.25)$q$, 'outside the KMC');
select public._check('pandal ward set from pin', (select count(*) = 3 from public.parikrama_pandals_near(2027, 22.5150, 88.3500) where ward_id = 54));

-- 4. Joining
select pg_temp.as_user(:'G');
select public._expect_error('guest cannot join', 'select public.parikrama_join(2027)', 'create an account');
select pg_temp.as_user(:'NOWARD');
select public._expect_error('no ward on profile refused', 'select public.parikrama_join(2027)', 'set your ward first');
select pg_temp.as_user(:'A'); select public.parikrama_join(2027);
select public.parikrama_join(2027);  -- twice is fine
select public._check('joined, ward 54 on card', (select joined and ward_id = 54 and visited = 0 from public.parikrama_my_card(2027)));

-- 5. Check-in rules
select public._expect_error('too far from pandal refused',
  format($q$select * from public.parikrama_check_in(%L, 22.5170, 88.3500, 20)$q$, (select id from pd where k='p1')), 'within 150 m');
select public._expect_error('poor accuracy refused',
  format($q$select * from public.parikrama_check_in(%L, 22.5150, 88.3500, 150)$q$, (select id from pd where k='p1')), 'not accurate enough');
select pg_temp.as_user(:'B');
select public._expect_error('not joined refused',
  format($q$select * from public.parikrama_check_in(%L, 22.5150, 88.3500, 20)$q$, (select id from pd where k='p1')), 'Join Pujo Parikrama first');
select pg_temp.as_user(:'A');
create temp table ci1 as select * from public.parikrama_check_in((select id from pd where k='p1'), 22.5151, 88.3501, 20);
select public._check('first check-in gives 10 points', (select points = 10 and visited_total = 1 from ci1));
select public._expect_error('same pandal twice refused',
  format($q$select * from public.parikrama_check_in(%L, 22.5150, 88.3500, 20)$q$, (select id from pd where k='p1')), 'already checked in');
select public._expect_error('1 km in seconds refused (speed rule)',
  format($q$select * from public.parikrama_check_in(%L, 22.5240, 88.3500, 20)$q$, (select id from pd where k='p2')), 'quicker than walking');
reset role;
-- simulate 10 minutes passing (1 km at 7 km/h needs ~8.6 min)
update public.chalega_parikrama_checkins set checked_in_at = now() - interval '10 minutes' where user_id = :'A'::uuid;
set role authenticated; select pg_temp.as_user(:'A');
create temp table ci2 as select * from public.parikrama_check_in((select id from pd where k='p2'), 22.5240, 88.3500, 20);
select public._check('after walking time, 1 km hop accepted', (select points = 10 and visited_total = 2 from ci2));
reset role;
select public._check('points credited to profile (20)', (select points = 20 from public.profiles where id = :'A'::uuid));
select public._check('ledger has 2 parikrama rows with unique keys', (select count(*) = 2 and count(distinct transaction_key) = 2 from public.chalega_points_transactions where transaction_type = 'parikrama_checkin' and user_id = :'A'::uuid));
select public._check('no coordinates stored on check-ins', (select count(*) = 0 from information_schema.columns where table_name = 'chalega_parikrama_checkins' and column_name in ('lat','lng')));

-- 6. Daily points cap (100) and daily check-in cap (25), using many pandals 100 m apart
set role authenticated; select pg_temp.as_user(:'ADM');
do $$ begin for i in 1..30 loop perform public.admin_parikrama_save_pandal(null, 2027, 'Lane ' || i, 'গলি ' || i, 22.5010 + i * 0.0009, 88.3450); end loop; end $$;
reset role;
-- C joins and checks in 25 times, with time backdated so the speed rule allows each
set role authenticated; select pg_temp.as_user(:'C'); select public.parikrama_join(2027);
reset role;
do $$
declare r record; i int := 0;
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
  for r in select id, lat, lng from public.chalega_parikrama_pandals where name_en like 'Lane %' order by lat loop
    i := i + 1;
    exit when i > 26;
    -- now() is fixed inside this block, so move all earlier check-ins back
    -- 2 minutes (100 m at 7 km/h needs about 51 seconds).
    update public.chalega_parikrama_checkins set checked_in_at = checked_in_at - interval '2 minutes'
     where user_id = '00000000-0000-0000-0000-00000000000c';
    begin
      perform public.parikrama_check_in(r.id, r.lat, r.lng, 15);
    exception when others then
      perform public._check('check-in ' || i || ' refused', i = 26 and sqlerrm like '%25 pandals today%', sqlerrm);
    end;
  end loop;
end $$;
select public._check('25 check-ins counted', (select count(*) = 25 from public.chalega_parikrama_checkins where user_id = :'C'::uuid));
select public._check('points capped at 100 for the day', (select points = 100 from public.profiles where id = :'C'::uuid), (select points::text from public.profiles where id = :'C'::uuid));
select public._check('later check-ins recorded with 0 points', (select count(*) = 15 from public.chalega_parikrama_checkins where user_id = :'C'::uuid and points = 0));

-- 7. Teams
set role authenticated; select pg_temp.as_user(:'A');
create temp table tc as select public.parikrama_create_team(2027, '  Lake Para Walkers ') as code;
select public._check('team code is 6 easy characters', (select code ~ '^[A-HJ-NP-Z2-9]{6}$' from tc), (select code from tc));
select public._expect_error('short team name refused', $q$select public.parikrama_create_team(2027, 'ab')$q$, '3 to 40');
select pg_temp.as_user(:'C');
select public._check('joining by code (any case) works', (select public.parikrama_join_team(2027, lower((select code from tc)))) = 'Lake Para Walkers');
select public._expect_error('wrong code refused', $q$select public.parikrama_join_team(2027, 'ZZZZZZ')$q$, 'No team has this code');
select public._check('card shows team, pending', (select team_name = 'Lake Para Walkers' and team_status = 'pending' from public.parikrama_my_card(2027)));

-- 8. Boards: thresholds, approval, minors excluded
select pg_temp.as_user(:'B'); select public.parikrama_join(2027); select public.parikrama_join_team(2027, (select code from tc));
select pg_temp.as_user(:'KID'); select public.parikrama_join(2027); select public.parikrama_join_team(2027, (select code from tc));
select pg_temp.as_user(:'A');
select public._check('ward 54 on board (3 adults)', (select count(*) = 1 from public.parikrama_boards(2027) where board = 'ward' and ward_id = 54));
select public._check('minor not counted in ward total', (select participants = 3 from public.parikrama_boards(2027) where board = 'ward' and ward_id = 54));
select public._check('per-person = (2+25+0)/3 = 9.00', (select per_person = 9.00 from public.parikrama_boards(2027) where board = 'ward' and ward_id = 54), (select per_person::text from public.parikrama_boards(2027) where board = 'ward'));
select public._check('pending team not on board', (select count(*) = 0 from public.parikrama_boards(2027) where board = 'team'));
select pg_temp.as_user(:'ADM');
select public.admin_parikrama_set_team_status((select id from public.admin_parikrama_teams(2027) limit 1), 'approved');
select public._check('approved team (3 adults) on board', (select count(*) = 1 from public.parikrama_boards(2027) where board = 'team' and team_name = 'Lake Para Walkers'));
select public.admin_parikrama_set_on_boards(:'C'::uuid, 2027, false);
select public._check('removed person drops ward below 3: hidden', (select count(*) = 0 from public.parikrama_boards(2027) where board = 'ward'));
select public._check('boards never list people', (select count(*) = 0 from pg_proc p, unnest(p.proargnames) a where p.proname = 'parikrama_boards' and a ilike '%user%'));
select pg_temp.as_user(:'C');
select public._check('removed person keeps own history', (select visited = 25 from public.parikrama_my_card(2027)));
select pg_temp.as_user(:'A');
select public._expect_error('non-admin cannot list pandals', 'select * from public.admin_parikrama_pandals(2027)', 'admin access');
select pg_temp.as_user(:'ADM');
select public._check('admin lists all 33 pandals with check-in counts', (select count(*) = 33 and sum(checkins) = 27 from public.admin_parikrama_pandals(2027)), (select count(*)::text || ' / ' || sum(checkins)::text from public.admin_parikrama_pandals(2027)));
select public.admin_parikrama_save_pandal((select id from pd where k='p3'), 2027, 'Pandal Three', 'প্যান্ডেল তিন', 22.5160, 88.3500, false);
select public._check('switched-off pandal still listed for admin', (select not active from public.admin_parikrama_pandals(2027) where name_en = 'Pandal Three'));
select pg_temp.as_user(:'A');
select public._check('switched-off pandal hidden from people', (select count(*) = 0 from public.parikrama_pandals_near(2027, 22.5160, 88.3500) where name_en = 'Pandal Three'));
select public._expect_error('non-admin cannot list teams', 'select * from public.admin_parikrama_teams(2027)', 'admin access');

-- 9. Outside the dates
select pg_temp.as_user(:'ADM');
select public.admin_parikrama_set_dates(2027, date '2027-09-29', date '2027-10-05', date '2027-10-09');
select pg_temp.as_user(:'A');
select public._expect_error('check-in outside dates refused',
  format($q$select * from public.parikrama_check_in(%L, 22.5240, 88.3500, 20)$q$, (select id from pd where k='p2')), 'Check-ins count from 5 Oct to 9 Oct 2027');
reset role;

-- 10. Account deletion
delete from public.chalega_points_transactions where user_id = :'B'::uuid;
delete from auth.users where id = :'B'::uuid;
select public._check('deleting an account removes their participation', (select count(*) = 0 from public.chalega_parikrama_participants where user_id = :'B'::uuid));

select n, case when ok then 'PASS' else 'FAIL' end as result, test, coalesce(detail, '') as detail from public._results order by n;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from public._results;
