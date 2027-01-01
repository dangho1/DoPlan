-- Something of your own can repeat, as what is for a child can.
--
-- As in `calendar_events`, a row without a child is only for whoever made it:
-- nobody else can read it, nobody is asked about it and nobody is told.
--
-- `own_user_id` is filled in by the database, and only on such rows. It takes
-- them away when the account is deleted, and tells the app that this file has
-- been run.
--
-- Run after recurring_activities_schema.sql, recurring_events.sql and
-- child_accounts.sql. Idempotent.

begin;

alter table public.recurring_activities alter column child_id drop not null;

alter table public.recurring_activities
    add column if not exists own_user_id uuid
        generated always as (case when child_id is null then user_id end) stored
        references auth.users(id) on delete cascade;

create index if not exists recurring_activities_own_idx
    on public.recurring_activities (own_user_id)
    where own_user_id is not null;

drop policy if exists "People manage their own recurring activities" on public.recurring_activities;
create policy "People manage their own recurring activities"
on public.recurring_activities for all
to authenticated
using (child_id is null and user_id = auth.uid())
with check (child_id is null and user_id = auth.uid());

-- One day of it changed or called off.
drop policy if exists "People manage exceptions to their own activities"
    on public.recurring_activity_exceptions;
create policy "People manage exceptions to their own activities"
on public.recurring_activity_exceptions for all
to authenticated
using (
    exists (
        select 1 from public.recurring_activities activity
         where activity.id = recurring_activity_exceptions.activity_id
           and activity.child_id is null
           and activity.user_id = auth.uid()
    )
)
with check (
    user_id = auth.uid()
    and exists (
        select 1 from public.recurring_activities activity
         where activity.id = recurring_activity_exceptions.activity_id
           and activity.child_id is null
           and activity.user_id = auth.uid()
    )
);

commit;

notify pgrst, 'reload schema';
