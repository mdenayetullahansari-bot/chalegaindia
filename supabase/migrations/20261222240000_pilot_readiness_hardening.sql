-- Pilot readiness: tidy the tables added for the pilot features.
-- 1) Signed-out visitors never read them (the policies were for signed-in
--    users only, so nothing was exposed; this removes the grant as well).
-- 2) Read-own policies call auth.uid() once per query, not once per row.
-- 3) Index the foreign keys used by deletes and lookups.

revoke select on public.cause_campaigns, public.cause_supporters, public.maidan_challenges,
  public.maidan_team_members, public.partner_reward_codes, public.recorded_walks, public.walk_places
  from anon;

alter policy "Walkers see their own causes" on public.cause_supporters using (user_id = (select auth.uid()));
alter policy "Walkers see their own team" on public.maidan_team_members using (user_id = (select auth.uid()));
alter policy "Walkers see their own partner codes" on public.partner_reward_codes using (user_id = (select auth.uid()));
alter policy "Walkers see their own recorded walks" on public.recorded_walks using (user_id = (select auth.uid()));

create index if not exists bodol_items_chosen_idx on public.bodol_items (chosen_id);
create index if not exists bodol_reports_reporter_idx on public.bodol_reports (reporter_id);
create index if not exists bodol_requests_requester_idx on public.bodol_requests (requester_id);
create index if not exists cause_supporters_user_idx on public.cause_supporters (user_id);
create index if not exists festival_checkins_walk_idx on public.festival_checkins (walk_id);
create index if not exists festival_spots_walk_idx on public.festival_spots (walk_id);
create index if not exists friendships_friend_idx on public.friendships (friend_id);
create index if not exists maidan_team_members_user_idx on public.maidan_team_members (user_id);
create index if not exists maidan_team_members_place_idx on public.maidan_team_members (place_id);
create index if not exists partner_reward_codes_user_idx on public.partner_reward_codes (user_id);
create index if not exists shabash_cheers_to_idx on public.shabash_cheers (to_id);
create index if not exists sos_alerts_user_idx on public.sos_alerts (user_id);
create index if not exists walk_group_challenges_group_idx on public.walk_group_challenges (group_id);
create index if not exists walk_group_members_user_idx on public.walk_group_members (user_id);
create index if not exists walk_groups_org_owner_idx on public.walk_groups_org (owner_id);
