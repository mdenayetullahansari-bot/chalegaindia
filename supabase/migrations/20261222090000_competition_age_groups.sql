-- Competition age groups chosen by the founder (22 Dec 2026):
-- 18–30, 31–50, 51–70 and 71+, separately for women and men.
--
-- The eight existing rows are changed in place, so competitions, entries and
-- results that point at them keep their category. Only the age range, code and
-- label change. Eligibility checks (competition_participants policy and the
-- submit-competition-result function) read age_min / age_max, so they follow.

update public.competition_categories
set code = v.new_code, age_min = v.age_min, age_max = v.age_max, label = v.label
from (
  values
    ('WOMEN_18_29',   'WOMEN_18_30',   18, 30,   'Women 18–30'),
    ('WOMEN_30_44',   'WOMEN_31_50',   31, 50,   'Women 31–50'),
    ('WOMEN_45_59',   'WOMEN_51_70',   51, 70,   'Women 51–70'),
    ('WOMEN_60_PLUS', 'WOMEN_71_PLUS', 71, null, 'Women 71+'),
    ('MEN_18_29',     'MEN_18_30',     18, 30,   'Men 18–30'),
    ('MEN_30_44',     'MEN_31_50',     31, 50,   'Men 31–50'),
    ('MEN_45_59',     'MEN_51_70',     51, 70,   'Men 51–70'),
    ('MEN_60_PLUS',   'MEN_71_PLUS',   71, null, 'Men 71+')
) as v(old_code, new_code, age_min, age_max, label)
where competition_categories.code = v.old_code;
