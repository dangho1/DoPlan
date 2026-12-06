-- DOP-138: calendar views update live when a single date is cancelled.
--
-- The shared month view and the Home "Today" summary listen to
-- `recurring_activity_exceptions` (one-date cancellations/changes of a weekly
-- activity) and `custody_schedules`. Neither was in the `supabase_realtime`
-- publication, so a co-parent cancelling Thursday's practice only showed up
-- after a manual refetch. Add both so `postgres_changes` subscriptions fire.
--
-- Run after supabase/recurring_events.sql. Idempotent.

do $$
declare
    t text;
begin
    foreach t in array array['recurring_activity_exceptions', 'custody_schedules']
    loop
        if to_regclass('public.' || t) is not null
           and not exists (
               select 1
                 from pg_publication_tables
                where pubname = 'supabase_realtime'
                  and schemaname = 'public'
                  and tablename = t
           ) then
            execute format('alter publication supabase_realtime add table public.%I', t);
        end if;
    end loop;
end;
$$;

notify pgrst, 'reload schema';
