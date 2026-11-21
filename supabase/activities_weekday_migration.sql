-- DOP-111: migrate stored activity weekdays from Sunday=0 to Monday=0.
--
-- The activities screen originally wrote `days_of_week` with Sunday = 0 while
-- the calendar (and every later screen) reads Monday = 0. Edits made after the
-- fix are already correct, so a blanket transform would corrupt them. This
-- script converts only rows created before the fix landed, and records that it
-- ran so it can be re-applied safely.
--
-- Run after supabase/base_schema.sql. Idempotent.

create table if not exists public.data_migrations (
    name text primary key,
    applied_at timestamptz not null default now()
);

do $$
declare
    already_applied boolean;
    converted integer;
begin
    select exists (
        select 1 from public.data_migrations
         where name = '2026-11-21-activities-weekday-monday-index'
    ) into already_applied;

    if already_applied then
        raise notice 'DOP-111: weekday migration already applied';
        return;
    end if;

    -- Rows written before the fix used Sunday = 0. Shift each day forward by
    -- one: Sunday 0 -> Monday 0 (6), Monday 1 -> Tuesday 1, ... Saturday 6 ->
    -- Sunday 6. The formula is (day + 6) % 7.
    update public.recurring_activities
       set days_of_week = (
           select array_agg(((day + 6) % 7) order by ((day + 6) % 7))
             from unnest(days_of_week) as day
       )
     where created_at < timestamptz '2026-11-20 00:00:00+00'
       and days_of_week is not null
       and array_length(days_of_week, 1) > 0;

    get diagnostics converted = row_count;

    insert into public.data_migrations (name)
    values ('2026-11-21-activities-weekday-monday-index');

    raise notice 'DOP-111: converted weekdays on % activity row(s)', converted;
end;
$$;

-- Verification: the activities screen and calendar must agree. Pick a row and
-- confirm its days match what the UI shows:
--   select activity_name, days_of_week, created_at
--     from public.recurring_activities
--    order by created_at desc
--    limit 10;
--
-- If the cutoff is wrong for your project (for example an older release was in
-- use), adjust the timestamp before running the file; the marker row prevents
-- a second conversion.
