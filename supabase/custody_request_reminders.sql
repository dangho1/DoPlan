-- DOP-168: re-remind the other guardian daily until a pending day-change
-- request is approved or rejected.
--
-- The immediate notification already fires via
-- notify_on_custody_override_request (supabase/custody_override_requests.sql).
-- This adds a once-a-day reminder for requests that are still pending more
-- than a day later, so the other guardian keeps being nudged until they
-- decide.
--
-- Run after supabase/custody_override_requests.sql and
-- supabase/push_notifications.sql. Idempotent.

create extension if not exists pg_cron with schema extensions;

-- ---------------------------------------------------------------------------
-- One reminder pass: push to the other guardian for every request that has
-- been pending for more than a day.
-- ---------------------------------------------------------------------------

create or replace function public.remind_pending_custody_requests()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  req record;
  recipients uuid[];
begin
  for req in
    select r.id, r.child_id, r.date, r.requested_by, c.name as child_name
      from public.custody_override_requests r
      join public.children c on c.id = r.child_id
     where r.status = 'pending'
       and r.created_at < now() - interval '1 day'
  loop
    select array_agg(user_id)
      into recipients
      from public.user_children
     where child_id = req.child_id
       and user_id <> coalesce(req.requested_by, '00000000-0000-0000-0000-000000000000'::uuid);

    perform public.send_push_to_users(
      recipients,
      'Still waiting on approval',
      format('A day-change request for %s on %s is still waiting for your approval',
             coalesce(req.child_name, 'your child'), to_char(req.date, 'DD Mon')),
      jsonb_build_object('target', 'child', 'childId', req.child_id)
    );
  end loop;
end;
$$;

revoke all on function public.remind_pending_custody_requests() from public, anon;

-- ---------------------------------------------------------------------------
-- Schedule: run once a day at 09:00. Re-scheduling the same job name updates
-- it rather than duplicating it.
-- ---------------------------------------------------------------------------

select cron.schedule(
    'remind-pending-custody-requests',
    '0 9 * * *',
    $$select public.remind_pending_custody_requests()$$
);
