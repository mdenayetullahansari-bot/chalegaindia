-- Advisor tidy-up: cover two new foreign keys, drop an identical index.
create index if not exists ambassador_applications_ward_idx on public.ambassador_applications (ward_id);
create index if not exists bodol_ambassador_reviews_ambassador_idx on public.bodol_ambassador_reviews (ambassador_id);
drop index if exists public.idx_delivery_payouts_partner;
