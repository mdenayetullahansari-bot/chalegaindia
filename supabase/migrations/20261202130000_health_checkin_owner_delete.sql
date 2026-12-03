-- Let signed-in users delete their own Daily Health Check-ins, and only their own.
--
-- Live state before this migration (checked 2 Dec 2026):
--   authenticated: INSERT, SELECT, UPDATE (no DELETE); anon: nothing.
--   Policies: INSERT today-only (own rows), SELECT own rows, UPDATE today-only (own rows).
--
-- After it: authenticated can DELETE rows where user_id = auth.uid(), any date.
-- anon still gets nothing. Points already awarded are not touched: rewards are
-- recorded once per day in chalega_points_transactions, so deleting and
-- re-creating today's check-in cannot earn them twice.

begin;

grant delete on table public.daily_health_checkins to authenticated;

drop policy if exists "Users can delete own health checkins"
on public.daily_health_checkins;

create policy "Users can delete own health checkins"
on public.daily_health_checkins
for delete
to authenticated
using ((select auth.uid()) = user_id);

commit;
