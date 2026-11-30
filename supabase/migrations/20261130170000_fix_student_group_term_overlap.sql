begin;

-- A group period belongs to one academic term. The original exclusion
-- constraint omitted academic_term_id, so an open-ended first-term record
-- incorrectly blocked the same student and subject in the second term.
update public.student_subject_groups student_group
set effective_to = term.ends_on
from public.academic_terms term
where term.id = student_group.academic_term_id
  and (student_group.effective_to is null or student_group.effective_to > term.ends_on);

alter table public.student_subject_groups
  drop constraint if exists student_group_period_no_overlap;

alter table public.student_subject_groups
  add constraint student_group_period_no_overlap exclude using gist (
    student_id with =,
    class_subject_id with =,
    academic_term_id with =,
    daterange(effective_from, coalesce(effective_to, 'infinity'::date), '[]') with &&
  );

commit;
