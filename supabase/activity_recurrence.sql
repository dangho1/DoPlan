-- DOP-170. Existing weekly rows have no start boundary.
alter table public.recurring_activities
  add column if not exists recurrence text not null default 'weekly'
    check (recurrence in ('weekly', 'biweekly', 'monthly')),
  add column if not exists recurrence_start date;

alter table public.recurring_activities drop constraint if exists activity_anchor_required;
alter table public.recurring_activities add constraint activity_anchor_required
  check (recurrence = 'weekly' or recurrence_start is not null);
notify pgrst, 'reload schema';
