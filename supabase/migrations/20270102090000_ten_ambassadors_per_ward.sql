-- Up to 10 ward ambassadors per ward (each ward has 6,000+ families, about 600 each).
alter table public.ambassador_rates alter column max_per_ward set default 10;
update public.ambassador_rates set max_per_ward = 10, updated_at = now() where max_per_ward < 10;
