-- A change of responsibility for several children and days is one question, and
-- gets one answer and one push.
--
-- It is saved as one row per child and day, all in one statement. That gives
-- the rows the very same `created_at`, which is what makes them one request.
-- This file sees to it that
--
--   * answering any of the rows answers all of them, for every child the person
--     who answers is a guardian of. It is done here, so it holds for older
--     versions of the app too, which list the days one by one;
--   * a request, an answer and a reminder are one push each, naming all of the
--     children and the first and last day;
--   * whoever asked is told both when it is approved and when it is declined,
--     and by whom;
--   * an activity added for several children at once is also one push. When it
--     needs no answer its push says so (`info`), so the app opens the calendar
--     and not the inbox.
--
-- Replaces functions from push_language.sql and activity_decisions.sql: run this
-- again after re-running either of them. No tables or columns change.
--
--   * a change nobody else wants to approve (change_settings.sql) applies at once.
--
-- Run after custody_override_requests.sql, custody_request_reminders.sql,
-- activity_decisions.sql, push_language.sql and change_settings.sql. Idempotent.

begin;

-- "30 Dec – 2 Jan", or just "30 Dec" for a single day.
create or replace function public.push_days(first_day date, last_day date, swedish boolean)
returns text
language sql
stable
set search_path = public, pg_temp
as $$
    select case when swedish then public.swedish_day(first_day) else to_char(first_day, 'FMDD Mon') end
        || case
               when last_day <= first_day then ''
               when swedish then ' – ' || public.swedish_day(last_day)
               else ' – ' || to_char(last_day, 'FMDD Mon')
           end;
$$;

revoke all on function public.push_days(date, date, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- One answer for the whole request
-- ---------------------------------------------------------------------------
-- The name matters: triggers for the same event run in alphabetical order, and
-- this one has to come before apply_custody_override_request and
-- notify_on_custody_override_request, which look at the whole request.

create or replace function public.answer_custody_request_group()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    if old.status = 'pending'
       and new.status in ('approved', 'rejected')
       and auth.uid() is not null
       -- Not when it applies at once, see approve_unasked_custody_request().
       and new.requested_by is distinct from auth.uid() then
        -- Nothing is left to do here for a row this very update has answered,
        -- so this ends after one round.
        update public.custody_override_requests r
           set status = new.status
         where r.requested_by = new.requested_by
           and r.created_at = new.created_at
           and r.status = 'pending'
           and exists (
               select 1 from public.user_children uc
                where uc.child_id = r.child_id
                  and uc.user_id = auth.uid()
           );
    end if;
    return new;
end;
$$;

revoke all on function public.answer_custody_request_group() from public, anon, authenticated;

drop trigger if exists answer_custody_request_group on public.custody_override_requests;
create trigger answer_custody_request_group
after update on public.custody_override_requests
for each row execute function public.answer_custody_request_group();

-- ---------------------------------------------------------------------------
-- Nobody wants to approve it: it applies at once
-- ---------------------------------------------------------------------------
-- Child by child, since they can have different guardians. The first row takes
-- care of all of them, before notify_on_custody_override_request looks.

create or replace function public.approve_unasked_custody_request()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    if new.requested_by = auth.uid() then
        update public.custody_override_requests r
           set status = 'approved'
         where r.requested_by = new.requested_by
           and r.created_at = new.created_at
           and r.status = 'pending'
           and not public.needs_approval(r.child_id, r.requested_by, 'custody_day');
    end if;
    return new;
end;
$$;

revoke all on function public.approve_unasked_custody_request() from public, anon, authenticated;

drop trigger if exists approve_unasked_custody_request on public.custody_override_requests;
create trigger approve_unasked_custody_request
after insert on public.custody_override_requests
for each row execute function public.approve_unasked_custody_request();

-- ---------------------------------------------------------------------------
-- Asked, and answered
-- ---------------------------------------------------------------------------

create or replace function public.notify_on_custody_override_request()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    person record;
    reviewer text;
begin
    if tg_op = 'UPDATE' then
        if old.status <> 'pending' or new.status not in ('approved', 'rejected') then
            return new;
        end if;
        -- It applied at once, and notify_on_custody_change tells the others. Only
        -- a removal is not a row there.
        if new.requested_by = new.reviewed_by and not new.is_removal then
            return new;
        end if;
    elsif not exists (select 1 from public.custody_override_requests r
                       where r.id = new.id and r.status = 'pending') then
        return new;
    end if;

    -- After-row triggers run when the whole statement is done, so every row of
    -- the request is there. Only the first one sends.
    if exists (
        select 1 from public.custody_override_requests r
         where r.requested_by is not distinct from new.requested_by
           and r.created_at = new.created_at
           and r.status = new.status
           and r.reviewed_at is not distinct from new.reviewed_at
           and (r.date, r.child_id) < (new.date, new.child_id)
    ) then
        return new;
    end if;

    if tg_op = 'INSERT' then
        -- Everyone is told about the children they share.
        for person in
            select uc.user_id,
                   string_agg(distinct trim(c.name), ', ') as names,
                   min(r.date) as first_day,
                   max(r.date) as last_day
              from public.custody_override_requests r
              join public.children c on c.id = r.child_id
              join public.user_children uc on uc.child_id = r.child_id
             where r.requested_by is not distinct from new.requested_by
               and r.created_at = new.created_at
               and r.status = 'pending'
               and uc.user_id is distinct from new.requested_by
               and not public.push_muted(uc.user_id, 'custody_day')
             group by uc.user_id
        loop
            perform public.send_translated_push(
                array[person.user_id],
                'Day change request',
                format('A change for %s on %s needs your approval', person.names,
                       public.push_days(person.first_day, person.last_day, false)),
                'Förfrågan om ändrad dag',
                format('En ändring för %s den %s behöver ditt godkännande', person.names,
                       public.push_days(person.first_day, person.last_day, true)),
                jsonb_build_object('target', 'child', 'childId', new.child_id)
            );
        end loop;
        return new;
    end if;

    if new.requested_by is null then
        return new;
    end if;

    if new.requested_by = new.reviewed_by then
        for person in
            select uc.user_id,
                   string_agg(distinct trim(c.name), ', ') as names,
                   min(r.date) as first_day,
                   max(r.date) as last_day
              from public.custody_override_requests r
              join public.children c on c.id = r.child_id
              join public.user_children uc on uc.child_id = r.child_id
             where r.requested_by = new.requested_by
               and r.created_at = new.created_at
               and r.status = 'approved'
               and r.is_removal
               and uc.user_id <> new.requested_by
               and not public.push_muted(uc.user_id, 'custody_day')
             group by uc.user_id
        loop
            perform public.send_translated_push(
                array[person.user_id],
                'Custody change',
                format('Custody for %s changed on %s', person.names,
                       public.push_days(person.first_day, person.last_day, false)),
                'Ändrad vårdnad',
                format('Vårdnaden för %s har ändrats den %s', person.names,
                       public.push_days(person.first_day, person.last_day, true)),
                jsonb_build_object('target', 'child', 'childId', new.child_id)
            );
        end loop;
        return new;
    end if;

    select nullif(trim(display_name), '') into reviewer
      from public.user_profiles where user_id = new.reviewed_by;

    select string_agg(distinct trim(c.name), ', ') as names,
           min(r.date) as first_day,
           max(r.date) as last_day
      into person
      from public.custody_override_requests r
      join public.children c on c.id = r.child_id
     where r.requested_by = new.requested_by
       and r.created_at = new.created_at
       and r.status = new.status
       and r.reviewed_at = new.reviewed_at;

    perform public.send_translated_push(
        array[new.requested_by],
        format(case when new.status = 'approved' then '%s approved your request'
                    else '%s declined your request' end,
               coalesce(reviewer, 'Your co-parent')),
        format('%s · %s', person.names,
               public.push_days(person.first_day, person.last_day, false)),
        format(case when new.status = 'approved' then '%s godkände din förfrågan'
                    else '%s avslog din förfrågan' end,
               coalesce(reviewer, 'Din medförälder')),
        format('%s · %s', person.names,
               public.push_days(person.first_day, person.last_day, true)),
        jsonb_build_object('target', 'child', 'childId', new.child_id)
    );
    return new;
exception when others then
    -- A failed push must never stop the request or the answer.
    return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Approved: the change itself is saved, one row per child and day
-- ---------------------------------------------------------------------------

create or replace function public.notify_on_custody_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    actor uuid := coalesce(auth.uid(), new.created_by);
    request public.custody_override_requests;
    person record;
begin
    -- The request approved in this very transaction that this day comes from, if
    -- any: now() is when it began, which is what reviewed_at was set to.
    select * into request
      from public.custody_override_requests r
     where r.child_id = new.child_id
       and r.date = new.date
       and r.status = 'approved'
       and r.reviewed_at = now()
       and not r.is_removal
     limit 1;

    if request.id is not null then
        if exists (
            select 1 from public.custody_override_requests r
             where r.requested_by is not distinct from request.requested_by
               and r.created_at = request.created_at
               and r.status = 'approved'
               and r.reviewed_at = request.reviewed_at
               and (r.date, r.child_id) < (request.date, request.child_id)
        ) then
            return new;
        end if;
    end if;

    for person in
        select uc.user_id,
               string_agg(distinct trim(c.name), ', ') as names,
               min(days.date) as first_day,
               max(days.date) as last_day
          from (
              select new.child_id as child_id, new.date as date
              union
              select r.child_id, r.date
                from public.custody_override_requests r
               where request.id is not null
                 and r.requested_by is not distinct from request.requested_by
                 and r.created_at = request.created_at
                 and r.status = 'approved'
                 and r.reviewed_at = request.reviewed_at
          ) days
          join public.children c on c.id = days.child_id
          join public.user_children uc on uc.child_id = days.child_id
         where uc.user_id is distinct from actor
           -- Whoever asked gets the answer to the request instead.
           and (request.id is null or uc.user_id is distinct from request.requested_by)
           and not public.push_muted(uc.user_id, 'custody_day')
         group by uc.user_id
    loop
        perform public.send_translated_push(
            array[person.user_id],
            'Custody change',
            format('Custody for %s changed on %s', person.names,
                   public.push_days(person.first_day, person.last_day, false)),
            'Ändrad vårdnad',
            format('Vårdnaden för %s har ändrats den %s', person.names,
                   public.push_days(person.first_day, person.last_day, true)),
            jsonb_build_object('target', 'child', 'childId', new.child_id)
        );
    end loop;

    return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Still waiting: one reminder a day per request
-- ---------------------------------------------------------------------------

create or replace function public.remind_pending_custody_requests()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    req record;
    person record;
begin
    for req in
        select r.requested_by, r.created_at
          from public.custody_override_requests r
         where r.status = 'pending'
         group by r.requested_by, r.created_at
        having max(coalesce(r.last_reminded_at, r.created_at)) <= now() - interval '24 hours'
    loop
        update public.custody_override_requests r
           set last_reminded_at = now()
         where r.requested_by is not distinct from req.requested_by
           and r.created_at = req.created_at
           and r.status = 'pending';
        -- Answered or withdrawn since the list was made.
        continue when not found;

        for person in
            select uc.user_id,
                   string_agg(distinct trim(c.name), ', ') as names,
                   min(r.date) as first_day,
                   max(r.date) as last_day,
                   (array_agg(r.child_id order by r.date))[1] as child_id
              from public.custody_override_requests r
              join public.children c on c.id = r.child_id
              join public.user_children uc on uc.child_id = r.child_id
              left join public.notification_preferences np on np.user_id = uc.user_id
             where r.requested_by is not distinct from req.requested_by
               and r.created_at = req.created_at
               and r.status = 'pending'
               and uc.user_id is distinct from req.requested_by
               and coalesce(np.push_enabled, true)
             group by uc.user_id
        loop
            perform public.send_translated_push(
                array[person.user_id],
                'Still waiting on approval',
                format('A day-change request for %s on %s is still waiting for your approval',
                       person.names, public.push_days(person.first_day, person.last_day, false)),
                'Väntar fortfarande på godkännande',
                format('En förfrågan om ändrad dag för %s den %s väntar fortfarande på ditt godkännande',
                       person.names, public.push_days(person.first_day, person.last_day, true)),
                jsonb_build_object('target', 'calendar', 'childId', person.child_id,
                                   'date', person.first_day)
            );
        end loop;
    end loop;
end;
$$;

revoke all on function public.remind_pending_custody_requests() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- An activity for several children: one push
-- ---------------------------------------------------------------------------
-- Used by both calendar_events and recurring_activities, which share the
-- columns it reads.

create or replace function public.notify_on_activity_created()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    person record;
begin
    if tg_table_name = 'calendar_events' then
        if new.event_type = 'imported' then return new; end if;
    end if;

    for person in execute format(
        'select uc.user_id,
                string_agg(distinct trim(c.name), '', '') as names,
                bool_or(a.approval_status = ''pending'') as pending
           from public.%I a
           join public.children c on c.id = a.child_id
           join public.user_children uc on uc.child_id = a.child_id
          where a.user_id = $1 and a.created_at = $2
            and a.activity_name is not distinct from $3 and a.start_time = $4
            and uc.user_id <> $1
            and not public.push_muted(uc.user_id, ''activity'')
          group by uc.user_id
         -- Once per person: from the first of the rows about their children.
         having min(a.id::text) = $5', tg_table_name)
        using new.user_id, new.created_at, new.activity_name, new.start_time, new.id::text
    loop
        perform public.send_translated_push(
            array[person.user_id],
            case when person.pending then 'Activity to approve' else 'New activity' end,
            format('%s · %s', person.names, new.activity_name),
            case when person.pending then 'Aktivitet att godkänna' else 'Ny aktivitet' end,
            format('%s · %s', person.names, new.activity_name),
            jsonb_build_object('target', 'calendar', 'childId', new.child_id,
                               'start', new.start_time, 'info', not person.pending)
        );
    end loop;
    return new;
end;
$$;

-- Answered: one push to whoever added it, however many children it is for. The
-- app answers all of them in one statement, so they share `decided_at`.

create or replace function public.notify_on_activity_decision()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    names text;
    first_id text;
    actor_name text;
    recipients uuid[];
begin
    if new.approval_status is not distinct from old.approval_status then
        return new;
    end if;

    if new.approval_status in ('approved', 'declined') and new.decided_by is not null then
        if new.user_id is null then return new; end if;
        execute format(
            'select string_agg(distinct trim(c.name), '', ''), min(a.id::text)
               from public.%I a
               join public.children c on c.id = a.child_id
              where a.user_id = $1 and a.created_at = $2
                and a.activity_name is not distinct from $3 and a.start_time = $4
                and a.approval_status = $5 and a.decided_at = $6', tg_table_name)
           into names, first_id
          using new.user_id, new.created_at, new.activity_name, new.start_time,
                new.approval_status, new.decided_at;
        if first_id is distinct from new.id::text then return new; end if;

        select nullif(trim(display_name), '') into actor_name
          from public.user_profiles where user_id = new.decided_by;
        if not exists (select 1 from public.notification_preferences
                        where user_id = new.user_id and push_enabled = false) then
            perform public.send_translated_push(
                array[new.user_id],
                format(case when new.approval_status = 'approved' then '%s approved' else '%s declined' end,
                       coalesce(actor_name, 'Your co-parent')),
                format('%s · %s', names, new.activity_name),
                format(case when new.approval_status = 'approved' then '%s godkände' else '%s avböjde' end,
                       coalesce(actor_name, 'Din medförälder')),
                format('%s · %s', names, new.activity_name),
                jsonb_build_object('target', 'calendar', 'childId', new.child_id, 'start', new.start_time)
            );
        end if;
        return new;
    end if;

    -- A declined activity was changed, and asks again.
    if old.approval_status = 'declined' and new.approval_status = 'pending' then
        select name into names from public.children where id = new.child_id;
        select array_agg(uc.user_id) into recipients
          from public.user_children uc
          left join public.notification_preferences np on np.user_id = uc.user_id
         where uc.child_id = new.child_id and uc.user_id <> new.user_id
           and coalesce(np.push_enabled, true);
        perform public.send_translated_push(
            recipients,
            'Activity to approve',
            format('%s · %s', names, new.activity_name),
            'Aktivitet att godkänna',
            format('%s · %s', names, new.activity_name),
            jsonb_build_object('target', 'calendar', 'childId', new.child_id, 'start', new.start_time)
        );
    end if;
    return new;
end;
$$;

commit;

notify pgrst, 'reload schema';
