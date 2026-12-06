-- DOP-142: the Home "Today" summary updates in realtime.
--
-- The Home screen's Today summary reads `calendar_events`,
-- `recurring_activities` and `custody_overrides`, but none of them were in the
-- `supabase_realtime` publication, so a change (a co-parent adding an event,
-- editing an activity or setting a custody override) only appeared after the
-- query's 60s stale window or a manual pull-to-refresh. Add the three tables so
-- the client can subscribe to `postgres_changes` and refetch immediately.
--
-- Idempotent: safe to re-run.

do $$
begin
    if not exists (
        select 1
          from pg_publication_tables
         where pubname = 'supabase_realtime'
           and schemaname = 'public'
           and tablename = 'calendar_events'
    ) then
        alter publication supabase_realtime add table public.calendar_events;
    end if;

    if not exists (
        select 1
          from pg_publication_tables
         where pubname = 'supabase_realtime'
           and schemaname = 'public'
           and tablename = 'recurring_activities'
    ) then
        alter publication supabase_realtime add table public.recurring_activities;
    end if;

    if not exists (
        select 1
          from pg_publication_tables
         where pubname = 'supabase_realtime'
           and schemaname = 'public'
           and tablename = 'custody_overrides'
    ) then
        alter publication supabase_realtime add table public.custody_overrides;
    end if;
end;
$$;

notify pgrst, 'reload schema';
