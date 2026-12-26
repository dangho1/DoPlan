-- An event that is called off, or takes place after all, shows under what has
-- changed, as one day of a repeating activity already does.
--
-- The app marks it in `calendar_events.event_type` (`cancelled_` before what it
-- was), which `log_change()` does not look at. Without this file it still shows as
-- cancelled in the calendar; it is only not listed as a change.
--
-- Run after change_settings.sql. Idempotent.

begin;

create or replace function public.log_cancelled_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null or new.child_id is null or new.approval_status <> 'approved' then
        return null;
    end if;
    insert into public.change_log (child_id, user_id, kind, action, subject, details)
    values (
        new.child_id, auth.uid(), 'activity', 'changed', coalesce(new.activity_name, ''),
        jsonb_build_object(
            'start_time', new.start_time,
            'is_cancelled', starts_with(coalesce(new.event_type, ''), 'cancelled_')
        )
    );
    return null;
exception when others then
    -- The list is never a reason to stop the change itself.
    raise warning 'log_cancelled_event: %', sqlerrm;
    return null;
end;
$$;

revoke all on function public.log_cancelled_event() from public, anon, authenticated;

drop trigger if exists log_cancelled_event on public.calendar_events;
create trigger log_cancelled_event
after update on public.calendar_events
for each row
when (
    starts_with(coalesce(old.event_type, ''), 'cancelled_')
    is distinct from starts_with(coalesce(new.event_type, ''), 'cancelled_')
)
execute function public.log_cancelled_event();

commit;

notify pgrst, 'reload schema';
