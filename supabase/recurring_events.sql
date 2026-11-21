-- DOP-98: recurring-event exceptions and persisted reminders.
--
-- 1. `recurring_activity_exceptions` lets one occurrence of a weekly activity be
--    renamed, moved or skipped without changing the series. The calendar merges
--    these when it expands recurring activities for a day.
-- 2. `event_reminders` moves alert preferences out of device storage, so a
--    reinstall (or a second device) keeps them, and recurring activities can
--    have alerts too. Reminders are still delivered as local notifications;
--    push for the household is DOP-92.
--
-- Run after supabase/base_schema.sql. Idempotent.

-- ---------------------------------------------------------------------------
-- One-off exceptions to a recurring activity
-- ---------------------------------------------------------------------------

create table if not exists public.recurring_activity_exceptions (
    id uuid primary key default gen_random_uuid(),
    activity_id uuid not null references public.recurring_activities(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    occurrence_date date not null,
    is_cancelled boolean not null default false,
    activity_name text,
    start_time time,
    end_time time,
    location text,
    notes text,
    created_at timestamptz not null default now(),
    constraint recurring_activity_exceptions_unique
        unique (activity_id, occurrence_date)
);

create index if not exists recurring_activity_exceptions_activity_idx
    on public.recurring_activity_exceptions (activity_id, occurrence_date);

alter table public.recurring_activity_exceptions enable row level security;

revoke all on public.recurring_activity_exceptions from anon;
grant select, insert, update, delete on public.recurring_activity_exceptions to authenticated;

drop policy if exists "Guardians manage recurring activity exceptions"
    on public.recurring_activity_exceptions;
create policy "Guardians manage recurring activity exceptions"
on public.recurring_activity_exceptions for all
to authenticated
using (
    exists (
        select 1
          from public.recurring_activities activity
          join public.user_children link on link.child_id = activity.child_id
         where activity.id = recurring_activity_exceptions.activity_id
           and link.user_id = auth.uid()
    )
)
with check (
    user_id = auth.uid()
    and exists (
        select 1
          from public.recurring_activities activity
          join public.user_children link on link.child_id = activity.child_id
         where activity.id = recurring_activity_exceptions.activity_id
           and link.user_id = auth.uid()
    )
);

-- ---------------------------------------------------------------------------
-- Event and activity reminders
-- ---------------------------------------------------------------------------

create table if not exists public.event_reminders (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    event_id uuid references public.calendar_events(id) on delete cascade,
    activity_id uuid references public.recurring_activities(id) on delete cascade,
    minutes_before integer not null check (minutes_before >= 0),
    created_at timestamptz not null default now(),
    constraint event_reminders_one_target
        check (num_nonnulls(event_id, activity_id) = 1)
);

create unique index if not exists event_reminders_user_event_idx
    on public.event_reminders (user_id, event_id)
    where event_id is not null;
create unique index if not exists event_reminders_user_activity_idx
    on public.event_reminders (user_id, activity_id)
    where activity_id is not null;

alter table public.event_reminders enable row level security;

revoke all on public.event_reminders from anon;
grant select, insert, update, delete on public.event_reminders to authenticated;

drop policy if exists "Users manage their own reminders" on public.event_reminders;
create policy "Users manage their own reminders"
on public.event_reminders for all
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

notify pgrst, 'reload schema';
