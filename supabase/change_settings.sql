-- Each guardian chooses, for what the others change, whether it needs their
-- approval, gives a push, or is only listed behind the bell.
--
-- * The choice is about yourself. Nobody can switch off somebody else's say: a
--   change waits as long as one of the other guardians wants to approve it.
--   Everything starts as it has been: activities and custody need approval.
-- * `change_log` is what the list behind the bell is made of: what was added,
--   changed and removed for the children, by whom. Only the database writes it,
--   and it keeps 30 days.
-- * Payments are not a choice: a payment always needs whoever gets the money.
--
-- The functions here are used by custody_request_groups.sql and
-- expense_payments.sql, so run this one first. Replaces functions from
-- push_language.sql, custody_schedule_change_requests.sql and todos.sql: run it
-- again after re-running any of them.
--
-- Run after activity_decisions.sql, custody_override_requests.sql,
-- custody_schedule_change_requests.sql, recurring_events.sql, expenses_extras.sql,
-- push_language.sql and todos.sql. Idempotent.

begin;

-- ---------------------------------------------------------------------------
-- The choices
-- ---------------------------------------------------------------------------

alter table public.notification_preferences
    add column if not exists custody_days_require_approval boolean not null default true,
    add column if not exists custody_schedules_require_approval boolean not null default true,
    -- What gives no push: activity, custody_day, custody_schedule, expense, todo.
    add column if not exists muted text[] not null default '{}';

create or replace function public.wants_to_approve(p_user uuid, p_kind text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select case p_kind
               when 'activity' then coalesce(np.activities_require_approval, true)
               when 'custody_day' then coalesce(np.custody_days_require_approval, true)
               when 'custody_schedule' then coalesce(np.custody_schedules_require_approval, true)
               else false
           end
      from (select 1) one
      left join public.notification_preferences np on np.user_id = p_user;
$$;

-- Whether anybody else who shares the child has to say yes first.
create or replace function public.needs_approval(p_child uuid, p_author uuid, p_kind text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (
        select 1 from public.user_children uc
         where uc.child_id = p_child
           and uc.user_id is distinct from p_author
           and public.wants_to_approve(uc.user_id, p_kind)
    );
$$;

-- What you are to approve is never silent.
create or replace function public.push_muted(p_user uuid, p_kind text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select not coalesce(np.push_enabled, true)
           or (p_kind = any (coalesce(np.muted, '{}')) and not public.wants_to_approve(p_user, p_kind))
      from (select 1) one
      left join public.notification_preferences np on np.user_id = p_user;
$$;

revoke all on function public.wants_to_approve(uuid, text) from public, anon, authenticated;
revoke all on function public.needs_approval(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.push_muted(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- A new custody schedule nobody else wants to approve applies at once
-- ---------------------------------------------------------------------------

-- As in custody_schedule_change_requests.sql, but whoever proposed it may apply
-- it when nobody else has to approve.
create or replace function public.approve_custody_schedule_change_request(p_request uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    caller uuid := auth.uid();
    req record;
    entry record;
    parent_color text;
    normalized_days int[];
    pattern text;
    ranges jsonb;
begin
    if caller is null then
        return jsonb_build_object('status', 'not_authenticated');
    end if;

    select *
      into req
      from public.custody_schedule_change_requests
     where id = p_request
     for update;

    if req.id is null or req.status <> 'pending' then
        return jsonb_build_object('status', 'not_found');
    end if;

    if req.requested_by = caller
       and public.needs_approval(req.child_id, caller, 'custody_schedule') then
        return jsonb_build_object('status', 'not_allowed');
    end if;

    if not exists (
        select 1
          from public.user_children
         where child_id = req.child_id
           and user_id = caller
    ) then
        return jsonb_build_object('status', 'not_allowed');
    end if;

    update public.custody_schedule_change_requests
       set status = 'approved',
           reviewed_at = now()
     where id = p_request;

    for entry in
        select (kv).key::uuid as user_id, (kv).value as draft
          from jsonb_each(req.proposed_schedules) as kv
    loop
        normalized_days := coalesce(
            (
              select array_agg(distinct d::int order by d::int)
                from jsonb_array_elements_text(
                    case
                      when jsonb_typeof(entry.draft -> 'days') = 'array'
                      then entry.draft -> 'days'
                      else '[]'::jsonb
                    end
                ) as d
            ),
            '{}'::int[]
        );

        if normalized_days = '{}'::int[] then
            delete from public.custody_schedules
             where child_id = req.child_id
               and user_id = entry.user_id;
            continue;
        end if;

        pattern := case
            when entry.draft ->> 'weekPattern' in ('odd', 'even')
            then entry.draft ->> 'weekPattern'
            else 'all'
        end;

        ranges := coalesce(
            case
              when jsonb_typeof(entry.draft -> 'dayTimeRanges') = 'object'
              then entry.draft -> 'dayTimeRanges'
              else NULL
            end,
            '{}'::jsonb
        );

        select coalesce(nullif(p.color, ''), '#2E6B55')
          into parent_color
          from public.user_profiles p
         where p.user_id = entry.user_id;

        update public.custody_schedules
           set days_of_week = normalized_days,
               day_time_ranges = ranges,
               week_pattern = pattern,
               color = parent_color,
               updated_at = now()
         where child_id = req.child_id
           and user_id = entry.user_id;

        if not found then
            insert into public.custody_schedules
                (child_id, user_id, color, days_of_week, day_time_ranges, week_pattern)
            values
                (req.child_id, entry.user_id, parent_color, normalized_days, ranges, pattern);
        end if;
    end loop;

    return jsonb_build_object('status', 'approved');
end;
$$;

revoke all on function public.approve_custody_schedule_change_request(uuid) from public, anon;
grant execute on function public.approve_custody_schedule_change_request(uuid) to authenticated;

create or replace function public.approve_unasked_custody_schedule()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    if new.requested_by = auth.uid()
       and not public.needs_approval(new.child_id, new.requested_by, 'custody_schedule') then
        perform public.approve_custody_schedule_change_request(new.id);
    end if;
    return new;
end;
$$;

revoke all on function public.approve_unasked_custody_schedule() from public, anon, authenticated;

-- Triggers run in alphabetical order: this one before notify_on_...
drop trigger if exists approve_unasked_custody_schedule on public.custody_schedule_change_requests;
create trigger approve_unasked_custody_schedule
after insert on public.custody_schedule_change_requests
for each row when (new.status = 'pending')
execute function public.approve_unasked_custody_schedule();

CREATE OR REPLACE FUNCTION public.notify_on_custody_schedule_change_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
    recipients uuid[];
    child_name text;
    requester_name text;
begin
    select name into child_name from public.children where id = new.child_id;

    if tg_op = 'INSERT' then
        -- Nobody had to be asked, and they are told that it has changed instead.
        if not exists (select 1 from public.custody_schedule_change_requests r
                        where r.id = new.id and r.status = 'pending') then
            return new;
        end if;
        select nullif(display_name, '')
          into requester_name
          from public.user_profiles
         where user_id = new.requested_by;

        select array_agg(user_id)
          into recipients
          from public.user_children
         where child_id = new.child_id
           and user_id <> coalesce(new.requested_by, '00000000-0000-0000-0000-000000000000'::uuid)
           and not public.push_muted(user_id, 'custody_schedule');

        perform public.send_translated_push(
            recipients,
            'Custody schedule proposal',
            format('%s proposed a new custody schedule for %s. Open the calendar to review.',
                   coalesce(requester_name, 'A guardian'), coalesce(child_name, 'your child')),
            'Förslag på vårdnadsschema',
            format('%s har föreslagit ett nytt vårdnadsschema för %s. Öppna kalendern för att granska det.',
                   coalesce(requester_name, 'En vårdnadshavare'), coalesce(child_name, 'ditt barn')),
            jsonb_build_object('target', 'child', 'childId', new.child_id)
        );
    elsif old.status = 'pending' and new.status = 'approved' and new.requested_by = auth.uid() then
        select array_agg(user_id)
          into recipients
          from public.user_children
         where child_id = new.child_id
           and user_id <> new.requested_by
           and not public.push_muted(user_id, 'custody_schedule');
        perform public.send_translated_push(
            recipients,
            'Custody schedule changed',
            format('The custody schedule for %s has changed', coalesce(child_name, 'your child')),
            'Vårdnadsschemat är ändrat',
            format('Vårdnadsschemat för %s har ändrats', coalesce(child_name, 'ditt barn')),
            jsonb_build_object('target', 'child', 'childId', new.child_id)
        );
    elsif old.status = 'pending' and new.status in ('approved', 'rejected') then
        perform public.send_translated_push(
            array[new.requested_by],
            case when new.status = 'approved' then 'Custody schedule approved' else 'Custody schedule declined' end,
            format('Your custody proposal for %s was %s',
                   coalesce(child_name, 'your child'), new.status),
            case when new.status = 'approved' then 'Vårdnadsschemat godkändes' else 'Vårdnadsschemat avslogs' end,
            format('Ditt förslag på vårdnadsschema för %s har %s',
                   coalesce(child_name, 'ditt barn'),
                   case when new.status = 'approved' then 'godkänts' else 'avslagits' end),
            jsonb_build_object('target', 'child', 'childId', new.child_id)
        );
    end if;

    return new;
exception when others then
    return new;
end;
$function$;

revoke all on function public.notify_on_custody_schedule_change_request() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- To-dos: as in todos.sql, but quiet for those who want it so
-- ---------------------------------------------------------------------------

create or replace function public.notify_on_todo_created()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    recipients uuid[];
    child_name text;
begin
    -- One of your own is nobody else's business.
    if new.child_id is null then return new; end if;

    select array_agg(uc.user_id)
      into recipients
      from public.user_children uc
     where uc.child_id = new.child_id
       and uc.user_id is distinct from new.created_by
       and (new.visible_to is null or uc.user_id = any (new.visible_to))
       and not public.push_muted(uc.user_id, 'todo');
    if recipients is null then return new; end if;

    select name into child_name from public.children where id = new.child_id;

    perform public.send_translated_push(
        recipients,
        'New on the to-do list',
        format('%s · %s, done by %s', child_name, new.title, to_char(new.due_date, 'DD Mon')),
        'Nytt på att göra-listan',
        format('%s · %s, klar senast %s', child_name, new.title, public.swedish_day(new.due_date)),
        jsonb_build_object('target', 'todos')
    );
    return new;
exception when others then
    return new;
end;
$$;

revoke all on function public.notify_on_todo_created() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- What has changed
-- ---------------------------------------------------------------------------

create table if not exists public.change_log (
    id uuid primary key default gen_random_uuid(),
    child_id uuid not null references public.children(id) on delete cascade,
    -- Who changed it, and who approved it when somebody had to.
    user_id uuid not null references auth.users(id) on delete cascade,
    approved_by uuid,
    kind text not null check (kind in ('activity', 'custody_day', 'custody_schedule', 'expense', 'todo')),
    action text not null check (action in ('added', 'changed', 'removed', 'paid')),
    subject text not null default '',
    details jsonb not null default '{}',
    -- As for to-dos: null is everyone who shares the child.
    visible_to uuid[],
    created_at timestamptz not null default now()
);

create index if not exists change_log_child_idx on public.change_log (child_id, created_at desc);

alter table public.change_log enable row level security;
revoke all on public.change_log from anon, authenticated;
grant select on public.change_log to authenticated;

drop policy if exists "Guardians see what has changed" on public.change_log;
create policy "Guardians see what has changed"
on public.change_log for select
to authenticated
using (
    exists (
        select 1 from public.user_children link
         where link.child_id = change_log.child_id
           and link.user_id = auth.uid()
    )
    and (visible_to is null or user_id = auth.uid() or auth.uid() = any (visible_to))
);

-- Only the keys that matter, so a trigger touching something else is no change.
create or replace function public.pick_keys(p_row jsonb, p_keys text[])
returns jsonb
language sql
immutable
set search_path = ''
as $$
    select coalesce(jsonb_object_agg(e.key, e.value), '{}')
      from jsonb_each(p_row) e
     where e.key = any (p_keys) and e.value <> 'null'::jsonb;
$$;

revoke all on function public.pick_keys(jsonb, text[]) from public, anon, authenticated;

create or replace function public.log_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    before jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
    after jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
    line jsonb := coalesce(after, before);
    child uuid := (line ->> 'child_id')::uuid;
    actor uuid := auth.uid();
    asker uuid;
    approver uuid;
    what text;
    action text := case tg_op when 'INSERT' then 'added' when 'DELETE' then 'removed' else 'changed' end;
    subject text := '';
    keys text[];
    viewers uuid[];
begin
    -- Not a person: a job, or somebody working in the database.
    if actor is null then return null; end if;

    if tg_table_name in ('calendar_events', 'recurring_activities') then
        what := 'activity';
        subject := line ->> 'activity_name';
        keys := array['activity_name', 'start_time', 'end_time', 'days_of_week', 'location',
                      'recurrence', 'recurrence_start'];
        -- What waits for an answer, or got a no, never happened. A calendar brought
        -- in from elsewhere can be hundreds of events.
        if line ->> 'approval_status' <> 'approved' or line ->> 'event_type' = 'imported' then
            return null;
        end if;
        if tg_op = 'UPDATE' and before ->> 'approval_status' <> 'approved' then
            action := 'added';
            approver := (after ->> 'decided_by')::uuid;
            actor := coalesce((after ->> 'user_id')::uuid, actor);
        end if;
    elsif tg_table_name = 'recurring_activity_exceptions' then
        what := 'activity';
        action := 'changed';
        keys := array['occurrence_date', 'is_cancelled', 'start_time', 'end_time'];
        -- Taken away: that day is as usual again.
        if tg_op = 'DELETE' then line := line - 'is_cancelled'; end if;
        select a.child_id, a.activity_name into child, subject
          from public.recurring_activities a where a.id = (line ->> 'activity_id')::uuid;
    elsif tg_table_name = 'custody_overrides' then
        what := 'custody_day';
        keys := array['date', 'assigned_user_id', 'assigned_label', 'start_time', 'end_time'];
        -- Saved by the answer to a request: it is whoever asked who changed it.
        select r.requested_by into asker
          from public.custody_override_requests r
         where r.child_id = child and r.date = (line ->> 'date')::date
           and r.status = 'approved' and r.reviewed_at = now()
         limit 1;
        if asker is distinct from actor and asker is not null then
            approver := actor;
            actor := asker;
        end if;
    elsif tg_table_name = 'custody_schedule_change_requests' then
        if after ->> 'status' <> 'approved' or before ->> 'status' <> 'pending' then return null; end if;
        what := 'custody_schedule';
        if (after ->> 'requested_by')::uuid is distinct from actor then
            approver := actor;
            actor := (after ->> 'requested_by')::uuid;
        end if;
    elsif tg_table_name = 'expenses' then
        what := 'expense';
        subject := line ->> 'description';
        keys := array['amount', 'description', 'date', 'payer_user_id', 'shared_with', 'share_weights'];
        if tg_op = 'INSERT' then
            -- A payment request is its own thing to answer.
            if current_setting('doplan.payment_request', true) = 'on' then return null; end if;
            -- A recurring one is added by whoever happens to open the app.
            actor := coalesce((after ->> 'user_id')::uuid, actor);
        elsif tg_op = 'UPDATE' and after ->> 'paid_confirmed_by' is not null
              and before ->> 'paid_confirmed_by' is null then
            action := 'paid';
        end if;
    else
        what := 'todo';
        subject := line ->> 'title';
        keys := array['title', 'due_date'];
        if line ->> 'visible_to' is not null then
            select array_agg(v::uuid) into viewers from jsonb_array_elements_text(line -> 'visible_to') v;
        end if;
    end if;

    -- Nothing anybody would notice.
    if tg_op = 'UPDATE' and action = 'changed' and tg_table_name <> 'custody_schedule_change_requests'
       and public.pick_keys(before, keys) = public.pick_keys(after, keys) then
        return null;
    end if;
    -- A child or an account being deleted takes everything with it.
    if child is null or actor is null
       or not exists (select 1 from public.children c where c.id = child)
       or not exists (select 1 from auth.users u where u.id = actor) then
        return null;
    end if;

    delete from public.change_log l
     where l.child_id = child and l.created_at < now() - interval '30 days';
    insert into public.change_log (child_id, user_id, approved_by, kind, action, subject, details, visible_to)
    values (child, actor, approver, what, action, coalesce(subject, ''),
            coalesce(public.pick_keys(line, keys), '{}'), viewers);
    return null;
exception when others then
    -- The list is never a reason to stop the change itself.
    raise warning 'change_log: %', sqlerrm;
    return null;
end;
$$;

revoke all on function public.log_change() from public, anon, authenticated;

do $$
declare
    tbl text;
begin
    foreach tbl in array array['calendar_events', 'recurring_activities', 'recurring_activity_exceptions',
                               'custody_overrides', 'expenses'] loop
        execute format('drop trigger if exists log_change on public.%I', tbl);
        execute format('create trigger log_change after insert or update or delete on public.%I
                        for each row execute function public.log_change()', tbl);
    end loop;
end;
$$;

drop trigger if exists log_change on public.custody_schedule_change_requests;
create trigger log_change
after update on public.custody_schedule_change_requests
for each row execute function public.log_change();

drop trigger if exists log_change on public.todos;
create trigger log_change
after insert or delete on public.todos
for each row execute function public.log_change();

commit;

notify pgrst, 'reload schema';
