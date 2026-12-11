\set ON_ERROR_STOP 1
-- helpers (as postgres)
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
create table if not exists public._results (n serial, test text, ok boolean, detail text);
grant all on public._results to authenticated; grant usage on sequence public._results_n_seq to authenticated;
create or replace function public._check(t text, cond boolean, d text default null) returns void language sql as $$ insert into public._results(test, ok, detail) values (t, coalesce(cond,false), d) $$;
grant execute on function public._check(text, boolean, text) to authenticated;
-- expect an error containing a phrase
create or replace function public._expect_error(t text, q text, phrase text) returns void language plpgsql as $$
begin
  execute q;
  perform public._check(t, false, 'no error raised');
exception when others then
  perform public._check(t, position(lower(phrase) in lower(sqlerrm)) > 0, sqlerrm);
end $$;
grant execute on function public._expect_error(text, text, text) to authenticated;

\set A '00000000-0000-0000-0000-00000000000a'
\set B '00000000-0000-0000-0000-00000000000b'
\set C '00000000-0000-0000-0000-00000000000c'
\set G '00000000-0000-0000-0000-00000000000d'
\set ADM '00000000-0000-0000-0000-00000000000e'

-- Lake Market area, ward 54
set role authenticated;

-- 1. Direct table access is blocked
select pg_temp.as_user(:'A');
select public._expect_error('no direct table read', 'select * from public.chalega_waterlog_reports', 'permission denied');
select public._expect_error('no direct table insert', $q$insert into public.chalega_waterlog_reports(ward_id,lat,lng,depth) values (54,22.51,88.35,'knee')$q$, 'permission denied');
select public._expect_error('internal helper not callable', 'select public.waterlog_housekeeping()', 'permission denied');

-- 2. Guests cannot report
select pg_temp.as_user(:'G');
select public._expect_error('guest cannot report', $q$select * from public.waterlog_report(22.515, 88.350, 20, 'knee')$q$, 'create an account');
-- 3. Bad input
select pg_temp.as_user(:'A');
select public._expect_error('poor accuracy refused', $q$select * from public.waterlog_report(22.515, 88.350, 150, 'knee')$q$, 'not accurate enough');
select public._expect_error('outside Kolkata refused', $q$select * from public.waterlog_report(23.5, 88.350, 20, 'knee')$q$, 'outside Kolkata');
select public._expect_error('outside KMC wards refused', $q$select * from public.waterlog_report(22.700, 88.250, 20, 'knee')$q$, 'outside the KMC');
select public._expect_error('bad depth refused', $q$select * from public.waterlog_report(22.515, 88.350, 20, 'waist')$q$, 'how deep');
select public._expect_error('long landmark refused', $q$select * from public.waterlog_report(22.515, 88.350, 20, 'knee', repeat('x', 81))$q$, '80 characters');

-- 4. Asha reports; location is rounded; ward is set
select pg_temp.as_user(:'A');
create temp table r1 as select * from public.waterlog_report(22.515123, 88.350456, 20, 'knee', '  outside Lake Market gate 2 ');
select public._check('first report not merged', (select not merged from r1));

-- 5. Bikram reports 40 m away: merged into Asha's report
select pg_temp.as_user(:'B');
create temp table r2 as select * from public.waterlog_report(22.515483, 88.350456, 30, 'above_knee');
select public._check('report within 75 m is merged', (select merged and report_id = (select report_id from r1) from r2));

-- 6. Chandni sees it, nearest first, confirmed by 2 people, no reporter id exposed, depth updated
select pg_temp.as_user(:'C');
create temp table n1 as select * from public.waterlog_nearby(22.5160, 88.3505);
select public._check('nearby finds one merged report', (select count(*) = 1 from n1));
select public._check('stored location rounded to 4 dp', (select lat = 22.5151 and lng = 88.3505 from n1));
select public._check('two people counted (reporter + merge)', (select people = 2 and confirmed from n1));
select public._check('depth updated to latest', (select depth = 'above_knee' from n1));
select public._check('landmark trimmed', (select landmark = 'outside Lake Market gate 2' from n1));
select public._check('ward 54 set', (select ward_id = 54 from n1));
select public._check('distance given in metres', (select distance_m between 50 and 150 from n1), (select distance_m::text from n1));
select public._check('nearby returns no reporter column',

  (select count(*) = 0 from pg_proc p, unnest(p.proargnames) a where p.proname = 'waterlog_nearby' and a ilike '%reporter%'));
select public._check('ward filter works', (select count(*) = 1 from public.waterlog_nearby(null, null, 54)));
select public._check('other ward empty', (select count(*) = 0 from public.waterlog_nearby(null, null, 85)));
select public._check('far away (5 km) not listed', (select count(*) = 0 from public.waterlog_nearby(22.560, 88.350)));

-- 7. Voting distance rule
select public._expect_error('vote from > 300 m refused',
  format($q$select public.waterlog_vote(%L, 22.520, 88.3505, 20, false)$q$, (select report_id from r1)), 'within 300 m');

-- 8. One "cleared" is not enough; two different people close it
select pg_temp.as_user(:'C');
select public._check('first cleared keeps it open',
  (select public.waterlog_vote((select report_id from r1), 22.5153, 88.3505, 20, false)) = 'open');
select pg_temp.as_user(:'C');
select public._check('same person voting cleared again still open',
  (select public.waterlog_vote((select report_id from r1), 22.5153, 88.3505, 20, false)) = 'open');
select pg_temp.as_user(:'A');
select public._check('second person cleared closes it',
  (select public.waterlog_vote((select report_id from r1), 22.5152, 88.3505, 20, false)) = 'cleared');
select public._check('cleared report no longer listed', (select count(*) = 0 from public.waterlog_nearby(22.5160, 88.3505)));
select public._expect_error('cannot vote on a closed report',
  format($q$select public.waterlog_vote(%L, 22.5152, 88.3505, 20, true)$q$, (select report_id from r1)), 'already closed');

-- 9. A "still wet" after a "cleared" resets the count
select pg_temp.as_user(:'B');
create temp table r3 as select * from public.waterlog_report(22.5200, 88.3550, 20, 'ankle');
select pg_temp.as_user(:'C');
select public.waterlog_vote((select report_id from r3), 22.5201, 88.3550, 20, false);
select pg_temp.as_user(:'A');
select public._check('still wet after one cleared keeps open',
  (select public.waterlog_vote((select report_id from r3), 22.5201, 88.3550, 20, true)) = 'open');
select pg_temp.as_user(:'B');
select public._check('one fresh cleared after a still-wet is not enough',
  (select public.waterlog_vote((select report_id from r3), 22.5201, 88.3550, 20, false)) = 'open');

-- 10. Admin
select pg_temp.as_user(:'A');
select public._expect_error('non-admin cannot list', $q$select * from public.admin_waterlog_list()$q$, 'admin access');
select pg_temp.as_user(:'ADM');
select public._check('admin sees reporter', (select reporter_id = :'B'::uuid from public.admin_waterlog_list('open') where id = (select report_id from r3)));
select public.admin_waterlog_hide((select report_id from r3), true);
select public._check('hidden report not listed', (select count(*) = 0 from public.waterlog_nearby(22.5201, 88.3550)));

-- 11. Daily report limit (10), spots spread > 75 m apart
select pg_temp.as_user(:'C');
do $$ begin for i in 1..10 loop perform public.waterlog_report(22.501 + i*0.002, 88.345, 20, 'ankle'); end loop; end $$;
select public._expect_error('11th report today refused', $q$select * from public.waterlog_report(22.5290, 88.359, 20, 'ankle')$q$, 'most wet streets');
reset role;

-- 12. Expiry and housekeeping (as owner, simulating time passing)
update public.chalega_waterlog_reports set last_confirmed_at = now() - interval '3 hours 1 minute' where reporter_id = :'C'::uuid and lat < 22.506;
set role authenticated; select pg_temp.as_user(:'A');
select public._check('stale report hidden from list before housekeeping', (select count(*) = 0 from public.waterlog_nearby(22.503, 88.345) where lat < 22.506));
reset role;
select public.waterlog_housekeeping();
select public._check('housekeeping marks stale expired', (select count(*) >= 1 from public.chalega_waterlog_reports where status = 'expired'));
update public.chalega_waterlog_reports set closed_at = now() - interval '31 days' where status <> 'open';
select public.waterlog_housekeeping();
select public._check('closed reports deleted after 30 days', (select count(*) = 0 from public.chalega_waterlog_reports where status <> 'open'));
select public._check('ward-day counts survive deletion', (select sum(reports) = 12 from public.chalega_waterlog_ward_days), (select sum(reports)::text from public.chalega_waterlog_ward_days));

-- 13. Account deletion: reporter set to null, votes removed, report stays
select public._check('reporter deletion allowed', true);
delete from auth.users where id = :'C'::uuid;
select public._check('votes cascade on account delete', (select count(*) = 0 from public.chalega_waterlog_votes where user_id = :'C'::uuid));
select public._check('reports kept with reporter removed', (select count(*) > 0 from public.chalega_waterlog_reports where reporter_id is null));

-- 14. Distance helper sanity: 0.001 deg latitude ≈ 111 m
select public._check('haversine ~111 m per 0.001 deg', (select public.chalega_distance_m(22.5, 88.35, 22.501, 88.35) between 110 and 112));

select n, case when ok then 'PASS' else 'FAIL' end as result, test, coalesce(detail, '') as detail from public._results order by n;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from public._results;
