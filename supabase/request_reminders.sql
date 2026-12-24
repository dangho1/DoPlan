-- Remind someone about a request they have not answered.
--
-- The app lists what the signed-in user is waiting for and offers "Send
-- reminder" once a request is a day old. Only the database sends pushes, so the
-- app calls remind_about_request(), which checks that the caller sent the
-- request, that it is still open and that the last reminder is a day old.
--
-- Run after push_language.sql, activity_decisions.sql, child_guardian_invites.sql,
-- custody_request_reminders.sql, custody_schedule_change_requests.sql and
-- chat_block_report.sql. Idempotent.

begin;

create table if not exists public.request_reminders (
    kind text not null
        check (kind in ('custody_day', 'custody_schedule', 'event', 'activity', 'child_invite', 'friend')),
    request_id uuid not null,
    -- Null for a friend request, which is about no child.
    child_id uuid references public.children(id) on delete cascade,
    sent_by uuid not null references auth.users(id) on delete cascade,
    sent_at timestamptz not null default now(),
    primary key (kind, request_id)
);

create index if not exists request_reminders_child_idx on public.request_reminders (child_id);

alter table public.request_reminders enable row level security;

-- Written only by remind_about_request().
revoke all on public.request_reminders from anon, authenticated;
grant select on public.request_reminders to authenticated;
grant all on public.request_reminders to service_role;

drop policy if exists "Guardians and senders view reminders" on public.request_reminders;
create policy "Guardians and senders view reminders"
on public.request_reminders for select
to authenticated
using (
    sent_by = auth.uid()
    or exists (
        select 1 from public.user_children uc
         where uc.child_id = request_reminders.child_id
           and uc.user_id = auth.uid()
    )
);

-- Returns {status: sent | too_soon | not_found | not_authenticated, next_at}.
create or replace function public.remind_about_request(p_kind text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    caller uuid := auth.uid();
    v_child uuid;
    v_asked_at timestamptz;
    v_what_en text;
    v_what_sv text;
    v_invitee uuid;
    v_target jsonb;
    v_child_name text;
    v_sender text;
    recipients uuid[];
begin
    if caller is null then
        return jsonb_build_object('status', 'not_authenticated');
    end if;

    if p_kind = 'custody_day' then
        select r.child_id, greatest(r.created_at, r.last_reminded_at),
               'a change on ' || to_char(r.date, 'DD Mon'),
               'en ändring den ' || public.swedish_day(r.date),
               jsonb_build_object('target', 'calendar', 'childId', r.child_id, 'date', r.date)
          into v_child, v_asked_at, v_what_en, v_what_sv, v_target
          from public.custody_override_requests r
         where r.id = p_id and r.requested_by = caller and r.status = 'pending';
    elsif p_kind = 'custody_schedule' then
        select r.child_id, r.created_at, 'a new custody schedule', 'ett nytt vårdnadsschema',
               jsonb_build_object('target', 'calendar', 'childId', r.child_id)
          into v_child, v_asked_at, v_what_en, v_what_sv, v_target
          from public.custody_schedule_change_requests r
         where r.id = p_id and r.requested_by = caller and r.status = 'pending';
    elsif p_kind = 'event' then
        select e.child_id, e.created_at, e.activity_name, e.activity_name,
               jsonb_build_object('target', 'calendar', 'childId', e.child_id, 'start', e.start_time)
          into v_child, v_asked_at, v_what_en, v_what_sv, v_target
          from public.calendar_events e
         where e.id = p_id and e.user_id = caller and e.approval_status = 'pending'
           and e.child_id is not null;
    elsif p_kind = 'activity' then
        select a.child_id, a.created_at, a.activity_name, a.activity_name,
               jsonb_build_object('target', 'calendar', 'childId', a.child_id)
          into v_child, v_asked_at, v_what_en, v_what_sv, v_target
          from public.recurring_activities a
         where a.id = p_id and a.user_id = caller and a.approval_status = 'pending' and a.is_active;
    elsif p_kind = 'child_invite' then
        select i.child_id, i.created_at, i.invited_user_id,
               'an invitation to share', 'en inbjudan att dela',
               jsonb_build_object('target', 'home')
          into v_child, v_asked_at, v_invitee, v_what_en, v_what_sv, v_target
          from public.child_guardian_invites i
         where i.id = p_id and i.invited_by = caller and i.status = 'pending';
    elsif p_kind = 'friend' then
        select f.created_at, f.friend_id, 'a friend request', 'en vänförfrågan',
               jsonb_build_object('target', 'chat')
          into v_asked_at, v_invitee, v_what_en, v_what_sv, v_target
          from public.friendships f
         where f.id = p_id and f.user_id = caller and f.status = 'pending';
    end if;

    -- Whoever left the family can no longer remind it.
    if v_what_en is null
       or (v_child is not null and not public.is_child_guardian(v_child)) then
        return jsonb_build_object('status', 'not_found');
    end if;

    v_asked_at := coalesce(v_asked_at, '-infinity'::timestamptz);
    if v_asked_at > now() - interval '24 hours' then
        return jsonb_build_object('status', 'too_soon', 'next_at', v_asked_at + interval '24 hours');
    end if;

    -- One statement, so two quick taps cannot both send.
    insert into public.request_reminders as r (kind, request_id, child_id, sent_by, sent_at)
    values (p_kind, p_id, v_child, caller, now())
    on conflict (kind, request_id) do update
        set sent_at = excluded.sent_at, sent_by = excluded.sent_by
        where r.sent_at <= now() - interval '24 hours';
    if not found then
        return jsonb_build_object('status', 'too_soon', 'next_at',
            (select sent_at + interval '24 hours' from public.request_reminders
              where kind = p_kind and request_id = p_id));
    end if;

    -- The daily automatic reminder starts over, so nobody gets two at once.
    if p_kind = 'custody_day' then
        update public.custody_override_requests set last_reminded_at = now() where id = p_id;
    end if;

    select array_agg(person.user_id)
      into recipients
      from (
          select v_invitee as user_id where v_invitee is not null
          union
          select uc.user_id from public.user_children uc
           where v_invitee is null and uc.child_id = v_child and uc.user_id <> caller
             -- Not a child with an account, nor whoever has nothing to approve.
             and not public.push_muted(uc.user_id, p_kind)
      ) person
      left join public.notification_preferences np on np.user_id = person.user_id
     where coalesce(np.push_enabled, true)
       and not exists (
           select 1 from public.user_blocks b
            where p_kind = 'friend'
              and ((b.blocker_id = person.user_id and b.blocked_id = caller)
                or (b.blocker_id = caller and b.blocked_id = person.user_id))
       );

    select name into v_child_name from public.children where id = v_child;
    select nullif(trim(display_name), '') into v_sender
      from public.user_profiles where user_id = caller;

    perform public.send_translated_push(
        recipients,
        format('%s is waiting for your answer', coalesce(v_sender, 'Someone')),
        concat_ws(' · ', v_child_name, v_what_en),
        format('%s väntar på ditt svar', coalesce(v_sender, 'Någon')),
        concat_ws(' · ', v_child_name, v_what_sv),
        v_target
    );

    return jsonb_build_object('status', 'sent', 'next_at', now() + interval '24 hours');
end;
$$;

revoke all on function public.remind_about_request(text, uuid) from public, anon;
grant execute on function public.remind_about_request(text, uuid) to authenticated;

commit;

notify pgrst, 'reload schema';
