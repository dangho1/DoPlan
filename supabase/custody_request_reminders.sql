-- DOP-168: re-remind the other guardian daily until a pending day-change
-- request is approved or rejected.
--
-- The immediate notification already fires via
-- notify_on_custody_override_request (supabase/custody_override_requests.sql).
-- This adds a daily reminder for requests that are still pending more
-- than a day later, so the other guardian keeps being nudged until they
-- decide.
--
-- Run after supabase/custody_override_requests.sql, notification_preferences.sql and
-- supabase/push_notifications.sql. Idempotent.

create extension if not exists pg_cron;
alter table public.custody_override_requests add column if not exists last_reminded_at timestamptz;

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
       and coalesce(r.last_reminded_at, r.created_at) <= now() - interval '24 hours'
     for update of r skip locked
  loop
    select array_agg(uc.user_id)
      into recipients
      from public.user_children uc
      left join public.notification_preferences np on np.user_id = uc.user_id
     where uc.child_id = req.child_id
       and coalesce(np.push_enabled, true)
       and uc.user_id <> coalesce(req.requested_by, '00000000-0000-0000-0000-000000000000'::uuid);

    perform public.send_push_to_users(
      recipients,
      'Still waiting on approval',
      format('A day-change request for %s on %s is still waiting for your approval',
             coalesce(req.child_name, 'your child'), to_char(req.date, 'DD Mon')),
      jsonb_build_object('target', 'calendar', 'childId', req.child_id, 'date', req.date)
    );
    update public.custody_override_requests set last_reminded_at = now() where id = req.id;
  end loop;
end;
$$;

revoke all on function public.remind_pending_custody_requests() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Schedule: check hourly, send at most once per 24 hours. Re-scheduling the same job name updates
-- it rather than duplicating it.
-- ---------------------------------------------------------------------------

select cron.schedule(
    'remind-pending-custody-requests',
    '0 * * * *',
    $$select public.remind_pending_custody_requests()$$
);
